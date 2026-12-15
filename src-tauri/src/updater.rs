//! Only a release selected and verified by the native updater can reach an installer.
use serde::Serialize;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::utils::{config::BundleType, platform::bundle_type};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;

#[derive(Default)]
pub struct Updates(Mutex<Pending>);

#[derive(Default)]
enum Pending {
    #[default]
    Empty,
    Offered(Box<Update>),
    Installed(String),
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Method {
    Deb,
    Installer,
    Manual,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Status {
    Uptodate,
    Available { version: String, method: Method },
    Ready { version: String },
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Progress {
    Downloading { percent: u64 },
    Installing,
}

// Tauri falls back to the generic platform entry when an installer entry is
// missing. On Linux that fallback is an AppImage, including for a .deb client.
fn method_for(bundle: Option<BundleType>, path: &str, deb_supported: bool) -> Method {
    match bundle {
        Some(BundleType::Deb) if deb_supported && path.ends_with(".deb") => Method::Deb,
        Some(BundleType::AppImage) if path.ends_with(".AppImage") => Method::Installer,
        Some(BundleType::Msi) if path.ends_with(".msi") => Method::Installer,
        Some(BundleType::Nsis) if path.ends_with(".exe") => Method::Installer,
        _ => Method::Manual,
    }
}

fn method(update: &Update) -> Method {
    let url = &update.download_url;
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !url
            .path()
            .starts_with("/saschb2b/okf-studio/releases/download/")
    {
        return Method::Manual;
    }
    #[cfg(target_os = "linux")]
    let deb_supported = deb::supported();
    #[cfg(not(target_os = "linux"))]
    let deb_supported = false;
    method_for(bundle_type(), url.path(), deb_supported)
}

#[tauri::command]
pub async fn check_for_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, Updates>,
) -> Result<Status, String> {
    let mut pending = state.0.lock().await;
    if let Pending::Installed(version) = &*pending {
        return Ok(Status::Ready {
            version: version.clone(),
        });
    }

    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?;
    let Some(mut update) = updater.check().await.map_err(|error| error.to_string())? else {
        *pending = Pending::Empty;
        return Ok(Status::Uptodate);
    };
    let method = method(&update);
    let version = update.version.clone();
    update.timeout = Some(Duration::from_secs(600));
    *pending = if method == Method::Manual {
        Pending::Empty
    } else {
        Pending::Offered(Box::new(update))
    };
    Ok(Status::Available { version, method })
}

#[tauri::command]
pub async fn install_update(
    state: tauri::State<'_, Updates>,
    version: String,
    progress: Channel<Progress>,
) -> Result<(), String> {
    let mut pending = state
        .0
        .try_lock()
        .map_err(|_| "Another update is in progress.")?;
    let update = match &*pending {
        Pending::Offered(update) if update.version == version => update.clone(),
        _ => return Err("The release has changed. Check for updates again.".into()),
    };
    let method = method(&update);
    if method == Method::Manual {
        return Err("This installation requires a manual download.".into());
    }
    let mut received = 0u64;
    let mut last_percent = 0;
    let bytes = update
        .download(
            |size, total| {
                received += size as u64;
                if let Some(percent) =
                    download_percent(received, total).filter(|p| *p > last_percent)
                {
                    last_percent = percent;
                    let _ = progress.send(Progress::Downloading { percent });
                }
            },
            || {},
        )
        .await
        .map_err(|error| format!("Download or signature verification failed. {error}"))?;

    // download() verifies the signature and signed version before returning.
    let _ = progress.send(Progress::Installing);
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "linux")]
        if method == Method::Deb {
            return deb::install(&bytes, &update.version);
        }
        update.install(bytes).map_err(|error| error.to_string())
    })
    .await
    .map_err(|_| "The installer stopped unexpectedly.")??;
    *pending = Pending::Installed(version);
    Ok(())
}

