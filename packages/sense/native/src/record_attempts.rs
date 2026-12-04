//! The attempts part beside the index: how each attempt of a case ended, as
//! `attempts-record.ts` writes it, one entry at each case's row of the index,
//! compressed as a column run is. Everything after recording reads and lays it
//! here: whether a section reads, the retried cases of one, a run laid over a
//! record's, and the fold of a landing's shards. A section that does not read
//! against its index — another layout, another length, damage — is not kept,
//! never an error a reader meets; only the fold refuses it, since it says what
//! the shards said or nothing.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::journey_columns::{self, compress, decompress, Decoded};
use crate::order;
use crate::record_layout::LAYOUT;
use crate::record_parts::Ran;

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

/// The section bytes of `rows`, one entry a case of the index in row order.
pub(crate) fn encode(rows: &[Option<Vec<Laid>>]) -> Result<Vec<u8>, String> {
    let mut bytes = serde_json::to_vec(&SectionOut { version: 2, cases: rows }).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    compress(&bytes, LAYOUT.levels.text)
}

/// The ids of the cases `index` holds, in row order.
pub(crate) fn case_ids(index: &[u8]) -> Result<Vec<String>, String> {
    let (_, decoded): (u8, Decoded) = journey_columns::decode_wanted(index, &["strings.blob", "strings.off", "tests.id"])?;
    let (blob, offsets) = (decoded.held("strings.blob")?, decoded.words("strings.off")?);
    decoded
        .words("tests.id")?
        .into_iter()
        .map(|id| {
            let at = id as usize;
            let (Some(&from), Some(&to)) = (offsets.get(at), offsets.get(at + 1)) else { return Err("string bounds are invalid".to_owned()) };
            let bytes = blob.get(from as usize..to as usize).ok_or_else(|| "string bounds are invalid".to_owned())?;
            std::str::from_utf8(bytes).map(str::to_owned).map_err(|_| "journey string is not UTF-8".to_owned())
        })
        .collect()
}

/// How many cases `index` holds, read off its id column alone.
pub(crate) fn case_count(index: &[u8]) -> Result<usize, String> {
    let (_, decoded): (u8, Decoded) = journey_columns::decode_wanted(index, &["tests.id"])?;
    Ok(decoded.words("tests.id")?.len())
}

/// The section read against `index`, or `None` when attempts were not kept:
/// no index to read it against, or a section this build does not read.
pub(crate) fn kept(section: &[u8], index: Option<&[u8]>) -> Option<Rows> {
    read_section(section, case_count(index?).ok()?).ok()
}

/// A case's attempts in attempt order, two rows for one attempt kept as the
/// one whose JSON sorts first, as `attempts-record.ts` keeps it.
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

/// One run's attempts as a lay takes them.
pub(crate) struct Run<'a> {
    /// Its section, laid over `index`; absent, it kept none.
    pub(crate) section: Option<&'a [u8]>,
    pub(crate) index: &'a [u8],
    /// The cases it ran: theirs are the attempts it replaces.
    pub(crate) ran: &'a [String],
}

/// Each case of `index` with rows in `section`, by id; `None` when the section does not read against it.
fn by_id(section: Option<&[u8]>, index: &[u8]) -> Option<HashMap<String, Vec<Laid>>> {
    let ids = case_ids(index).ok()?;
    let rows = read_section(section?, ids.len()).ok()?;
    Some(ids.into_iter().zip(rows).filter_map(|(id, rows)| rows.map(|rows| (id, rows))).collect())
}

