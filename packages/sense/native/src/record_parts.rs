//! The folds of the case parts beside the index: the last-run layer and the
//! Eyes journals. Each is the part one run of every shard would have written,
//! with every case named by the id the folded index gives it.
//!
//! Both are JSON. `written` here spells the last-run section for a landing too,
//! and the journals are spelled as `eyes-record.ts` writes them, so a record the
//! fold writes reads exactly as one a landing wrote. A part
//! that does not parse is refused: the fold says what the shards said, or
//! nothing.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

use crate::case_shard::{put, Varints};
use crate::order;
use crate::record_start::{last_started, LastStart};

/// The last-run layer, its fields in the order `LastCaseRun` spells them.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Last {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub commit: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    pub at: String,
    pub files: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unbased: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none", serialize_with = "texts_in_order")]
    pub before_texts: Option<BTreeMap<String, String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub began: Option<bool>,
    pub cases: Cases,
}

/// Legacy identities, or references into the case index beside this layer.
/// The object spelling refuses in older readers instead of looking like ids.
#[derive(Deserialize, Serialize)]
#[serde(untagged)]
pub(crate) enum Cases {
    Ids(Vec<String>),
    Rows { references: Vec<Reference> },
}

#[derive(Deserialize, Serialize)]
#[serde(untagged)]
pub(crate) enum Reference {
    Row(u32),
    Id(String),
}

impl Cases {
    /// The highest row of the index named, if any is.
    pub(crate) fn last_row(&self) -> Option<u32> {
        match self {
            Self::Ids(_) => None,
            Self::Rows { references } => references.iter().filter_map(|reference| if let Reference::Row(row) = reference { Some(*row) } else { None }).max(),
        }
    }

    fn resolved(&self, rows: Option<&Vec<String>>) -> Result<Vec<String>, String> {
        match self {
            Self::Ids(ids) => Ok(ids.clone()),
            Self::Rows { references } => references.iter().map(|reference| match reference {
                Reference::Id(id) => Ok(id.clone()),
                Reference::Row(row) => rows.and_then(|ids| ids.get(*row as usize)).cloned()
                    .ok_or_else(|| format!("its last-run layer names an unresolved case row: {row}")),
            }).collect(),
        }
    }
}

/// The texts by file, their files in code-unit order.
fn texts_in_order<S: serde::Serializer>(texts: &Option<BTreeMap<String, String>>, serializer: S) -> Result<S::Ok, S::Error> {
    use serde::ser::SerializeMap;
    let mut files: Vec<(&String, &String)> = texts.iter().flatten().collect();
    files.sort_by(|left, right| order::code_unit(left.0, right.0));
    let mut map = serializer.serialize_map(Some(files.len()))?;
    for (file, text) in files {
        map.serialize_entry(file, text)?;
    }
    map.end()
}

/// The id a shard's case is called by in the fold.
fn renamed<'a>(renamed: &'a HashMap<String, String>, id: &'a str) -> &'a str {
    renamed.get(id).map_or(id, String::as_str)
}

/// The values once each, in code-unit order.
pub(crate) fn sorted(values: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut values: Vec<String> = values.into_iter().collect::<BTreeSet<_>>().into_iter().collect();
    values.sort_by(|left, right| order::code_unit(left, right));
    values
}

/// The commit a shard's last-run layer names, and the files it ran.
pub(crate) fn last_run(bytes: &[u8]) -> Result<(Option<String>, Vec<String>), String> {
    let last = read_last(bytes)?;
    Ok((last.commit, last.files))
}

pub(crate) fn read_last(bytes: &[u8]) -> Result<Last, String> {
    serde_json::from_slice(bytes).map_err(|error| format!("its last-run layer is not one this build reads: {error}"))
}

