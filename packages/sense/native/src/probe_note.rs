//! The note beside an answer read from a record cut under other probes.

// compass: variance-authority.reach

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

/// The note beside an answer from a record cut under another build's probes.
#[napi]
pub fn format_probe_note(
    record: String,
    recorded_under: String,
    current: Option<CurrentProbeRecord>,
    cut: Option<String>,
    flag: Option<String>,
) -> String {
    note(&record, &recorded_under, current.as_ref(), cut.as_deref(), flag.as_deref())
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
