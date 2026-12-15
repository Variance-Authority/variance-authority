//! Attempts in a landing's fold: kept only when every shard whose last run
//! named cases kept a section, whatever a shard that ran nothing carries.

use super::tests::{cases, combined, last, unbased};
use super::*;
use crate::journey_columns::compress;

/// A section as `attempts-record.ts` writes it, from its JSON text.
fn section(text: &str) -> Vec<u8> {
    compress(format!("{text}\n").as_bytes(), LAYOUT.levels.text).unwrap()
}

/// A record of the one case of `file`, with `parts` beside its index.
fn record(file: &str, parts: Vec<(&'static str, Vec<u8>)>) -> Vec<u8> {
    let mut columns = vec![Column::Plain(LAYOUT.coverage.part("index"), cases(file, "1")), unbased()];
    columns.extend(parts.into_iter().map(|(part, bytes)| Column::Plain(LAYOUT.coverage.part(part), bytes)));
    journey_columns::encode(columns, LAYOUT.coverage.format).unwrap()
}

/// A shared record: it carries `a.test.ts > adds` and its retries, and names no last run.
fn shared() -> Vec<u8> {
    record("a.test.ts", vec![("attempts", section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"passed"}]]}"#))])
}

fn ran(attempts: Option<Vec<u8>>) -> Vec<u8> {
    let mut parts = vec![("last", last("c0ffee", &["b.test.ts"], &["b.test.ts > adds"]))];
    parts.extend(attempts.map(|bytes| ("attempts", bytes)));
    record("b.test.ts", parts)
}

fn attempts_of(bytes: &[u8]) -> Option<Vec<u8>> {
    record_coverage::read(bytes).unwrap().parts.attempts
}

#[test]
fn keeps_no_attempts_when_a_shard_that_ran_cases_kept_none_beside_one_that_ran_nothing() {
    for records in [[shared(), ran(None)], [ran(None), shared()]] {
        let folded = combined(&[&records[0], &records[1]]).unwrap();
        assert!(attempts_of(&folded.bytes).is_none(), "the shard that ran `b.test.ts > adds` kept no attempts, so none are kept");
    }
}

#[test]
fn keeps_the_attempts_of_a_shard_that_ran_cases_beside_one_that_ran_nothing() {
    for records in [[shared(), ran(Some(section(r#"{"version":2,"cases":[null]}"#)))], [ran(Some(section(r#"{"version":2,"cases":[null]}"#))), shared()]] {
        let folded = combined(&[&records[0], &records[1]]).unwrap();
        assert!(attempts_of(&folded.bytes).is_some(), "every shard that ran cases kept attempts, so they are kept");
    }
}
