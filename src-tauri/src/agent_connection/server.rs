//! The HTTP endpoint that agents connect to.

use super::tools::StudioTools;
use super::view::Studio;
use http_body_util::combinators::BoxBody;
use http_body_util::{BodyExt, Full};
use hyper::body::{Bytes, Incoming};
use hyper::header::{HeaderValue, AUTHORIZATION, WWW_AUTHENTICATE};
use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper::{Request, Response, StatusCode};
use hyper_util::rt::{TokioIo, TokioTimer};
use rmcp::transport::streamable_http_server::session::never::NeverSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use std::convert::Infallible;
use std::pin::pin;
use std::sync::Arc;
use std::time::Duration;
use subtle::ConstantTimeEq;
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

pub const PATH: &str = "/mcp";
const ACCEPT_RETRY: Duration = Duration::from_millis(100);

type Body = BoxBody<Bytes, Infallible>;

/// A running endpoint. Dropping it leaves the endpoint open; `stop` closes it.
pub struct Server {
    stop: CancellationToken,
    accepting: JoinHandle<()>,
}

impl Server {
    pub fn start(listener: TcpListener, token: String, studio: Arc<dyn Studio>) -> Self {
        let stop = CancellationToken::new();
        let tools = StudioTools::new(studio);
        // Requests are independent of each other, so an agent keeps working when
        // Studio restarts in the middle of its session.
        let config = StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true)
            .enforce_origin_validation()
            .with_cancellation_token(stop.clone());
        let endpoint = Endpoint {
            token: token.into(),
            mcp: StreamableHttpService::new(
                move || Ok(tools.clone()),
                Arc::new(NeverSessionManager::default()),
                config,
            ),
        };
        let accepting = tokio::spawn(accept(listener, endpoint, stop.clone()));
        Self { stop, accepting }
    }

    /// Close the endpoint. The port is free again when this returns.
    pub async fn stop(self) {
        self.stop.cancel();
        // The task only fails when it panics, and then the port is free as well.
        let _ = self.accepting.await;
    }
}

async fn accept(listener: TcpListener, endpoint: Endpoint, stop: CancellationToken) {
    loop {
        let accepted = tokio::select! {
            () = stop.cancelled() => return,
            accepted = listener.accept() => accepted,
        };
        match accepted {
            Ok((stream, _)) => {
                tokio::spawn(serve(stream, endpoint.clone(), stop.clone()));
            }
            // The client left, or the process has no file handles to spare.
            Err(_) => tokio::time::sleep(ACCEPT_RETRY).await,
        }
    }
}

async fn serve(stream: TcpStream, endpoint: Endpoint, stop: CancellationToken) {
    let service = service_fn(move |request| {
        let endpoint = endpoint.clone();
        async move { Ok::<_, Infallible>(endpoint.answer(request).await) }
    });
    let mut connection = pin!(http1::Builder::new()
        .timer(TokioTimer::new())
        .serve_connection(TokioIo::new(stream), service));
    // A connection ends with an error when the client drops it.
    tokio::select! {
        _ = connection.as_mut() => {}
        () = stop.cancelled() => {
            connection.as_mut().graceful_shutdown();
            let _ = connection.await;
        }
    }
}

#[derive(Clone)]
struct Endpoint {
    token: Arc<str>,
    /// Also refuses requests that a web page sends: a foreign `Host` means DNS
    /// rebinding, and only browsers send an `Origin`.
    mcp: StreamableHttpService<StudioTools, NeverSessionManager>,
}

impl Endpoint {
    async fn answer(&self, request: Request<Incoming>) -> Response<Body> {
        if request.uri().path() != PATH {
            return refuse(StatusCode::NOT_FOUND, "OKF Studio answers at /mcp.");
        }
        if !self.knows(request.headers().get(AUTHORIZATION)) {
            let mut response = refuse(
                StatusCode::UNAUTHORIZED,
                "Wrong or missing token. Copy the setup from OKF Studio again: Settings, Agents.",
            );
            response
                .headers_mut()
                .insert(WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
            return response;
        }
        self.mcp.handle(request).await
    }

    fn knows(&self, authorization: Option<&HeaderValue>) -> bool {
        authorization
            .and_then(|value| value.to_str().ok()?.split_once(' '))
            .is_some_and(|(scheme, token)| {
                scheme.eq_ignore_ascii_case("bearer")
                    && token.trim().as_bytes().ct_eq(self.token.as_bytes()).into()
            })
    }
}

fn refuse(status: StatusCode, reason: &'static str) -> Response<Body> {
    let mut response = Response::new(Full::new(Bytes::from_static(reason.as_bytes())).boxed());
    *response.status_mut() = status;
    response
}

#[cfg(test)]
mod tests {
    use super::super::fixture::{Desk, Directory};
    use super::*;
    use serde_json::{json, Value};
    use std::net::Ipv4Addr;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef";

    type Headers<'a> = &'a [(&'a str, &'a str)];

    async fn start(studio: Desk) -> (Server, String) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = Server::start(listener, TOKEN.into(), Arc::new(studio));
        (server, format!("http://{address}{PATH}"))
    }

