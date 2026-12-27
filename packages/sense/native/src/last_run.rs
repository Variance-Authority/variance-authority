//! The run each test last finished in, and whether a run held the text there now.
//!
//! The Rust and Node selectors, and every reader that places a test, ask here:
//! a second copy that ordered the runs otherwise would skip a test for a text
//! an earlier run held.

// compass: variance-authority.reach

use std::collections::HashMap;

use napi_derive::napi;

/// Where each test file last finished, as an index into `standing` followed by
/// `landings`: the runs landed since the record was made are later than every
/// stand in it, and within each the later run is listed later.
pub(crate) fn last_finished<'r>(standing: &[Vec<&'r str>], landings: &[Vec<&'r str>]) -> HashMap<&'r str, usize> {
    let runs = standing.iter().chain(landings).enumerate();
    runs.flat_map(|(at, files)| files.iter().map(move |file| (*file, at))).collect()
}

/// Whether a run held the text there now: the text it names is one of `now`, the digests of that
/// text. A run that names none does not know its text, so it never says so.
pub(crate) fn held(named: Option<&str>, now: &[Option<&str>]) -> bool {
    named.is_some() && now.contains(&named)
}

/// [`last_finished`] for each of `tests`, `null` for one no run lists.
/// bound: the tests asked
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn last_finished_in(standing: Vec<Vec<String>>, landings: Vec<Vec<String>>, tests: Vec<String>) -> Vec<Option<u32>> {
    let (standing, landings) = (borrowed(&standing), borrowed(&landings));
    let last = last_finished(&standing, &landings);
    tests.iter().map(|test| last.get(test.as_str()).and_then(|at| u32::try_from(*at).ok())).collect()
}

fn borrowed(runs: &[Vec<String>]) -> Vec<Vec<&str>> {
    runs.iter().map(|files| files.iter().map(String::as_str).collect()).collect()
}

/// [`held`] for one text a run names, `null` where it says it does not know it.
/// bound: the digests of one text
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn run_held(named: Option<String>, now: Vec<Option<String>>) -> bool {
    let now: Vec<_> = now.iter().map(Option::as_deref).collect();
    held(named.as_deref(), &now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_test_last_finished_in_the_latest_run_that_lists_it_and_a_landing_is_later_than_any_stand() {
        let last = last_finished(&[vec!["a", "b"], vec!["b", "c"]], &[vec!["c"], vec!["c", "d"]]);
        assert_eq!(["a", "b", "c", "d", "e"].map(|test| last.get(test).copied()), [Some(0), Some(1), Some(3), Some(3), None]);
    }

    #[test]
    fn a_run_held_a_text_only_where_it_names_one_of_its_digests() {
        assert!(held(Some("one"), &[None, Some("one")]));
        assert!(!held(Some("one"), &[None, Some("two")]));
        assert!(!held(None, &[None]), "two texts nobody knows are not one text");
    }
}
