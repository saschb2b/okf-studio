//! The agent connection: a local MCP endpoint that the user can turn on.
//!
//! It is off until the user turns it on in Settings. Rust owns that setting, so
//! nothing in a bundle can open the port. See `docs/features/agent-connection.md`.

#[cfg(test)]
mod fixture;
mod server;
mod tools;
mod view;

pub use view::{View, Views};

use serde::{Deserialize, Serialize};
use server::Server;
use std::fs::{self, OpenOptions};
use std::io;
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Manager};
use tokio::net::TcpListener;
use tokio::sync::Mutex;
use view::Studio;

const SETTINGS_FILE: &str = "agent-connection.json";
/// A fixed default, because agents keep the address in their settings.
const DEFAULT_PORT: u16 = 47653;
/// Ports below this one belong to the system.
const FIRST_PORT: u16 = 1024;
const MIN_TOKEN_CHARS: usize = 32;

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    enabled: bool,
    port: u16,
    /// Every agent sends this with each request. It keeps other programs and web
    /// pages out, because the port itself is open to all of them.
    token: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_PORT,
            token: new_token(),
        }
    }
}

/// What the settings screen shows.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    port: u16,
    url: String,
    token: String,
    /// Why agents cannot connect although the connection is on.
    error: Option<String>,
}

/// Managed state: the setting and the endpoint that it controls.
pub struct AgentConnection {
    file: PathBuf,
    studio: Arc<dyn Studio>,
    /// Held while the endpoint restarts, so two changes cannot overlap.
    connection: Mutex<Connection>,
}

struct Connection {
    settings: Settings,
    server: Option<Server>,
    error: Option<String>,
}

impl AgentConnection {
    pub fn load(app: &AppHandle) -> Result<Self, String> {
        let directory = app
            .path()
            .app_data_dir()
            .map_err(|error| format!("Studio could not locate its settings: {error}"))?;
        let studio = Arc::new(app.clone());
        Ok(Self::new(directory.join(SETTINGS_FILE), studio))
    }

    fn new(file: PathBuf, studio: Arc<dyn Studio>) -> Self {
        let settings = read_settings(&file).unwrap_or_else(|error| {
            eprintln!("[agent-connection] {error}; the connection stays off");
            Settings::default()
        });
        Self {
            file,
            studio,
            connection: Mutex::new(Connection {
                settings,
                server: None,
                error: None,
            }),
        }
    }

    /// Open the endpoint if the user turned it on before.
    pub async fn start(&self) {
        self.connection.lock().await.restart(&self.studio).await;
    }

    pub async fn status(&self) -> Status {
        self.connection.lock().await.status()
    }

    pub async fn set(&self, enabled: Option<bool>, port: Option<u16>) -> Result<Status, String> {
        if port.is_some_and(|port| port < FIRST_PORT) {
            return Err(format!("Choose a port from {FIRST_PORT} to {}.", u16::MAX));
        }
        self.change(|settings| {
            settings.enabled = enabled.unwrap_or(settings.enabled);
            settings.port = port.unwrap_or(settings.port);
        })
        .await
    }

    /// Replace the token. Agents that have the old one lose access.
    pub async fn renew_token(&self) -> Result<Status, String> {
        self.change(|settings| settings.token = new_token()).await
    }

    async fn change(&self, change: impl FnOnce(&mut Settings)) -> Result<Status, String> {
        let mut connection = self.connection.lock().await;
        let mut settings = connection.settings.clone();
        change(&mut settings);
        write_settings(&self.file, &settings)
            .map_err(|error| format!("Studio could not save the agent connection: {error}"))?;
        connection.settings = settings;
        connection.restart(&self.studio).await;
        Ok(connection.status())
    }
}

impl Connection {
    /// Make the endpoint match the settings.
    async fn restart(&mut self, studio: &Arc<dyn Studio>) {
        if let Some(server) = self.server.take() {
            server.stop().await;
        }
        self.error = None;
        if !self.settings.enabled {
            return;
        }
        let port = self.settings.port;
        match TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await {
            Ok(listener) => {
                let token = self.settings.token.clone();
                self.server = Some(Server::start(listener, token, Arc::clone(studio)));
            }
            Err(error) => self.error = Some(bind_error(port, &error)),
        }
    }

    fn status(&self) -> Status {
        let Settings {
            enabled,
            port,
            token,
        } = self.settings.clone();
        Status {
            enabled,
            port,
            url: format!("http://{}:{port}{}", Ipv4Addr::LOCALHOST, server::PATH),
            token,
            error: self.error.clone(),
        }
    }
}