/// The shards' last-run layers as the one run they were. Each shard is
/// `(name, layer, renamed)`. The shards ran at one commit over one before
/// layer; together they ran every file any ran, and recorded every case any
/// recorded. The fold began over no index when every shard did, and a shard
/// that began over none beside one that began over a record split the suite
/// against another plan, so it fails as [`unstable`] too.
/// Shards that ran at two commits, over two before layers, or over two texts
/// of one module started from different records, and fail as [`unstable`].
pub(crate) fn fold_last(
    shards: &[(&str, &[u8], &HashMap<String, String>)],
    rows: &HashMap<String, Vec<String>>,
    combined: &[String],
) -> Result<Vec<u8>, String> {
    let read: Vec<(&str, Last, &HashMap<String, String>)> = shards
        .iter()
        .map(|(name, bytes, renames)| read_last(bytes).map(|last| (*name, last, *renames)).map_err(|error| format!("{name}: {error}")))
        .collect::<Result<_, _>>()?;
    let starts: Vec<LastStart> = read
        .iter()
        .map(|(name, last, _)| LastStart {
            shard: name,
            commit: last.commit.as_deref(),
            before: last.before.as_deref(),
            began: last.began == Some(true),
            texts: last.before_texts.as_ref(),
        })
        .collect();
    let started = last_started(&starts)?;
    let unbased = sorted(read.iter().flat_map(|(_, last, _)| last.unbased.iter().flatten().cloned()));
    let recorded = read.iter().map(|(name, last, renames)| {
        last.cases.resolved(rows.get(*name)).map(|ids| ids.into_iter().map(|id| renamed(renames, &id).to_owned()).collect::<Vec<_>>())
            .map_err(|error| format!("{name}: {error}"))
    }).collect::<Result<Vec<_>, _>>()?;
    let recorded = sorted(recorded.into_iter().flatten());
    let folded = Last {
        commit: started.commit,
        before: started.before,
        at: read.iter().map(|(_, last, _)| last.at.as_str()).max_by(|left, right| order::code_unit(left, right)).unwrap_or_default().to_owned(),
        files: sorted(read.iter().flat_map(|(_, last, _)| last.files.iter().cloned())),
        unbased: (!unbased.is_empty()).then_some(unbased),
        before_texts: (!started.texts.is_empty()).then_some(started.texts),
        began: started.began.then_some(true),
        cases: named_in(combined, recorded.iter()),
    };
    written(&folded)
}

/// `ids` as rows of the index whose cases are `rows`. A case the index does not
/// hold, one it retired, keeps its id.
pub(crate) fn named_in<'a>(rows: &[String], ids: impl Iterator<Item = &'a String>) -> Cases {
    let positions: HashMap<&str, u32> = rows.iter().enumerate().map(|(row, id)| (id.as_str(), row as u32)).collect();
    let references = ids.map(|id| positions.get(id.as_str()).map_or_else(|| Reference::Id(id.clone()), |row| Reference::Row(*row))).collect();
    Cases::Rows { references }
}

/// The last-run section, spelled as every writer of one spells it.
pub(crate) fn written(last: &Last) -> Result<Vec<u8>, String> {
    let mut bytes = serde_json::to_vec_pretty(last).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    Ok(bytes)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Eyes<'a> {
    version: u32,
    watched: Vec<String>,
    #[serde(borrow)]
    journals: Vec<Journal<'a>>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Journal<'a> {
    case: String,
    attempt: u64,
    #[serde(borrow)]
    journal: &'a RawValue,
}

#[derive(Serialize)]
struct EyesOut<'a> {
    version: u32,
    watched: Vec<String>,
    journals: Vec<Journal<'a>>,
}