fn download_percent(received: u64, total: Option<u64>) -> Option<u64> {
    Some(received.saturating_mul(100).checked_div(total?)?.min(100))
}

#[cfg(target_os = "linux")]
mod deb {
    use std::{fs::Permissions, os::unix::fs::PermissionsExt, path::Path, process::Command};

    const DPKG: &str = "/usr/bin/dpkg";
    const DPKG_DEB: &str = "/usr/bin/dpkg-deb";
    const PKEXEC: &str = "/usr/bin/pkexec";

    pub(super) fn supported() -> bool {
        tauri::utils::platform::current_exe()
            .is_ok_and(|path| path == Path::new("/usr/bin/okf-viewer"))
            && [DPKG, DPKG_DEB, PKEXEC]
                .iter()
                .all(|path| Path::new(path).is_file())
    }

    pub(super) fn install(bytes: &[u8], version: &str) -> Result<(), String> {
        let directory = tempfile::Builder::new()
            .permissions(Permissions::from_mode(0o700))
            .tempdir()
            .map_err(|error| error.to_string())?;
        let file = directory.path().join("okf-studio.deb");
        std::fs::write(&file, bytes).map_err(|error| error.to_string())?;
        let metadata = Command::new(DPKG_DEB)
            .args([
                "--show",
                "--showformat=${Package} ${Version} ${Architecture}",
            ])
            .arg(&file)
            .output()
            .map_err(|error| error.to_string())?;
        if !metadata.status.success() || !matches_package(&metadata.stdout, version) {
            return Err("The download does not match the advertised OKF Studio package.".into());
        }

        // PolicyKit owns authentication. Cancellation ends the attempt without
        // asking for a password through the app or a terminal.
        let result = Command::new(PKEXEC)
            .args([DPKG, "--install"])
            .arg(&file)
            .status()
            .map_err(|error| error.to_string())?;
        match result.code() {
            Some(0) => Ok(()),
            Some(126 | 127) => Err("Ubuntu did not authorize installation.".into()),
            _ => Err(
                "Ubuntu could not install the package. Check for another package manager in use."
                    .into(),
            ),
        }
    }

    pub(super) fn matches_package(fields: &[u8], version: &str) -> bool {
        fields == format!("okf-studio {version} amd64").as_bytes()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn install_requires_the_running_package_format() {
        for (bundle, file, method) in [
            (BundleType::Deb, "studio.deb", Method::Deb),
            (BundleType::AppImage, "studio.AppImage", Method::Installer),
            (BundleType::Nsis, "setup.exe", Method::Installer),
            (BundleType::Msi, "studio.msi", Method::Installer),
        ] {
            assert_eq!(method_for(Some(bundle), file, true), method);
        }
        assert_eq!(
            method_for(Some(BundleType::Deb), "studio.AppImage", true),
            Method::Manual
        );
        assert_eq!(
            method_for(Some(BundleType::AppImage), "studio.deb", true),
            Method::Manual
        );
        assert_eq!(
            method_for(Some(BundleType::Deb), "studio.deb", false),
            Method::Manual
        );
        assert_eq!(method_for(None, "studio.deb", true), Method::Manual);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn deb_identity_includes_name_version_and_architecture() {
        assert!(deb::matches_package(b"okf-studio 1.2.3 amd64", "1.2.3"));
        for fields in [
            "other 1.2.3 amd64",
            "okf-studio 1.2.2 amd64",
            "okf-studio 1.2.3 arm64",
        ] {
            assert!(!deb::matches_package(fields.as_bytes(), "1.2.3"));
        }
    }

    #[test]
    fn progress_accepts_unknown_and_inexact_lengths() {
        assert_eq!(download_percent(5, None), None);
        assert_eq!(download_percent(5, Some(0)), None);
        assert_eq!(download_percent(5, Some(8)), Some(62));
        assert_eq!(download_percent(9, Some(8)), Some(100));
    }
}