fn bind_error(port: u16, error: &io::Error) -> String {
    match error.kind() {
        io::ErrorKind::AddrInUse => {
            format!("Another program uses port {port}. Choose another port.")
        }
        io::ErrorKind::PermissionDenied => {
            format!("The system does not allow port {port}. Choose another port.")
        }
        _ => format!("Studio could not open port {port}: {error}"),
    }
}

fn new_token() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

fn read_settings(file: &Path) -> Result<Settings, String> {
    let text = match fs::read_to_string(file) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Settings::default()),
        Err(error) => return Err(format!("could not read {}: {error}", file.display())),
    };
    let settings: Settings = serde_json::from_str(&text)
        .map_err(|error| format!("could not parse {}: {error}", file.display()))?;
    if settings.token.len() < MIN_TOKEN_CHARS || settings.port < FIRST_PORT {
        return Err(format!("{} holds invalid settings", file.display()));
    }
    Ok(settings)
}

fn write_settings(file: &Path, settings: &Settings) -> io::Result<()> {
    if let Some(directory) = file.parent() {
        fs::create_dir_all(directory)?;
    }
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    // The token is a password. On Windows the app data folder is private already.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    serde_json::to_writer_pretty(options.open(file)?, settings)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::fixture::{Desk, Directory};
    use super::*;

    fn connection(directory: &Directory) -> AgentConnection {
        let file = directory.path().join("state").join(SETTINGS_FILE);
        AgentConnection::new(file, Arc::new(Desk::default()))
    }

    async fn free_port() -> u16 {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        listener.local_addr().unwrap().port()
    }

    async fn is_open(port: u16) -> bool {
        tokio::net::TcpStream::connect((Ipv4Addr::LOCALHOST, port))
            .await
            .is_ok()
    }

    #[tokio::test]
    async fn is_off_until_the_user_turns_it_on() {
        let directory = Directory::new();
        let port = free_port().await;
        let connection = connection(&directory);
        connection.start().await;
        assert!(!connection.status().await.enabled);

        // Another port is a setting, not a wish to open it.
        let status = connection.set(None, Some(port)).await.unwrap();
        assert!(!status.enabled);
        assert!(!is_open(port).await);

        let status = connection.set(Some(true), None).await.unwrap();
        assert_eq!(status.url, format!("http://127.0.0.1:{port}/mcp"));
        assert_eq!(status.error, None);
        assert!(is_open(port).await);

        connection.set(Some(false), None).await.unwrap();
        assert!(!is_open(port).await);
    }

    #[tokio::test]
    async fn keeps_its_settings_for_the_next_launch() {
        let directory = Directory::new();
        let port = free_port().await;
        let first = connection(&directory);
        let saved = first.set(Some(true), Some(port)).await.unwrap();
        first
            .connection
            .lock()
            .await
            .server
            .take()
            .unwrap()
            .stop()
            .await;

        let second = connection(&directory);
        assert!(!is_open(port).await, "loading the settings opens nothing");
        second.start().await;
        assert!(is_open(port).await);
        assert_eq!(second.status().await.token, saved.token);

        let renewed = second.renew_token().await.unwrap();
        assert_ne!(renewed.token, saved.token);
        assert!(is_open(port).await);
    }

    #[tokio::test]
    async fn says_why_it_cannot_open_a_port() {
        let directory = Directory::new();
        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let port = taken.local_addr().unwrap().port();
        let connection = connection(&directory);

        let status = connection.set(Some(true), Some(port)).await.unwrap();
        assert!(status.enabled);
        assert_eq!(
            status.error,
            Some(format!(
                "Another program uses port {port}. Choose another port."
            ))
        );

        let status = connection.set(None, Some(free_port().await)).await.unwrap();
        assert_eq!(status.error, None);

        let refused = connection.set(None, Some(80)).await.unwrap_err();
        assert_eq!(refused, "Choose a port from 1024 to 65535.");
    }

    #[tokio::test]
    async fn stays_off_when_the_settings_do_not_parse() {
        let directory = Directory::new();
        for text in [
            "not JSON",
            r#"{ "enabled": true, "port": 50000, "token": "" }"#,
            r#"{ "enabled": true, "port": 80, "token": "0123456789abcdef0123456789abcdef" }"#,
        ] {
            directory.write(&format!("state/{SETTINGS_FILE}"), text);
            assert!(!connection(&directory).status().await.enabled, "{text}");
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn only_the_user_can_read_the_token() {
        use std::os::unix::fs::PermissionsExt;

        let directory = Directory::new();
        let connection = connection(&directory);
        connection.renew_token().await.unwrap();
        let mode = fs::metadata(&connection.file).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}
