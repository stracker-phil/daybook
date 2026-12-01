//! What a typed link target means: a web address, an `obsidian://` URI or a vault path. Pure.

use std::path::Path;

use crate::error::{AppError, AppResult};
use crate::store::settings::QuickLink;
use crate::vault::obsidian::{is_url, vault_file};

const FIELD: &str = "target";

fn refused(message: &str) -> AppError {
    AppError::InvalidField {
        field: FIELD.into(),
        message: message.into(),
    }
}

fn is_web_host(host: &str) -> bool {
    let name = host.split_once(':').map_or(host, |(name, _)| name);
    if name.eq_ignore_ascii_case("localhost") {
        return true;
    }
    let labels: Vec<&str> = name.split('.').collect();
    let well_formed = labels
        .iter()
        .all(|label| !label.is_empty() && label.chars().all(|c| c.is_alphanumeric() || c == '-'));
    let top_level = labels.last().copied().unwrap_or_default();
    labels.len() > 1
        && well_formed
        && top_level.len() >= 2
        && top_level.chars().all(char::is_alphabetic)
}

/// Whether `text` is a web address without its scheme (`example.com/x`), not a note or vault path.
fn is_bare_web_address(text: &str, in_vault: impl Fn(&str) -> bool) -> bool {
    let host = text.split(['/', '?', '#']).next().unwrap_or_default();
    let is_note = text.to_ascii_lowercase().ends_with(".md");
    is_web_host(host) && !is_note && !in_vault(text) && !in_vault(host)
}

fn leaves_vault(path: &str) -> bool {
    let any_vault = Path::new("/");
    vault_file(any_vault, path).is_none()
}

/// The target to store for `text`; `in_vault` says whether a vault path exists.
pub fn normalized(text: &str, in_vault: impl Fn(&str) -> bool) -> AppResult<String> {
    let text = text.trim();
    if text.is_empty() {
        return Err(refused("Enter a URL or a vault path."));
    }
    if is_url(text) {
        return url::Url::parse(text)
            .map(|_| text.to_string())
            .map_err(|_| refused("This URL isn't complete."));
    }
    if text.contains("://") || text.to_ascii_lowercase().starts_with("mailto:") {
        return Err(refused("Only https, http and obsidian URLs can be opened."));
    }
    if is_bare_web_address(text, in_vault) {
        return Ok(format!("https://{text}"));
    }
    if leaves_vault(text) {
        return Err(refused("This path is outside the vault."));
    }
    Ok(text.to_string())
}

fn without_trailing_slash(target: &str) -> &str {
    target.strip_suffix('/').unwrap_or(target)
}

/// The position of the first link to `target`, a trailing slash aside.
pub fn existing(links: &[QuickLink], target: &str) -> Option<usize> {
    let target = without_trailing_slash(target);
    links
        .iter()
        .position(|link| without_trailing_slash(&link.target) == target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::settings::EventWindow;

    fn nothing_in_vault(_: &str) -> bool {
        false
    }

    fn normal(text: &str) -> AppResult<String> {
        normalized(text, nothing_in_vault)
    }

    fn assert_refused_on_target(result: AppResult<String>, input: &str) {
        match result {
            Err(AppError::InvalidField { field, .. }) => assert_eq!(field, "target", "{input}"),
            other => panic!("{input:?}: expected a refused target, got {other:?}"),
        }
    }

    fn link(target: &str) -> QuickLink {
        QuickLink {
            title: String::new(),
            target: target.into(),
            contexts: None,
            projects: None,
            days: None,
            time: None,
            event: None,
            event_window: EventWindow::UntilEnd,
            lead_minutes: 15.0,
            pinned: true,
        }
    }

    #[test]
    fn the_target_is_trimmed() {
        assert_eq!(
            normal("  https://example.com/x \n").unwrap(),
            "https://example.com/x"
        );
        assert_eq!(normal("\t2-Work/Plan ").unwrap(), "2-Work/Plan");
    }

    #[test]
    fn an_empty_target_is_refused_on_the_target_field() {
        for input in ["", "   ", "\n\t"] {
            assert_refused_on_target(normal(input), input);
        }
    }

    #[test]
    fn web_and_obsidian_urls_are_kept_as_typed() {
        for input in [
            "https://example.com",
            "http://example.com/a?b=1#c",
            "HTTPS://Example.com/x",
            "http://localhost:3000/a",
            "obsidian://open?vault=Vault&file=Note",
        ] {
            assert_eq!(normal(input).unwrap(), input, "{input}");
        }
    }

    #[test]
    fn a_scheme_without_an_address_is_refused() {
        assert_refused_on_target(normal("https://"), "https://");
    }

    #[test]
    fn a_bare_web_address_gets_https() {
        for (input, expected) in [
            ("example.com/x", "https://example.com/x"),
            ("example.com", "https://example.com"),
            ("localhost:3000/a", "https://localhost:3000/a"),
            ("example.com?x=1", "https://example.com?x=1"),
            ("example.com#top", "https://example.com#top"),
            ("board.example.com/a/b", "https://board.example.com/a/b"),
        ] {
            assert_eq!(normal(input).unwrap(), expected, "{input}");
        }
    }

    #[test]
    fn notes_and_vault_paths_stay_paths() {
        for input in [
            "Plan.md",
            "2-Work/Plan",
            "2-Work/Plan.md",
            "notes.team/Plan.md",
            "Plan.MD",
            "Plan",
        ] {
            assert_eq!(normal(input).unwrap(), input, "{input}");
        }
    }

    #[test]
    fn a_host_like_path_that_exists_in_the_vault_stays_a_path() {
        let whole = |text: &str| text == "example.com/x";
        let first_segment = |text: &str| text == "example.com";
        assert_eq!(normalized("example.com/x", whole).unwrap(), "example.com/x");
        assert_eq!(
            normalized("example.com/x", first_segment).unwrap(),
            "example.com/x"
        );
        assert_eq!(
            normalized("example.com/x", nothing_in_vault).unwrap(),
            "https://example.com/x"
        );
    }

    #[test]
    fn other_schemes_are_refused() {
        for input in [
            "ftp://example.com/x",
            "file:///etc/hosts",
            "mailto:a@example.com",
            "MAILTO:a@example.com",
        ] {
            assert_refused_on_target(normal(input), input);
        }
    }

    #[test]
    fn paths_that_leave_the_vault_are_refused() {
        for input in ["../x", "/x", "a/../../x", ".."] {
            assert_refused_on_target(normal(input), input);
        }
    }

    #[test]
    fn the_first_link_to_a_target_is_found() {
        let links = [
            link("a"),
            link("https://example.com/x"),
            link("https://example.com/x"),
        ];
        assert_eq!(existing(&links, "https://example.com/x"), Some(1));
        assert_eq!(existing(&links, "a"), Some(0));
    }

    #[test]
    fn one_trailing_slash_is_ignored_on_either_side() {
        let links = [link("https://example.com/"), link("2-Work/Plan")];
        assert_eq!(existing(&links, "https://example.com"), Some(0));
        assert_eq!(existing(&links, "https://example.com/"), Some(0));
        assert_eq!(existing(&links, "2-Work/Plan/"), Some(1));
        let bare = [link("https://example.com")];
        assert_eq!(existing(&bare, "https://example.com/"), Some(0));
    }

    #[test]
    fn an_unknown_target_has_no_position() {
        assert_eq!(existing(&[link("a")], "b"), None);
        assert_eq!(existing(&[], "a"), None);
        let other_path = [link("https://example.com/x")];
        assert_eq!(existing(&other_path, "https://example.com/y"), None);
    }
}
