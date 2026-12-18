// compass: variance-authority.reach.story

use serde_json::json;

use super::*;
use crate::story_route_fixtures::{route_of, stamped, story, with};

/// A telling stamped `first` and `last`, settled at `end` where there is one.
fn told(first: f64, last: f64, end: Option<f64>) -> Route {
    let stamps = stamped(story(&[1, 4], &[]), &[first, last]);
    route_of(&match end {
        Some(end) => with(stamps, json!({ "end": end })),
        None => stamps,
    })
}

fn unstamped() -> Route {
    route_of(&story(&[1], &[]))
}

fn span(heads: &[Vec<Route>], complete: bool) -> Option<(f64, f64, bool, u64)> {
    told_span(heads, complete).map(|span| (span.start, span.end, span.whole, span.heads))
}

#[test]
fn a_span_runs_from_the_first_stamp_to_the_end_of_the_last_telling_and_is_whole_only_when_every_head_kept_every_telling_to_its_end() {
    let settled = || vec![vec![told(5.0, 7.0, Some(9.0))], vec![told(3.0, 4.0, Some(6.0)), told(8.0, 12.0, Some(13.0))]];
    assert_eq!(span(&settled(), true), Some((3.0, 13.0, true, 2)));
    // The execution did not settle.
    assert_eq!(span(&settled(), false), Some((3.0, 13.0, false, 2)));
    // A telling with no end counts its last stamp, and leaves the span short of whole.
    assert_eq!(span(&[vec![told(5.0, 7.0, Some(9.0))], vec![told(3.0, 11.0, None)]], true), Some((3.0, 11.0, false, 2)));
    // A head that told nothing, or told without stamps, is not counted and leaves the span short of whole.
    assert_eq!(span(&[vec![told(5.0, 7.0, Some(9.0))], vec![]], true), Some((5.0, 9.0, false, 1)));
    assert_eq!(span(&[vec![told(5.0, 7.0, Some(9.0))], vec![unstamped()]], true), Some((5.0, 9.0, false, 1)));
    assert_eq!(span(&[vec![told(5.0, 7.0, Some(9.0)), unstamped()]], true), Some((5.0, 9.0, false, 1)));
}

#[test]
fn there_is_no_span_where_no_telling_was_stamped() {
    assert_eq!(span(&[vec![unstamped()], vec![]], true), None);
    assert_eq!(span(&[], true), None);
}

#[test]
fn rows_past_the_limit_are_counted_on_one_line_and_each_shown_row_sits_under_its_head() {
    let rows = || vec!["a".to_owned(), "b".to_owned(), "c".to_owned()];
    assert_eq!(capped(rows(), 2), ["    a", "    b", "  and 1 more"]);
    assert_eq!(capped(rows(), 3), ["    a", "    b", "    c"]);
    assert_eq!(capped(rows(), 0), ["  and 3 more"]);
}
