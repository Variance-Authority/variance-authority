//! The attempts part read and laid for the JS side (`attempts-kept.ts`):
//! whether a section reads against its index, the retried cases of one, the
//! attempts of cases a caller names, and a run laid over a record's. A
//! section that does not read against its index answers as not kept, never as
//! an error.

use std::collections::{HashMap, HashSet};

use napi::bindgen_prelude::Buffer;
use napi_derive::napi;

use crate::record_attempts::{self, Base, Held, Lay, Laid, Run, Unreadable};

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

/// One run of a lay: the attempts it kept — as the rows its writer handed
/// over, or as its section over its own index — and the cases it ran: those
/// named in `ran`, and those of its index whose test file is in `files`.
#[napi(object)]
pub struct AttemptsRun {
    pub attempts: Option<Vec<NamedAttempts>>,
    pub section: Option<Buffer>,
    pub index: Option<Buffer>,
    pub ran: Option<Vec<String>>,
    pub files: Option<Vec<String>>,
}

/// What a lay leaves: the section, or none and, when the attempts were past
/// what the record keeps, why.
#[napi(object)]
pub struct LaidAttempts {
    pub section: Option<Buffer>,
    pub past: Option<String>,
}

/// One attempt as the section lays it: a whole duration stays whole, as JSON spells it.
fn laid(attempt: CaseAttempt) -> Laid {
    let duration = attempt.duration.and_then(|duration| {
        if duration.fract() == 0.0 && duration.abs() < 9_007_199_254_740_992.0 { Some(serde_json::Number::from(duration as i64)) } else { serde_json::Number::from_f64(duration) }
    });
    Laid { attempt: u64::from(attempt.attempt), ended: attempt.ended, duration, message: attempt.message, frame: attempt.frame }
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
pub fn attempts_of(section: Buffer, index: Option<Buffer>, cases: Vec<String>) -> Option<Vec<NamedAttempts>> {
    let Some(index) = index else { return None };
    let Ok(ids) = record_attempts::cases_of(&index, false).map(|cases| cases.ids) else { return None };
    let Ok(rows) = record_attempts::read_section(&section, ids.len()) else { return None };
    let asked: HashSet<&str> = cases.iter().map(String::as_str).collect();
    let at: HashMap<&str, usize> = ids.iter().enumerate().filter(|(_, id)| asked.contains(id.as_str())).map(|(row, id)| (id.as_str(), row)).collect();
    Some(
        cases
            .iter()
            .filter_map(|case| {
                let attempts = rows.get(*at.get(case.as_str())?)?.clone()?;
                Some(NamedAttempts { case: case.clone(), attempts: attempts.into_iter().map(attempt).collect() })
            })
            .collect(),
    )
}

/// The attempts section once `runs` are laid as one run over the record's,
/// `prior` over `prior_index`, beside `index` (`record_attempts::lay`). A
/// section that does not read is attempts not kept, never an error.
/// bound: the cases each run ran, and the attempts it handed over
#[napi(catch_unwind)]
pub fn lay_attempts(prior: Option<Buffer>, prior_index: Option<Buffer>, runs: Vec<AttemptsRun>, index: Buffer) -> napi::Result<LaidAttempts> {
    let ids = record_attempts::cases_of(&index, false).map_err(napi::Error::from_reason)?.ids;
    let mut sections = Vec::with_capacity(runs.len());
    let mut held = Vec::with_capacity(runs.len());
    let mut ran = Vec::with_capacity(runs.len());
    for run in runs {
        // The run's own index, read once: its ids, and its files when the run names the cases it ran by file.
        let own = run.index.as_deref().and_then(|index| record_attempts::cases_of(index, run.files.is_some()).ok());
        let mut cases = run.ran.unwrap_or_default();
        if let (Some(files), Some(own)) = (&run.files, &own) {
            let named: HashSet<&str> = files.iter().map(String::as_str).collect();
            cases.extend(own.ids.iter().zip(&own.files).filter(|(_, file)| named.contains(file.as_str())).map(|(id, _)| id.clone()));
        }
        ran.push(cases);
        held.push(run.attempts.map(|named| named.into_iter().map(|case| (case.case, case.attempts.into_iter().map(laid).collect())).collect::<Vec<_>>()));
        sections.push((run.section, own));
    }
    let laid: Vec<Run> = held
        .into_iter()
        .zip(&sections)
        .zip(&ran)
        .map(|((named, (section, own)), ran)| Run {
            name: "a run",
            held: match (named, section) {
                (Some(named), _) => Held::Named(named),
                (None, Some(bytes)) => Held::Section { bytes, ids: own.as_ref().map(|own| own.ids.as_slice()) },
                (None, None) => Held::None,
            },
            ran: ran.iter().map(String::as_str).collect(),
            renames: None,
        })
        .collect();
    let base = Base::Record(prior.as_deref().zip(prior_index.as_deref()));
    Ok(match record_attempts::lay(base, &laid, &ids, Unreadable::NotKept).map_err(napi::Error::from_reason)? {
        Lay::Kept(bytes) => LaidAttempts { section: Some(bytes.into()), past: None },
        Lay::NotKept => LaidAttempts { section: None, past: None },
        Lay::Past(why) => LaidAttempts { section: None, past: Some(why) },
    })
}
