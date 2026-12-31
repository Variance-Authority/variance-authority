//! Another leg cut from a finished answer, so every shard of one plan reads the change once.

// compass: variance-authority.reach

use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::{json, Value};

use super::leg::{Counts, Leg, Place};
use super::render::sorted;

/// `answer`, given for the open leg from 0 in the format the Node side asks for, as `leg` cuts it.
/// Nothing where it is not such an answer.
pub(crate) fn recut(answer: &str, leg: Leg) -> Option<String> {
    let uncut: Value = serde_json::from_str(answer).ok()?;
    let asked = uncut.get("leg")?;
    if asked.get("from")?.as_u64()? != 0 || asked.get("to").is_some() {
        return None;
    }
    let mut cut = uncut.clone();
    cut["leg"] = serde_json::to_value(leg).ok()?;
    if uncut.get("distances").is_none() {
        cut["notes"][0] = if let Some(index) = uncut["held"]["staleIndex"].as_str() { leg.stale(index) }
            else if uncut.get("fell").is_some() { leg.fell() }
            else { leg.unnarrowed() }.into();
        if leg.later() {
            cut["only"] = json!([]);
        }
        return serde_json::to_string(&cut).ok();
    }

    let held = uncut.get("held")?;
    let (skip, whole, incomplete) = (names(&uncut, "skip")?, names(held, "whole")?, names(&uncut, "incomplete").unwrap_or_default());
    let hopped: HashSet<_> = names(held, "placed")?.into_iter().collect();
    let measured: HashMap<&str, Place> = uncut["distances"]
        .as_array()?
        .iter()
        .map(|one| {
            let (test, hops) = (one.get("test")?.as_str()?, one.get("hops").and_then(Value::as_u64).map(|hops| hops as usize));
            Some((test, if hopped.contains(test) { Place::Hopped(hops) } else { Place::Entered(hops) }))
        })
        .collect::<Option<_>>()?;
    let unseen = incomplete.iter().filter(|test| !measured.contains_key(*test)).map(|&test| (test, Place::Unseen));
    let tests: Vec<_> = measured.iter().map(|(&test, &place)| (test, place)).chain(unseen).collect();

    let (left, notes) = leg.cut(&tests, &names(held, "unrunAtHead")?.into_iter().collect());
    let outside: HashSet<_> = left.iter().copied().collect();
    let skipped: HashSet<_> = skip.iter().chain(&left).copied().collect();
    let on = Counts { skipped: skip.len(), whole: whole.len(), to_mainline: names(held, "mainline")?.len(), to: held.get("leftTo")?.as_str()?, added: names(held, "added")?.len() };
    cut["because"] = leg.because(&on, left.len(), skipped.len()).into();
    if leg.later() {
        let runs: HashSet<_> = whole.iter().copied().chain(tests.iter().map(|&(test, _)| test)).filter(|test| !skipped.contains(test)).collect();
        cut["only"] = sorted(runs).into();
    }
    let leg_notes = held.get("legNotes")?.as_u64()? as usize;
    let notes = notes.into_iter().map(Value::String)
        .chain(uncut["notes"].as_array()?.iter().skip(leg_notes).cloned()).collect();
    cut["notes"] = Value::Array(notes);
    if let Some(Value::Array(selected)) = cut.get_mut("selected") {
        selected.retain(|cause| !cause["test"].as_str().is_some_and(|test| outside.contains(test)));
    }
    if uncut.get("incomplete").is_some() {
        cut["incomplete"] = incomplete.into_iter().filter(|test| !outside.contains(test)).collect();
    }
    cut["skip"] = sorted(skipped).into();
    cut["left"] = left.into();
    serde_json::to_string(&cut).ok()
}

/// The entered lines of the selected reasons, where all tests refer to the
/// same recorded text. The case reader can then ask for only these files.
pub(crate) fn entered_lines(answer: &str) -> Option<BTreeMap<String, Vec<(u32, u32)>>> {
    let answer: Value = serde_json::from_str(answer).ok()?;
    if answer["ground"] != "read" || answer["held"]["stands"].as_bool() != Some(false) {
        return None;
    }
    let mut files: BTreeMap<String, Vec<(u32, u32)>> = BTreeMap::new();
    if let Some(selected) = answer["selected"].as_array() {
        let reasons = answer["reasons"].as_array()?;
        for cause in selected {
            for at in cause["reasons"].as_array()? {
                let reason = reasons.get(usize::try_from(at.as_u64()?).ok()?)?;
                if reason["kind"] == "region" {
                    let file = reason["file"].as_str()?;
                    let start = u32::try_from(reason["startLine"].as_u64()?).ok()?;
                    let end = u32::try_from(reason["endLine"].as_u64()?).ok()?;
                    files.entry(file.to_owned()).or_default().push((start, end));
                }
            }
        }
    }
    Some(files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_selected_regions_on_the_records_text_enter_the_case_reading() {
        let mut answer = json!({
            "ground": "read",
            "held": { "stands": false },
            "selected": [{"test": "test/held.test.ts", "reasons": [0, 1, 2]}],
            "reasons": [
                {"kind": "region", "file": "src/held.ts", "startLine": 1, "endLine": 2},
                {"kind": "precondition", "name": "settings.ts"},
                {"kind": "region", "file": "src/held.ts", "startLine": 5, "endLine": 8},
                {"kind": "region", "file": "src/left.ts", "startLine": 2, "endLine": 3},
            ],
        });
        let lines = entered_lines(&answer.to_string()).unwrap();
        assert_eq!(lines, BTreeMap::from([("src/held.ts".to_owned(), vec![(1, 2), (5, 8)])]));
        answer["held"]["stands"] = true.into();
        assert!(entered_lines(&answer.to_string()).is_none());
        assert!(entered_lines(r#"{"ground":"no-journal"}"#).is_none());
        answer.as_object_mut().unwrap().remove("held");
        assert!(entered_lines(&answer.to_string()).is_none());
        assert_eq!(entered_lines(r#"{"ground":"read","held":{"stands":false}}"#), Some(BTreeMap::new()));
    }
}

fn names<'a>(of: &'a Value, key: &str) -> Option<Vec<&'a str>> {
    of.get(key)?.as_array()?.iter().map(Value::as_str).collect()
}