    /// Send a request the way an agent does, with other or additional headers.
    async fn post(url: &str, headers: Headers<'_>, body: Value) -> (u16, String) {
        let mut request = ureq::post(url)
            .config()
            .http_status_as_error(false)
            .build()
            .header("content-type", "application/json")
            .header("accept", "application/json, text/event-stream");
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        let send = move || {
            let mut response = request.send(body.to_string()).unwrap();
            let text = response.body_mut().read_to_string().unwrap();
            (response.status().as_u16(), text)
        };
        tokio::task::spawn_blocking(send).await.unwrap()
    }

    fn call(tool: &str, arguments: Value) -> Value {
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": { "name": tool, "arguments": arguments },
        })
    }

    #[tokio::test]
    async fn an_agent_with_the_token_lists_and_calls_the_tools() {
        let bundle = Directory::with_bundle();
        let (server, url) = start(Desk::showing(&bundle.root(), Some("metrics/revenue"))).await;
        let headers = [("authorization", &*format!("Bearer {TOKEN}"))];

        let hello = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": { "name": "test", "version": "1.0" },
            },
        });
        let (status, text) = post(&url, &headers, hello).await;
        assert_eq!(status, 200, "{text}");
        let hello: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(hello["result"]["serverInfo"]["name"], "okf-studio");

        let list = json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" });
        let (_, text) = post(&url, &headers, list).await;
        let list: Value = serde_json::from_str(&text).unwrap();
        let tools = list["result"]["tools"].as_array().unwrap();
        let mut names: Vec<_> = tools.iter().map(|tool| tool["name"].as_str()).collect();
        names.sort_unstable();
        assert_eq!(
            names,
            [
                "studio_current",
                "studio_findings",
                "studio_impact",
                "studio_show"
            ]
            .map(Some)
        );

        let (_, text) = post(&url, &headers, call("studio_current", json!({}))).await;
        let result: Value = serde_json::from_str(&text).unwrap();
        let page = &result["result"]["structuredContent"]["page"];
        assert_eq!(page["path"], "metrics/revenue.md");

        // A failed tool answers in words that the agent can read.
        let arguments = json!({ "page": "metrics/profit.md" });
        let (status, text) = post(&url, &headers, call("studio_impact", arguments)).await;
        let result: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(status, 200);
        assert_eq!(result["result"]["isError"], true);
        server.stop().await;
    }

    /// MCP 2026-07-28 has no handshake: every request names the version that it speaks.
    #[tokio::test]
    async fn an_agent_can_call_a_tool_without_a_handshake() {
        let bundle = Directory::with_bundle();
        let (server, url) = start(Desk::showing(&bundle.root(), None)).await;
        let headers = [
            ("authorization", &*format!("Bearer {TOKEN}")),
            ("mcp-protocol-version", "2026-07-28"),
            ("mcp-method", "tools/call"),
            ("mcp-name", "studio_current"),
        ];
        let mut request = call("studio_current", json!({}));
        request["params"]["_meta"] = json!({
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
        });

        let (status, text) = post(&url, &headers, request).await;
        assert_eq!(status, 200, "{text}");
        let result: Value = serde_json::from_str(&text).unwrap();
        let bundle = &result["result"]["structuredContent"]["bundle"];
        assert_eq!(bundle["name"], "Shop");
        server.stop().await;
    }

    #[tokio::test]
    async fn refuses_everyone_else() {
        let (server, url) = start(Desk::default()).await;
        let elsewhere = url.replace(PATH, "/.well-known/oauth-protected-resource");
        let bearer = &*format!("Bearer {TOKEN}");
        let basic = &*format!("Basic {TOKEN}");
        let cases: [(&str, Headers, u16); 8] = [
            (&url, &[("authorization", bearer)], 200),
            (&url, &[], 401),
            (&url, &[("authorization", TOKEN)], 401),
            (&url, &[("authorization", basic)], 401),
            (&url, &[("authorization", "Bearer 0123456789")], 401),
            (&elsewhere, &[("authorization", bearer)], 404),
            // A web page, even one that got hold of the token.
            (
                &url,
                &[
                    ("authorization", bearer),
                    ("origin", "http://localhost:3000"),
                ],
                403,
            ),
            // The same page behind a name that now resolves to this computer.
            (
                &url,
                &[("authorization", bearer), ("host", "studio.example")],
                403,
            ),
        ];
        for (url, headers, expected) in cases {
            let (status, text) = post(url, headers, call("studio_current", json!({}))).await;
            assert_eq!(status, expected, "{url} {headers:?} {text}");
        }
        server.stop().await;
    }

    #[tokio::test]
    async fn a_stopped_endpoint_leaves_the_port() {
        let (server, url) = start(Desk::default()).await;
        // An idle connection does not keep the endpoint open.
        let port = url.split([':', '/']).nth(4).unwrap().parse().unwrap();
        let address = (Ipv4Addr::LOCALHOST, port);
        let _idle = TcpStream::connect(address).await.unwrap();
        server.stop().await;
        assert!(TcpListener::bind(address).await.is_ok());
    }
}
