//! The only way out to the network (ADR 0020): form posts and plain GETs to a fixed list of hosts, over
//! HTTPS, with a timeout. No telemetry, no update check; the page never talks to the network.

#![allow(clippy::disallowed_types)]

use std::time::Duration;

use url::Url;

/// Every host Daybook talks to.
pub const HOSTS: &[&str] = &["slack.com", "itunes.apple.com"];
/// What each host in `HOSTS` receives, for Settings → Privacy & Data (`docs/scopes.md`).
pub const HOST_USES: &[(&str, &str)] = &[
    (
        "slack.com",
        "Your Slack status, presence and the messages you confirm, with your token.",
    ),
    (
        "itunes.apple.com",
        "The artist names you search for music entries, without a token.",
    ),
];
const TIMEOUT: Duration = Duration::from_secs(10);
/// Slack's and the artist search's answers are small JSON; anything bigger fails.
const MAX_ANSWER_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum NetError {
    #[error("{0} is not a host Daybook talks to")]
    NotAllowed(String),
    #[error("{0}")]
    Request(String),
    #[error("HTTP {0}")]
    Status(u16),
    #[error("The answer is larger than {} MiB", MAX_ANSWER_BYTES / 1024 / 1024)]
    TooLarge,
}

#[derive(Clone)]
pub struct Http {
    /// `None` when it couldn't start: every request fails.
    client: Option<reqwest::Client>,
    hosts: &'static [&'static str],
}

impl Http {
    pub fn new(hosts: &'static [&'static str]) -> Self {
        // A redirect would leave the listed hosts unchecked, so none is followed.
        let client = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .redirect(reqwest::redirect::Policy::none())
            .https_only(!cfg!(test))
            .user_agent(concat!("Daybook/", env!("CARGO_PKG_VERSION")))
            .build()
            // Only a broken TLS backend fails here; a client without these checks is no fallback.
            .inspect_err(|e| log::error!("The HTTP client couldn't start: {e}"))
            .ok();
        Self { client, hosts }
    }

    /// An `https` URL on a listed host; tests may also use plain HTTP to a local server.
    pub fn allows(&self, url: &Url) -> bool {
        let Some(host) = url.host_str() else {
            return false;
        };
        let local_test_server = cfg!(test) && host == "127.0.0.1";
        self.hosts.contains(&host) && (url.scheme() == "https" || local_test_server)
    }

    fn checked(&self, url: &Url) -> Result<&reqwest::Client, NetError> {
        let client = self
            .client
            .as_ref()
            .ok_or_else(|| NetError::Request("The HTTP client couldn't start".into()))?;
        if self.allows(url) {
            Ok(client)
        } else {
            Err(NetError::NotAllowed(url.host_str().unwrap_or("").into()))
        }
    }

    /// The body of a 2xx answer.
    pub async fn post_form(
        &self,
        url: &Url,
        bearer: &str,
        form: &[(&str, &str)],
    ) -> Result<Vec<u8>, NetError> {
        let client = self.checked(url)?;
        let sent = client
            .post(url.clone())
            .bearer_auth(bearer)
            .form(form)
            .send()
            .await;
        answer_body(sent).await
    }

    /// The body of a 2xx answer, without credentials.
    pub async fn get(&self, url: &Url) -> Result<Vec<u8>, NetError> {
        let client = self.checked(url)?;
        let sent = client.get(url.clone()).send().await;
        answer_body(sent).await
    }
}

async fn answer_body(sent: Result<reqwest::Response, reqwest::Error>) -> Result<Vec<u8>, NetError> {
    let mut response = sent.map_err(transport_error)?;
    let status = response.status();
    if !status.is_success() {
        return Err(NetError::Status(status.as_u16()));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(transport_error)? {
        if body.len() + chunk.len() > MAX_ANSWER_BYTES {
            return Err(NetError::TooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

/// Without the URL, which may carry a token in a query.
fn transport_error(e: reqwest::Error) -> NetError {
    NetError::Request(e.without_url().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn allowed(http: &Http, url: &str) -> bool {
        http.allows(&Url::parse(url).unwrap())
    }

    #[test]
    fn only_https_on_listed_hosts_and_loopback_http_are_allowed() {
        let http = Http::new(&["slack.com", "127.0.0.1"]);
        for (url, expected) in [
            ("https://slack.com/api/auth.test", true),
            ("http://slack.com/api/auth.test", false),
            ("https://evil.com/api", false),
            ("https://evil.slack.com.example/api", false),
            ("https://slack.com.evil.com/api", false),
            ("https://api.slack.com/api", false),
            ("http://127.0.0.1:8080/api", true),
            ("http://localhost:8080/api", false),
            ("ftp://slack.com/file", false),
        ] {
            assert_eq!(allowed(&http, url), expected, "{url}");
        }
    }

    #[test]
    fn loopback_over_http_needs_to_be_listed() {
        let http = Http::new(&["slack.com"]);

        assert!(!allowed(&http, "http://127.0.0.1:8080/api"));
        assert!(allowed(&http, "https://slack.com/api"));
    }

    #[tokio::test]
    async fn posting_to_a_disallowed_url_fails_without_connecting() {
        let http = Http::new(&["slack.com"]);
        let url = Url::parse("https://evil.example/api").unwrap();

        let err = http
            .post_form(&url, "token", &[("a", "b")])
            .await
            .unwrap_err();

        assert_eq!(err, NetError::NotAllowed("evil.example".into()));
    }

    #[tokio::test]
    async fn getting_an_unlisted_host_fails_without_connecting() {
        let http = Http::new(&["itunes.apple.com"]);
        let url = Url::parse("https://evil.example/search").unwrap();

        assert_eq!(
            http.get(&url).await.unwrap_err(),
            NetError::NotAllowed("evil.example".into())
        );
    }

    /// Answers one request with a 200 and `body`; returns its URL.
    async fn serve_once(body: Vec<u8>) -> Url {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = [0u8; 4096];
            let _ = stream.read(&mut request).await;
            let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", body.len());
            let _ = stream.write_all(head.as_bytes()).await;
            let _ = stream.write_all(&body).await;
        });
        Url::parse(&format!("http://127.0.0.1:{port}/answer")).unwrap()
    }

    #[tokio::test]
    async fn an_answer_up_to_the_cap_is_returned() {
        let http = Http::new(&["127.0.0.1"]);
        let url = serve_once(b"{\"ok\":true}".to_vec()).await;

        assert_eq!(http.get(&url).await.unwrap(), b"{\"ok\":true}");
    }

    #[tokio::test]
    async fn an_answer_over_the_cap_fails() {
        let http = Http::new(&["127.0.0.1"]);
        let url = serve_once(vec![b'x'; MAX_ANSWER_BYTES + 1]).await;

        assert_eq!(http.get(&url).await.unwrap_err(), NetError::TooLarge);
    }

    #[test]
    fn the_artist_search_host_is_listed() {
        assert!(HOSTS.contains(&"itunes.apple.com"));
    }

    #[test]
    fn every_host_has_a_description_of_what_is_sent_in_the_same_order() {
        let hosts: Vec<&str> = HOST_USES.iter().map(|(host, _)| *host).collect();

        assert_eq!(hosts, HOSTS);
        for (host, sends) in HOST_USES {
            assert!(!sends.is_empty(), "{host}");
        }
    }
}
