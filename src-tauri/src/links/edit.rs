//! Edits of the link list, as the `links` overlay makes them. Links have no id: an edit names the position
//! and the link as it was loaded, and is refused when another link is there now. Pure.

use crate::error::{AppError, AppResult};
use crate::store::settings::QuickLink;

/// `Err` unless the link at `index` still is `known`.
fn check(links: &[QuickLink], index: usize, known: &QuickLink) -> AppResult<()> {
    if links.get(index) == Some(known) {
        return Ok(());
    }
    Err(AppError::InvalidInput(
        "This link was changed elsewhere meanwhile.".into(),
    ))
}

/// Adds `link` at the end and answers its position.
pub fn add(links: &mut Vec<QuickLink>, link: QuickLink) -> usize {
    links.push(link);
    links.len() - 1
}

pub fn replace(
    links: &mut [QuickLink],
    index: usize,
    known: &QuickLink,
    link: QuickLink,
) -> AppResult<usize> {
    check(links, index, known)?;
    links[index] = link;
    Ok(index)
}

pub fn remove(links: &mut Vec<QuickLink>, index: usize, known: &QuickLink) -> AppResult<()> {
    check(links, index, known)?;
    links.remove(index);
    Ok(())
}

/// Puts a removed link back where it was, or at the end of a list that is shorter now.
pub fn restore(links: &mut Vec<QuickLink>, index: usize, link: QuickLink) -> usize {
    let index = index.min(links.len());
    links.insert(index, link);
    index
}

/// Moves the link at `index` to the position `to`; the others keep their order.
pub fn shift(
    links: &mut Vec<QuickLink>,
    index: usize,
    known: &QuickLink,
    to: usize,
) -> AppResult<usize> {
    check(links, index, known)?;
    let to = to.min(links.len() - 1);
    let link = links.remove(index);
    links.insert(to, link);
    Ok(to)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::settings::EventWindow;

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

    fn list(targets: &[&str]) -> Vec<QuickLink> {
        targets.iter().map(|target| link(target)).collect()
    }

    fn targets(links: &[QuickLink]) -> Vec<&str> {
        links.iter().map(|link| link.target.as_str()).collect()
    }

    fn assert_stale(result: AppResult<impl std::fmt::Debug>) {
        assert_eq!(
            result.unwrap_err().kind(),
            crate::error::ErrorKind::InvalidInput
        );
    }

    #[test]
    fn adding_appends_and_answers_the_new_position() {
        let mut links = list(&["a", "b"]);
        assert_eq!(add(&mut links, link("c")), 2);
        assert_eq!(targets(&links), ["a", "b", "c"]);
        let mut empty = Vec::new();
        assert_eq!(add(&mut empty, link("a")), 0);
    }

    #[test]
    fn replacing_swaps_the_link_at_its_position() {
        let mut links = list(&["a", "b", "c"]);
        let result = replace(&mut links, 1, &link("b"), link("x"));
        assert_eq!(result.unwrap(), 1);
        assert_eq!(targets(&links), ["a", "x", "c"]);
    }

    #[test]
    fn removing_drops_only_the_link_at_its_position() {
        let mut links = list(&["a", "b", "c"]);
        remove(&mut links, 1, &link("b")).unwrap();
        assert_eq!(targets(&links), ["a", "c"]);
    }

    #[test]
    fn a_changed_link_refuses_replace_remove_and_shift_and_leaves_the_list_alone() {
        let mut links = list(&["a", "b", "c"]);
        assert_stale(replace(&mut links, 1, &link("other"), link("x")));
        assert_stale(remove(&mut links, 1, &link("other")));
        assert_stale(shift(&mut links, 1, &link("other"), 0));
        assert_eq!(targets(&links), ["a", "b", "c"]);
    }

    #[test]
    fn an_index_out_of_range_is_refused_and_leaves_the_list_alone() {
        let mut links = list(&["a", "b"]);
        assert_stale(replace(&mut links, 2, &link("b"), link("x")));
        assert_stale(remove(&mut links, 5, &link("b")));
        assert_stale(shift(&mut links, 2, &link("b"), 0));
        assert_eq!(targets(&links), ["a", "b"]);
    }

    #[test]
    fn an_empty_list_refuses_every_edit_of_a_position() {
        let mut links: Vec<QuickLink> = Vec::new();
        assert_stale(replace(&mut links, 0, &link("a"), link("x")));
        assert_stale(remove(&mut links, 0, &link("a")));
        assert_stale(shift(&mut links, 0, &link("a"), 0));
        assert!(links.is_empty());
    }

    #[test]
    fn two_links_with_one_target_are_told_apart_by_position() {
        let mut links = list(&["same", "b", "same"]);
        assert_stale(remove(&mut links, 1, &link("same")));
        remove(&mut links, 2, &link("same")).unwrap();
        assert_eq!(targets(&links), ["same", "b"]);

        let mut links = list(&["same", "same"]);
        let mut other = link("same");
        other.title = "Other".into();
        links[1] = other.clone();
        assert_stale(replace(&mut links, 0, &other, link("x")));
        assert_eq!(replace(&mut links, 1, &other, link("x")).unwrap(), 1);
        assert_eq!(targets(&links), ["same", "x"]);
    }

    #[test]
    fn restoring_puts_the_link_back_at_its_position() {
        let mut links = list(&["a", "c"]);
        assert_eq!(restore(&mut links, 1, link("b")), 1);
        assert_eq!(targets(&links), ["a", "b", "c"]);
    }

    #[test]
    fn restoring_past_the_end_appends() {
        let mut links = list(&["a"]);
        assert_eq!(restore(&mut links, 7, link("b")), 1);
        assert_eq!(targets(&links), ["a", "b"]);
        let mut empty = Vec::new();
        assert_eq!(restore(&mut empty, 3, link("a")), 0);
        assert_eq!(targets(&empty), ["a"]);
    }

    #[test]
    fn shifting_moves_one_link_and_keeps_the_others_in_order() {
        let cases: [(usize, usize, [&str; 4]); 5] = [
            (2, 1, ["a", "c", "b", "d"]),
            (1, 2, ["a", "c", "b", "d"]),
            (3, 0, ["d", "a", "b", "c"]),
            (0, 3, ["b", "c", "d", "a"]),
            (1, 1, ["a", "b", "c", "d"]),
        ];
        for (index, to, expected) in cases {
            let mut links = list(&["a", "b", "c", "d"]);
            let known = links[index].clone();
            assert_eq!(
                shift(&mut links, index, &known, to).unwrap(),
                to,
                "{index} to {to}"
            );
            assert_eq!(targets(&links), expected, "{index} to {to}");
        }
    }

    #[test]
    fn shifting_past_the_end_moves_to_the_last_position() {
        let mut links = list(&["a", "b", "c"]);
        assert_eq!(shift(&mut links, 0, &link("a"), 99).unwrap(), 2);
        assert_eq!(targets(&links), ["b", "c", "a"]);
    }
}