/// The shards' Eyes as the one run they were: every case watched by any, and
/// each case's journal for each attempt. An attempt of a case ran in one shard,
/// so two shards that hold different journals for it are refused, naming
/// both, and a journal of a case the folded index, `cases`, does not hold is
/// refused as `layEyes` refuses it. `cases` is `None` when no shard kept
/// cases, and every journal is then refused.
pub(crate) fn fold_eyes(shards: &[(&str, &[u8], &HashMap<String, String>)], cases: Option<&HashSet<String>>) -> Result<Vec<u8>, String> {
    let mut watched: BTreeSet<String> = BTreeSet::new();
    let mut journals: HashMap<(String, u64), (&str, Journal<'_>)> = HashMap::new();
    for (name, bytes, renames) in shards {
        let refused = |why: &str| format!("{name}: its eyes section {why}");
        let eyes: Eyes<'_> = serde_json::from_slice(bytes).map_err(|_| refused("is not one this build reads"))?;
        if eyes.version != 1 {
            return Err(refused("is not version 1"));
        }
        watched.extend(eyes.watched.iter().map(|id| renamed(renames, id).to_owned()));
        for row in eyes.journals {
            if row.case.is_empty() || row.attempt < 1 || !row.journal.get().starts_with(['{', '[']) {
                return Err(refused("holds a row that names no case and attempt"));
            }
            let case = renamed(renames, &row.case).to_owned();
            match cases {
                Some(cases) if !cases.contains(&case) => {
                    return Err(refused(&format!("holds a journal of `{case}`, a case the combined index does not record")));
                }
                Some(_) => {}
                None => {
                    return Err(refused(&format!(
                        "holds a journal of `{case}`, and no shard kept cases, so the combined record has no case index to name it."
                    )));
                }
            }
            watched.insert(case.clone());
            let key = (case.clone(), row.attempt);
            match journals.get(&key) {
                Some((held, journal)) if journal.journal.get() != row.journal.get() => {
                    let (first, second) = if order::code_unit(held, name).is_le() { (*held, *name) } else { (*name, *held) };
                    return Err(format!(
                        "{first} and {second} hold different Eyes journals for `{case}` attempt {}, so they are not shards of one run and cannot be folded into one.",
                        row.attempt
                    ));
                }
                Some(_) => {}
                None => {
                    journals.insert(key, (name, Journal { case, attempt: row.attempt, journal: row.journal }));
                }
            }
        }
    }
    let mut journals: Vec<Journal<'_>> = journals.into_values().map(|(_, journal)| journal).collect();
    journals.sort_by(|left, right| order::code_unit(&left.case, &right.case).then(left.attempt.cmp(&right.attempt)));
    let section = EyesOut { version: 1, watched: sorted(watched), journals };
    let mut bytes = serde_json::to_vec(&section).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    Ok(bytes)
}

/// A `cases.readings` section as `write_readings` writes it: each case's
/// bytes, kept as written, and what each test file ran over.
pub(crate) struct ReadingsIn<'a> {
    pub cases: Vec<(String, &'a [u8])>,
    pub inputs: Vec<(String, String)>,
}

/// The section in `bytes`; one an earlier build wrote as JSON holds nothing,
/// since readings are only what earlier runs saw.
pub(crate) fn read_readings(bytes: &[u8]) -> Result<ReadingsIn<'_>, String> {
    if bytes.starts_with(b"{\"") {
        return Ok(ReadingsIn { cases: Vec::new(), inputs: Vec::new() });
    }
    let mut reader = Varints::new(bytes);
    let text = |bytes: Vec<u8>| String::from_utf8(bytes).map_err(|error| error.to_string());
    let count = reader.take()?;
    let mut cases = Vec::new();
    let mut last = Vec::new();
    for _ in 0..count {
        let id = text(fronted(&mut reader, &mut last)?)?;
        let length = reader.take()?;
        cases.push((id, reader.bytes(length)?));
    }
    let count = reader.take()?;
    let mut inputs = Vec::new();
    let mut last = Vec::new();
    for _ in 0..count {
        let file = text(fronted(&mut reader, &mut last)?)?;
        let length = reader.take()?;
        let digest = match length {
            0 => {
                let length = reader.take()?;
                text(reader.bytes(length)?.to_vec())?
            }
            _ => format!("v1:{}", reader.bytes(length)?.iter().map(|byte| format!("{byte:02x}")).collect::<String>()),
        };
        inputs.push((file, digest));
    }
    reader.end()?;
    Ok(ReadingsIn { cases, inputs })
}

/// A string as the bytes it shares with the one before it, `last`, and the rest.
fn fronted(reader: &mut Varints<'_>, last: &mut Vec<u8>) -> Result<Vec<u8>, String> {
    let shared = reader.take()? as usize;
    if shared > last.len() {
        return Err("a string shares more than the one before it holds".to_owned());
    }
    let length = reader.take()?;
    last.truncate(shared);
    last.extend_from_slice(reader.bytes(length)?);
    Ok(last.clone())
}

pub(crate) fn put_fronted(out: &mut Vec<u8>, last: &mut Vec<u8>, value: &str) {
    let bytes = value.as_bytes();
    let shared = last.iter().zip(bytes).take_while(|(left, right)| left == right).count();
    put(out, shared as u64);
    put(out, (bytes.len() - shared) as u64);
    out.extend_from_slice(&bytes[shared..]);
    *last = bytes.to_vec();
}