/// The section once `runs` are laid over `prior`, the record's section and
/// the index it was laid over: a case a run ran has the attempts it kept, a
/// later run's over an earlier's, and none when it kept none of the case;
/// every other case of `index`, the index written beside the section, keeps
/// the record's, and a case `index` no longer holds loses its own. A run that
/// ran no case is skipped.
///
/// The section says of every case that its attempts were kept, so it is
/// written only when they were: every run that ran a case kept attempts, and
/// the cases none ran come from a record that kept them. `None` otherwise,
/// which reads as not kept.
pub(crate) fn lay_attempts(prior: Option<(&[u8], &[u8])>, runs: &[Run], index: &[u8]) -> Result<Option<Vec<u8>>, String> {
    let ids = case_ids(index)?;
    let held: HashSet<&str> = ids.iter().map(String::as_str).collect();
    let mut ran: HashSet<&str> = HashSet::new();
    let mut fresh = Some(HashMap::new());
    for run in runs {
        if run.ran.is_empty() {
            continue;
        }
        let own: HashSet<&str> = run.ran.iter().map(String::as_str).collect();
        ran.extend(&own);
        fresh = match (fresh, by_id(run.section, run.index)) {
            (Some(mut rows), Some(kept)) => {
                rows.retain(|id: &String, _| !own.contains(id.as_str()));
                rows.extend(kept.into_iter().filter(|(id, _)| own.contains(id.as_str()) && held.contains(id.as_str())));
                Some(rows)
            }
            _ => None,
        };
    }
    let Some(fresh) = fresh else { return Ok(None) };
    let prior = prior.and_then(|(section, index)| by_id(Some(section), index));
    if prior.is_none() && ids.iter().any(|id| !ran.contains(id.as_str())) {
        return Ok(None);
    }
    let rows: Rows = ids
        .iter()
        .map(|id| if ran.contains(id.as_str()) { fresh.get(id) } else { prior.as_ref().and_then(|prior| prior.get(id)) }.cloned().map(settled))
        .collect();
    encode(&rows).map(Some)
}

/// The shards' attempts (`attempts-record.ts`) as the one run they were: each
/// case's rows from the shard that ran it. A shard's section is read against
/// its own index, `rows[name]`, and one laid over an index of another length
/// is refused. A row a shard carried from its seed, of a case its last-run
/// layer does not name, yields to the shard that ran the case — which
/// reported none of it when it holds no row — and stands when no shard ran it.
/// Two rows left for one attempt are one, the one that sorts first as JSON. A
/// row of a case the folded index, `cases`, does not hold is refused as a lay
/// leaves it out. The section is written with no row when no shard reported an
/// attempt: the shards kept attempts.
pub(crate) fn fold_attempts(
    shards: &[(&str, &[u8], &HashMap<String, String>)],
    rows: &HashMap<String, Vec<String>>,
    cases: Option<&[String]>,
    ran: &HashMap<String, Ran>,
) -> Result<Vec<u8>, String> {
    let anyone: HashSet<&str> = ran.values().flat_map(|own| own.cases.iter().map(String::as_str)).collect();
    let at: HashMap<&str, usize> = cases.unwrap_or_default().iter().enumerate().map(|(row, id)| (id.as_str(), row)).collect();
    let mut laid: Rows = cases.unwrap_or_default().iter().map(|_| None).collect();
    for (name, bytes, renames) in shards {
        let refused = |why: &str| format!("{name}: its attempts section {why}");
        let ids = rows.get(*name).ok_or_else(|| refused("has no case index to read it against"))?;
        let section = read_section(bytes, ids.len()).map_err(refused)?;
        let own = ran.get(*name);
        for (id, attempts) in ids.iter().zip(section) {
            let Some(attempts) = attempts else { continue };
            let case = renames.get(id).unwrap_or(id);
            let Some(row) = cases.and(at.get(case.as_str()).copied()) else {
                return Err(refused(&format!("holds an attempt of `{case}`, a case the combined index does not record")));
            };
            if anyone.contains(case.as_str()) && !own.is_some_and(|own| own.cases.contains(case)) {
                continue;
            }
            laid[row].get_or_insert_with(Vec::new).extend(attempts);
        }
    }
    let laid: Rows = laid.into_iter().map(|attempts| attempts.map(settled)).collect();
    encode(&laid)
}

#[cfg(test)]
#[path = "record_attempts_tests.rs"]
mod tests;
