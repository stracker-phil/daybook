//! Daybook's network decision (ADR 0020) as a test: the only network crate is `reqwest` (`net.rs`, to the
//! hosts in `net::HOSTS`) with the hyper stack and the TLS (rustls) it pulls in. The local HTTP API (`http_api`) is Daybook's own
//! server on tokio's `TcpListener`, so no server crate is allowed: one would fail here.

use std::path::{Path, PathBuf};

use burrow_core::no_network::{declared_network_dependencies_with, resolved_network_crates_with};

/// Crates Burrow's list leaves out that would also open or serve connections; `hyper-util` comes with
/// `reqwest`, the others would be a second stack.
const EXTRA_CRATES: &[&str] = &[
    "hyper-util",
    "h2",
    "h3",
    "quinn",
    "tokio-tungstenite",
    "async-tungstenite",
    "hickory-resolver",
];

fn manifest() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml")
}

#[test]
fn reqwest_is_the_only_declared_network_dependency() {
    let text = std::fs::read_to_string(manifest()).unwrap();

    assert_eq!(
        declared_network_dependencies_with(&text, EXTRA_CRATES),
        ["reqwest"]
    );
}

#[test]
fn only_the_reqwest_stack_resolves_into_the_dependency_tree() {
    assert_eq!(
        resolved_network_crates_with(&manifest(), EXTRA_CRATES).unwrap(),
        ["reqwest", "hyper", "rustls", "hyper-util"]
    );
}
