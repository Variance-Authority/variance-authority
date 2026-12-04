//! The attempts part read and laid for the JS side (`attempts-record.ts`):
//! whether a section reads against its index, the retried cases of one, the
//! attempts of cases a caller names, and a run laid over a record's. A
//! section that does not read against its index answers as not kept, never as
//! an error.

use std::collections::HashSet;

use napi::bindgen_prelude::Buffer;
use napi_derive::napi;

use crate::journey_columns::{self, Decoded};
use crate::record_attempts::{self, Laid, Run};

/// How one attempt of one case ended.
#[napi(object)]
pub struct CaseAttempt {
    pub attempt: u32,
    pub ended: String,
    pub duration: Option<f64>,
    pub message: Option<String>,
    pub frame: Option<String>,
}

/// The attempts of the case at `row` of the index.
#[napi(object)]
pub struct RowAttempts {
    pub row: u32,
    pub attempts: Vec<CaseAttempt>,
}

/// The attempts of the case `case`, in attempt order.
#[napi(object)]
pub struct NamedAttempts {
    pub case: String,
    pub attempts: Vec<CaseAttempt>,
}

/// One run of a lay: its section over its own index, and the cases it ran —
/// those named in `ran`, and those of its index whose test file is in `files`.
#[napi(object)]
pub struct AttemptsRun {
    pub section: Option<Buffer>,
    pub index: Buffer,
    pub ran: Option<Vec<String>>,
    pub files: Option<Vec<String>>,
}

fn attempt(laid: Laid) -> CaseAttempt {
    CaseAttempt {
        attempt: u32::try_from(laid.attempt).unwrap_or(u32::MAX),
        ended: laid.ended,
        duration: laid.duration.and_then(|duration| duration.as_f64()),
        message: laid.message,
        frame: laid.frame,
    }
}

/// Whether `section` reads against `index`: absent index, another layout or another length reads as not kept.
#[napi(catch_unwind)]
pub fn attempts_kept(section: Buffer, index: Option<Buffer>) -> bool {
    record_attempts::kept(&section, index.as_deref()).is_some()
}

/// Every case of `index` with an attempt past its first, by row, in row order;
/// `None` when the section does not read against the index.
/// bound: the cases a run retried
#[napi(catch_unwind)]
pub fn retried_attempts(section: Buffer, index: Option<Buffer>) -> Option<Vec<RowAttempts>> {
    let rows = record_attempts::kept(&section, index.as_deref())?;
    Some(
        rows.into_iter()
            .enumerate()
            .filter_map(|(row, attempts)| {
                let attempts = attempts?;
                attempts.iter().any(|one| one.attempt > 1).then(|| RowAttempts { row: row as u32, attempts: attempts.into_iter().map(attempt).collect() })
            })
            .collect(),
    )
}

/// The attempts of each of `cases` the section holds rows of, in the order
/// asked; `None` when the section does not read against `index`.
/// bound: the cases the caller names
#[napi(catch_unwind)]
pub fn attempts_of(section: Buffer, index: Option<Buffer>, cases: Vec<String>) -> napi::Result<Option<Vec<NamedAttempts>>> {
    let Some(index) = index else { return Ok(None) };
    let Some(rows) = record_attempts::kept(&section, Some(&index)) else { return Ok(None) };
    let ids = record_attempts::case_ids(&index).map_err(napi::Error::from_reason)?;
    let mut at: std::collections::HashMap<&str, usize> = std::collections::HashMap::with_capacity(cases.len());
    let asked: HashSet<&str> = cases.iter().map(String::as_str).collect();
    for (row, id) in ids.iter().enumerate() {
        if asked.contains(id.as_str()) {
            at.insert(id.as_str(), row);
        }
    }
    Ok(Some(
        cases
            .iter()
            .filter_map(|case| {
                let attempts = rows.get(*at.get(case.as_str())?)?.clone()?;
                Some(NamedAttempts { case: case.clone(), attempts: attempts.into_iter().map(attempt).collect() })
            })
            .collect(),
    ))
}

/// The cases of `index` whose test file is among `files`.
fn cases_of_files(index: &[u8], files: &[String]) -> Result<Vec<String>, String> {
    let (_, decoded): (u8, Decoded) = journey_columns::decode_wanted(index, &["strings.blob", "strings.off", "tests.file"])?;
    let (blob, offsets) = (decoded.held("strings.blob")?, decoded.words("strings.off")?);
    let named: HashSet<&[u8]> = files.iter().map(String::as_bytes).collect();
    let ids = record_attempts::case_ids(index)?;
    let mut out = Vec::new();
    for (row, file) in decoded.words("tests.file")?.into_iter().enumerate() {
        let at = file as usize;
        let (Some(&from), Some(&to)) = (offsets.get(at), offsets.get(at + 1)) else { return Err("string bounds are invalid".to_owned()) };
        let text = blob.get(from as usize..to as usize).ok_or_else(|| "string bounds are invalid".to_owned())?;
        if named.contains(text) {
            out.push(ids.get(row).cloned().ok_or_else(|| "test columns disagree".to_owned())?);
        }
    }
    Ok(out)
}

/// The attempts section once `runs` are laid over the record's, `prior` over
/// `prior_index`, as one run, beside `index`; `None` when attempts were not
/// kept (`record_attempts::lay_attempts`).
/// bound: the cases and test files each run ran
#[napi(catch_unwind)]
pub fn lay_attempts(prior: Option<Buffer>, prior_index: Option<Buffer>, runs: Vec<AttemptsRun>, index: Buffer) -> napi::Result<Option<Buffer>> {
    let ran = runs
        .iter()
        .map(|run| {
            let mut ran = run.ran.clone().unwrap_or_default();
            if let Some(files) = &run.files {
                ran.extend(cases_of_files(&run.index, files)?);
            }
            Ok(ran)
        })
        .collect::<Result<Vec<_>, String>>()
        .map_err(napi::Error::from_reason)?;
    let laid: Vec<Run> = runs.iter().zip(&ran).map(|(run, ran)| Run { section: run.section.as_deref(), index: &run.index, ran }).collect();
    let prior = prior.as_deref().zip(prior_index.as_deref());
    record_attempts::lay_attempts(prior, &laid, &index).map(|laid| laid.map(Buffer::from)).map_err(napi::Error::from_reason)
}