/// A digest as `format/hash.ts` spells it, `v1:` and lowercase hex, as its bytes; any other as a zero and its text.
pub(crate) fn put_digest(out: &mut Vec<u8>, digest: &str) {
    let hex = digest.strip_prefix("v1:").filter(|hex| !hex.is_empty() && hex.len() % 2 == 0 && hex.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f')));
    match hex {
        Some(hex) => {
            put(out, (hex.len() / 2) as u64);
            out.extend((0..hex.len()).step_by(2).map(|at| u8::from_str_radix(&hex[at..at + 2], 16).unwrap_or_default()));
        }
        None => {
            put(out, 0);
            put(out, digest.len() as u64);
            out.extend_from_slice(digest.as_bytes());
        }
    }
}

/// What one shard ran, rather than carried from the record it was laid over:
/// the cases its last-run layer recorded, by the id the fold calls them, and
/// their test files.
#[derive(Clone, Default)]
pub(crate) struct Ran {
    pub cases: HashSet<String>,
    pub files: HashSet<String>,
}

/// The cases a shard's last-run layer recorded, by the id its own index calls them.
pub(crate) fn last_cases(bytes: &[u8], rows: Option<&Vec<String>>) -> Result<Vec<String>, String> {
    read_last(bytes)?.cases.resolved(rows)
}

/// One value per key across the shards: what a shard that ran it holds, over
/// what another carried from its seed; two that ran it, or two that only
/// carried it, must hold the same, or `refusal` names the pair.
struct Settled<V> {
    held: HashMap<String, (String, V, bool)>,
}

impl<V: PartialEq> Settled<V> {
    fn new() -> Self {
        Self { held: HashMap::new() }
    }

    fn offer(&mut self, key: String, name: &str, value: V, ran: bool, refusal: impl Fn(&str, &str, &str) -> String) -> Result<(), String> {
        match self.held.get(&key) {
            Some((_, _, kept)) if *kept && !ran => Ok(()),
            Some((other, held, kept)) if *kept == ran && *held != value => {
                let (first, second) = if order::code_unit(other, name).is_le() { (other.as_str(), name) } else { (name, other.as_str()) };
                Err(refusal(first, second, &key))
            }
            Some((_, _, kept)) if *kept == ran => Ok(()),
            _ => {
                self.held.insert(key, (name.to_owned(), value, ran));
                Ok(())
            }
        }
    }
}

/// The shards' readings sections as one: each case's readings as the shard
/// that ran it kept them, under the id the fold calls it by, and each test
/// file's inputs as the shard that ran it named them. A shard that only
/// carried a case or a file from its seed yields to one that ran it, even
/// where that one kept nothing of it. Two
/// shards that ran one case otherwise are refused, as two journals of one
/// attempt are, and so are two that ran one file over different inputs.
pub(crate) fn fold_readings(
    shards: &[(&str, &[u8], &HashMap<String, String>)],
    cases: &HashSet<String>,
    ran: &HashMap<String, Ran>,
    rebased: &HashMap<(String, String), Vec<u8>>,
) -> Result<Vec<u8>, String> {
    let nothing = Ran::default();
    let mut readings: Settled<&[u8]> = Settled::new();
    let mut inputs: Settled<String> = Settled::new();
    for (name, bytes, renames) in shards {
        let section = read_readings(bytes).map_err(|error| format!("{name}: its readings section is not one this build reads: {error}"))?;
        let own = ran.get(*name).unwrap_or(&nothing);
        for (file, digest) in section.inputs {
            let by = own.files.contains(&file);
            inputs.offer(file, name, digest, by, |first, second, file| {
                format!("{first} and {second} name different inputs of `{file}`, so they are not shards of one run and cannot be folded into one.")
            })?;
        }
        for (id, value) in section.cases {
            let case = renamed(renames, &id).to_owned();
            if !cases.contains(&case) {
                return Err(format!("{name}: its readings section holds readings of `{case}`, a case the combined index does not record"));
            }
            let by = own.cases.contains(&case);
            // A newest laid over the shard's own regions of the case is laid again over the combined index's.
            let value = rebased.get(&((*name).to_owned(), id)).map_or(value, Vec::as_slice);
            readings.offer(case, name, value, by, |first, second, case| {
                format!("{first} and {second} hold different readings of `{case}`, so they are not shards of one run and cannot be folded into one.")
            })?;
        }
    }
    // A case or a file some shard ran is that shard's to name: where it kept
    // nothing, because its run moved the inputs or matched the index, a copy
    // another shard carried from its seed is from before that run and goes.
    let ran_cases: HashSet<&String> = ran.values().flat_map(|own| &own.cases).collect();
    let ran_files: HashSet<&String> = ran.values().flat_map(|own| &own.files).collect();
    let held: HashMap<String, &[u8]> =
        readings.held.into_iter().filter(|(case, (_, _, by))| *by || !ran_cases.contains(case)).map(|(case, (_, value, _))| (case, value)).collect();
    let inputs: HashMap<String, String> =
        inputs.held.into_iter().filter(|(file, (_, _, by))| *by || !ran_files.contains(file)).map(|(file, (_, digest, _))| (file, digest)).collect();
    Ok(write_readings(held.iter().map(|(id, own)| (id.as_str(), *own)).collect(), &inputs))
}

/// A `cases.readings` section: each case's bytes under its id, and the digest
/// of what each test file ran over, both in code-unit order of their names.
pub(crate) fn write_readings<B: AsRef<[u8]>>(mut cases: Vec<(&str, B)>, inputs: &HashMap<String, String>) -> Vec<u8> {
    cases.sort_by(|left, right| order::code_unit(left.0, right.0));
    let mut files: Vec<&String> = inputs.keys().collect();
    files.sort_by(|left, right| order::code_unit(left, right));
    let mut bytes = Vec::new();
    let mut last = Vec::new();
    put(&mut bytes, cases.len() as u64);
    for (id, own) in &cases {
        put_fronted(&mut bytes, &mut last, id);
        put(&mut bytes, own.as_ref().len() as u64);
        bytes.extend_from_slice(own.as_ref());
    }
    let mut last = Vec::new();
    put(&mut bytes, files.len() as u64);
    for file in files {
        put_fronted(&mut bytes, &mut last, file);
        put_digest(&mut bytes, &inputs[file]);
    }
    bytes
}

#[cfg(test)]
#[path = "record_parts_tests.rs"]
mod tests;
