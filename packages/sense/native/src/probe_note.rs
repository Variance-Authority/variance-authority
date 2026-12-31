//! The note beside an answer read from a record cut under other probes.

// compass: variance-authority.reach

use napi::bindgen_prelude::Array;
use napi_derive::napi;
use serde::Serialize;
use variance_sense_instrument::Mode;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProbeGap<'a> {
    pub(crate) record: &'a str,
    pub(crate) recorded_under: &'a str,
}

impl<'a> ProbeGap<'a> {
    pub(crate) fn of(record: &'a str, under: &'a str) -> Option<Self> {
        (!crate::recorded_text::follows_recipe(under))
            .then_some(Self { record, recorded_under: under })
    }

    pub(crate) fn said(self) -> String {
        note(self.record, self.recorded_under, None, None, None)
    }
}

#[napi(object)]
pub struct CurrentProbeRecord {
    pub commit: String,
    pub coverage: String,
}

#[napi(object, object_to_js = false)]
pub struct ProbeCutGap<'env> {
    pub file: String,
    pub same: Option<u32>,
    pub unread: Option<String>,
    pub unrecorded: Option<Array<'env>>,
    pub uncut: Option<Array<'env>>,
}

/// The note beside an answer from a record cut under another build's probes.
/// bound: Reads at most the first five labels from each of the two region lists.
#[napi]
pub fn format_probe_note(
    record: String,
    recorded_under: String,
    current: Option<CurrentProbeRecord>,
    cut: Option<ProbeCutGap<'_>>,
    flag: Option<String>,
) -> napi::Result<String> {
    let cut = cut.as_ref().map(cut_text).transpose()?;
    Ok(note(&record, &recorded_under, current.as_ref(), cut.as_deref(), flag.as_deref()))
}

fn note(record: &str, under: &str, current: Option<&CurrentProbeRecord>, cut: Option<&str>, flag: Option<&str>) -> String {
    let placed = Mode::Presence.instrumentation();
    let mut said = format!(concat!(
        "`{record}` was cut under the probes `{under}`, and this build places `{placed}`: ",
        "what ran and which cases ran it is read from the record as it holds it, at its own commit",
    ), record = record, under = under, placed = placed);
    said.push_str(cut.unwrap_or(concat!(
        "; a region this build cuts that those probes did not is not in it, so whether such a region ran is not answered, ",
        "and `variance covering --file <path>` names any such region in one file",
    )));
    if let Some(CurrentProbeRecord { commit, coverage }) = current {
        said.push_str(&format!(concat!(
            ". The mainline's record published at {commit} is cut under this build's probes and is on this machine at `{coverage}`, ",
            "beneath this checkout's own, which is read first",
        ), commit = commit, coverage = coverage));
        if let Some(flag) = flag {
            said.push_str(&format!("; `{flag}` with that path reads it"));
        }
    }
    said
}

fn cut_text(cut: &ProbeCutGap<'_>) -> napi::Result<String> {
    let file = &cut.file;
    // An equal cut says nothing about whether a hit means the same under both recipes.
    if let Some(same) = cut.same {
        return Ok(format!(concat!(
            "; in {file} this build's presence walk cuts the same {same} regions, at the same lines, that the record holds; ",
            "whether a hit means the same under both probes is not compared",
        ), file = file, same = same));
    }
    if let Some(unread) = &cut.unread {
        return Ok(format!("; whether this build cuts {file} as the record does is not answered: {unread}"));
    }

    let mut parts = Vec::new();
    if let Some(unrecorded) = cut.unrecorded.filter(|labels| labels.len() > 0) {
        let names = listed(unrecorded)?;
        let subject = if unrecorded.len() == 1 { "it" } else { "they" };
        parts.push(format!("this build's presence walk cuts {names} in {file}, which the record has no region for, so whether {subject} ran is not answered"));
    }
    if let Some(uncut) = cut.uncut.filter(|labels| labels.len() > 0) {
        let names = listed(uncut)?;
        let subject = if uncut.len() == 1 { "that region" } else { "those regions" };
        parts.push(format!("the record holds {names}, which this build does not cut, so the lines of {subject} belong in this build to the region around them"));
    }
    Ok(format!("; {}", parts.join("; ")))
}

fn listed(regions: Array<'_>) -> napi::Result<String> {
    const NAMED: u32 = 5;
    let count = regions.len();
    let mut names = Vec::new();
    for index in 0..count.min(NAMED) {
        names.extend(regions.get::<String>(index)?);
    }
    let names = names.join(", ");
    Ok(if count > NAMED { format!("{names} and {} more", count - NAMED) } else { names })
}
