//! The attempts part beside the index: how each attempt of a case ended, one
//! entry at each case's row of the index, compressed as a column run is.
//! Everything after recording reads and lays it here: whether a section reads,
//! the retried cases of one, and one lay for a run over a record's and for the
//! fold of a landing's shards. A section that does not read against its index
//! — another layout, another length, damage — is not kept, never an error a
//! reader meets; only the fold refuses it, since it says what the shards said
//! or nothing.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::case_shard;
use crate::journey_columns::{self, compress, decompress};
use crate::order;
use crate::record_layout::LAYOUT;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Section {
    version: u32,
    cases: Vec<Option<Vec<Laid>>>,
}

/// One attempt as the section lays it, at its case's row.
#[derive(Clone, Deserialize, Serialize)]
pub(crate) struct Laid {
    pub(crate) attempt: u64,
    pub(crate) ended: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) duration: Option<serde_json::Number>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) frame: Option<String>,
}

#[derive(Serialize)]
struct SectionOut<'a> {
    version: u32,
    cases: &'a [Option<Vec<Laid>>],
}

/// Each case's attempts at its row: `None` where the runner reported none.
pub(crate) type Rows = Vec<Option<Vec<Laid>>>;

/// The most bytes a section over `cases` cases decodes to: more is damage, not attempts.
pub(crate) fn bound(cases: usize) -> usize {
    cases.saturating_add(1).saturating_mul(LAYOUT.cases.attempt_text)
}

/// The section `bytes` read against an index of `cases` rows, or why it is not one this build reads.
pub(crate) fn read_section(bytes: &[u8], cases: usize) -> Result<Rows, &'static str> {
    let text = decompress(bytes, bound(cases)).map_err(|_| "is not one this build reads")?;
    let section: Section = serde_json::from_slice(&text).map_err(|_| "is not one this build reads")?;
    if section.version != 2 {
        return Err("is not version 2");
    }
    if section.cases.len() != cases {
        return Err("was laid over another case index");
    }
    if section.cases.iter().flatten().flatten().any(|attempt| attempt.attempt < 1) {
        return Err("holds a row that names no case, attempt and ending");
    }
    Ok(section.cases)
}

/// The section bytes of `rows`, one entry a case of the index in row order,
/// or why it is not written: text past what the layout bounds a section over
/// that many cases at, which a reader would take for damage.
pub(crate) fn encode(rows: &[Option<Vec<Laid>>]) -> Result<Result<Vec<u8>, String>, String> {
    let mut bytes = serde_json::to_vec(&SectionOut { version: 2, cases: rows }).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    if bytes.len() > bound(rows.len()) {
        return Ok(Err(format!("the attempts of {} cases take {} bytes, past what the record keeps; it keeps none of this run's", rows.len(), bytes.len())));
    }
    compress(&bytes, LAYOUT.levels.text).map(Ok)
}

/// The cases a case index holds, read off it once.
pub(crate) struct Cases {
    /// Their ids, in row order.
    pub(crate) ids: Vec<String>,
    /// Each one's test file, in row order; empty unless asked for.
    pub(crate) files: Vec<String>,
}

/// The cases `index` holds, with their test files when `files` is set.
pub(crate) fn cases_of(index: &[u8], files: bool) -> Result<Cases, String> {
    let wanted: &[&str] = if files { &["strings.blob", "strings.off", "tests.id", "tests.file"] } else { &["strings.blob", "strings.off", "tests.id"] };
    let (_, decoded) = journey_columns::decode_wanted(index, wanted)?;
    let strings = case_shard::strings(&decoded)?;
    let read = |column: &str| -> Result<Vec<String>, String> {
        decoded.words(column)?.into_iter().map(|id| case_shard::string(&strings, id).map(str::to_owned)).collect()
    };
    Ok(Cases { ids: read("tests.id")?, files: if files { read("tests.file")? } else { Vec::new() } })
}

/// How many cases `index` holds, read off its id column alone.
pub(crate) fn case_count(index: &[u8]) -> Result<usize, String> {
    let (_, decoded) = journey_columns::decode_wanted(index, &["tests.id"])?;
    Ok(decoded.words("tests.id")?.len())
}

/// The section read against `index`, or `None` when attempts were not kept:
/// no index to read it against, or a section this build does not read.
pub(crate) fn kept(section: &[u8], index: Option<&[u8]>) -> Option<Rows> {
    read_section(section, case_count(index?).ok()?).ok()
}

/// A case's attempts in attempt order, two rows for one attempt kept as the
/// one whose JSON sorts first by code unit.
fn settled(mut attempts: Vec<Laid>) -> Vec<Laid> {
    attempts.sort_by_key(|attempt| attempt.attempt);
    let text = |attempt: &Laid| serde_json::to_string(attempt).unwrap_or_default();
    let mut out: Vec<Laid> = Vec::with_capacity(attempts.len());
    for attempt in attempts {
        match out.last_mut() {
            Some(held) if held.attempt == attempt.attempt => {
                if order::code_unit(&text(&attempt), &text(held)).is_lt() {
                    *held = attempt;
                }
            }
            _ => out.push(attempt),
        }
    }
    out
}

/// What a lay makes of a section that does not read against its index.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Unreadable {
    /// An error: a fold says what its shards said, or nothing.
    Refused,
    /// Attempts not kept: what a run or a record laid says no more than was observed.
    NotKept,
}

