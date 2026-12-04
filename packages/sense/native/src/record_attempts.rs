//! The fold of the attempts part beside the index: how each attempt of a
//! case ended, as `attempts-record.ts` writes it. Each shard lays its cases'
//! attempts at their rows in its own index, and the fold lays them again at
//! their rows in the folded index, compressed as a column run is. A part that
//! does not read is refused: the fold says what the shards said, or nothing.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::journey_columns::{compress, decompress};
use crate::order;
use crate::record_layout::LAYOUT;
use crate::record_parts::Ran;

/// The most bytes a section may decode to: more is damage, not attempts.
const LIMIT: usize = 1 << 32;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Section {
    version: u32,
    cases: Vec<Option<Vec<Laid>>>,
}

#[derive(Deserialize, Serialize)]
struct Laid {
    attempt: u64,
    ended: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    duration: Option<serde_json::Number>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    frame: Option<String>,
}

#[derive(Serialize)]
struct SectionOut {
    version: u32,
    cases: Vec<Option<Vec<Laid>>>,
}

/// The shards' attempts (`attempts-record.ts`) as the one run they were: each
/// case's rows from the shard that ran it. A shard's section is read against
/// its own index, `rows[name]`, and one laid over an index of another length
/// is refused. A row a shard carried from its seed, of a case its last-run
/// layer does not name, yields to the shard that ran the case — which
/// reported none of it when it holds no row — and stands when no shard ran it.
/// Two rows left for one attempt are one, the one that sorts first as JSON, as
/// `attempts-record.ts` keeps it. A row of a case the folded index, `cases`,
/// does not hold is refused as `layAttempts` refuses it. The section is
/// written with no row when no shard reported an attempt: the shards kept
/// attempts.
pub(crate) fn fold_attempts(
    shards: &[(&str, &[u8], &HashMap<String, String>)],
    rows: &HashMap<String, Vec<String>>,
    cases: Option<&[String]>,
    ran: &HashMap<String, Ran>,
) -> Result<Vec<u8>, String> {
    let anyone: HashSet<&str> = ran.values().flat_map(|own| own.cases.iter().map(String::as_str)).collect();
    let at: HashMap<&str, usize> = cases.unwrap_or_default().iter().enumerate().map(|(row, id)| (id.as_str(), row)).collect();
    let mut kept: HashMap<(usize, u64), (String, Laid)> = HashMap::new();
    for (name, bytes, renames) in shards {
        let refused = |why: &str| format!("{name}: its attempts section {why}");
        let text = decompress(bytes, LIMIT).map_err(|_| refused("is not one this build reads"))?;
        let section: Section = serde_json::from_slice(&text).map_err(|_| refused("is not one this build reads"))?;
        if section.version != 2 {
            return Err(refused("is not version 2"));
        }
        let ids = rows.get(*name).ok_or_else(|| refused("has no case index to read it against"))?;
        if section.cases.len() != ids.len() {
            return Err(refused("was laid over another case index"));
        }
        let own = ran.get(*name);
        for (id, laid) in ids.iter().zip(section.cases) {
            let Some(laid) = laid else { continue };
            let case = renames.get(id).unwrap_or(id);
            let Some(row) = cases.and(at.get(case.as_str()).copied()) else {
                return Err(refused(&format!("holds an attempt of `{case}`, a case the combined index does not record")));
            };
            if anyone.contains(case.as_str()) && !own.is_some_and(|own| own.cases.contains(case)) {
                continue;
            }
            for attempt in laid {
                if attempt.attempt < 1 {
                    return Err(refused("holds a row that names no case, attempt and ending"));
                }
                let text = serde_json::to_string(&attempt).map_err(|error| error.to_string())?;
                let key = (row, attempt.attempt);
                if kept.get(&key).is_none_or(|(held, _)| order::code_unit(&text, held).is_lt()) {
                    kept.insert(key, (text, attempt));
                }
            }
        }
    }
    let mut laid: Vec<Option<Vec<Laid>>> = cases.unwrap_or_default().iter().map(|_| None).collect();
    let mut attempts: Vec<((usize, u64), Laid)> = kept.into_iter().map(|(key, (_, attempt))| (key, attempt)).collect();
    attempts.sort_by_key(|(key, _)| *key);
    for ((row, _), attempt) in attempts {
        laid[row].get_or_insert_with(Vec::new).push(attempt);
    }
    let mut bytes = serde_json::to_vec(&SectionOut { version: 2, cases: laid }).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    compress(&bytes, LAYOUT.levels.text)
}

#[cfg(test)]
#[path = "record_attempts_tests.rs"]
mod tests;