/// The attempts one run hands a lay.
pub(crate) enum Held<'a> {
    /// None: the run kept no attempts.
    None,
    /// A section, laid over the run's own index, whose case ids are `ids`; `None` when it has no index.
    Section { bytes: &'a [u8], ids: Option<&'a [String]> },
    /// Rows by case id, as the run's writer handed them.
    Named(Vec<(String, Vec<Laid>)>),
}

/// One run of a lay.
pub(crate) struct Run<'a> {
    /// What a refusal names it by.
    pub(crate) name: &'a str,
    pub(crate) held: Held<'a>,
    /// The cases it ran, by the id the laid index gives them: theirs are the attempts it replaces.
    pub(crate) ran: HashSet<&'a str>,
    /// The ids its index gives cases the laid index renamed.
    pub(crate) renames: Option<&'a HashMap<String, String>>,
}

/// Where a lay takes the attempts of the cases no run ran.
pub(crate) enum Base<'a> {
    /// The record's section and the index it was laid over; `None` when it kept none.
    Record(Option<(&'a [u8], &'a [u8])>),
    /// The rows the runs carried of them, as a shard's seed carries the record it started from.
    Carried,
}

/// What a lay leaves.
pub(crate) enum Lay {
    /// The section, beside the laid index.
    Kept(Vec<u8>),
    /// No section: attempts were not kept.
    NotKept,
    /// No section, and why: the attempts were past what the record keeps.
    Past(String),
}

/// The section once `runs` are laid as one run over `base`, beside the index
/// whose case ids are `ids`. A case a run ran has the attempts the runs that
/// ran it kept, two rows for one attempt kept as one; every other case of
/// `ids` takes `base`'s, and a case `ids` does not hold is left out — or,
/// when `unreadable` refuses, refused. A run's rows of a case it did not run
/// lay only as carried, when no run ran the case. A run that ran no case
/// lays nothing but what it carried.
///
/// The section says of every case that its attempts were kept, so it is
/// written only when they were: every run that ran a case kept attempts, and
/// the cases none ran come from a record that kept them. Otherwise, and on a
/// section that does not read when `unreadable` does not refuse it, attempts
/// were not kept.
pub(crate) fn lay(base: Base, runs: &[Run], ids: &[String], unreadable: Unreadable) -> Result<Lay, String> {
    let at: HashMap<&str, usize> = ids.iter().enumerate().map(|(row, id)| (id.as_str(), row)).collect();
    let anyone: HashSet<&str> = runs.iter().flat_map(|run| run.ran.iter().copied()).collect();
    let carried = matches!(base, Base::Carried);
    let mut fresh: Rows = vec![None; ids.len()];
    let mut seed: Rows = vec![None; ids.len()];
    for run in runs {
        if run.ran.is_empty() && !carried {
            continue;
        }
        let refused = |why: &str| format!("{}: its attempts section {why}", run.name);
        let rows: Vec<(String, Vec<Laid>)> = match &run.held {
            Held::None if run.ran.is_empty() => continue,
            Held::None => return Ok(Lay::NotKept),
            Held::Named(rows) => rows.clone(),
            Held::Section { bytes, ids: own } => {
                let read = own.ok_or("has no case index to read it against").and_then(|own| read_section(bytes, own.len()).map(|rows| (own, rows)));
                match (read, unreadable) {
                    (Ok((own, rows)), _) => own.iter().zip(rows).filter_map(|(id, rows)| rows.map(|rows| (id.clone(), rows))).collect(),
                    (Err(why), Unreadable::Refused) => return Err(refused(why)),
                    (Err(_), Unreadable::NotKept) => return Ok(Lay::NotKept),
                }
            }
        };
        for (id, attempts) in rows {
            let case = run.renames.and_then(|renames| renames.get(&id)).map_or(id.as_str(), String::as_str);
            let Some(&row) = at.get(case) else {
                if unreadable == Unreadable::Refused {
                    return Err(refused(&format!("holds an attempt of `{case}`, a case the combined index does not record")));
                }
                continue;
            };
            let into = if run.ran.contains(case) { &mut fresh } else if !anyone.contains(case) { &mut seed } else { continue };
            into[row].get_or_insert_with(Vec::new).extend(attempts);
        }
    }
    let prior = match base {
        Base::Carried => Some(seed),
        Base::Record(record) => record.and_then(|(section, index)| {
            let prior = cases_of(index, false).ok()?.ids;
            let rows = read_section(section, prior.len()).ok()?;
            let by_id: HashMap<String, Vec<Laid>> = prior.into_iter().zip(rows).filter_map(|(id, rows)| rows.map(|rows| (id, rows))).collect();
            Some(ids.iter().map(|id| by_id.get(id).cloned()).collect())
        }),
    };
    let rows: Rows = match prior {
        Some(prior) => ids.iter().zip(fresh).zip(prior).map(|((id, fresh), prior)| if anyone.contains(id.as_str()) { fresh } else { prior }).collect(),
        None if ids.iter().all(|id| anyone.contains(id.as_str())) => fresh,
        None => return Ok(Lay::NotKept),
    };
    let rows: Rows = rows.into_iter().map(|attempts| attempts.map(settled)).collect();
    Ok(match encode(&rows)? {
        Ok(bytes) => Lay::Kept(bytes),
        Err(past) => Lay::Past(past),
    })
}

#[cfg(test)]
#[path = "record_attempts_tests.rs"]
mod tests;
