//! The recorded selection, as the Node side asks it.

// compass: variance-authority.reach

use std::path::Path;

use napi::bindgen_prelude::Either;
use napi_derive::napi;

use super::record::{self, DistanceRange, Leg, Request, NODE};

/// What one selection is asked for.
#[napi(object)]
pub struct SelectionAsked {
    pub root: String,
    pub suite: Option<String>,
    /// The record a caller named.
    pub execution: Option<String>,
    pub journey: Option<napi::bindgen_prelude::Uint8Array>,
    /// Where the caller found the suite's record, when it looks for shared ones itself.
    pub located: Option<String>,
    /// The patch to read as the change, in place of the checkout's.
    pub patch: Option<String>,
    pub since: Option<String>,
    /// The hops asked for, as `--at-distance` spells them.
    pub at_distance: Option<String>,
    /// The environment asked for the hops, so the notes name its variable.
    pub environment: Option<bool>,
    /// Another leg runs what this one leaves.
    pub partition: Option<bool>,
    /// What to say of where `located` came from.
    pub source: Option<String>,
    pub no_git: bool,
    pub ci: bool,
    pub ignore_expressions: Option<Vec<Option<String>>>,
}

/// A selection as JSON, or why there is none.
#[napi(object)]
pub struct SelectionAnswered {
    pub answer: Option<String>,
    pub refused: Option<String>,
    pub probe_gap: Option<bool>,
}

/// The tests a change leaves out, or nothing where the record cannot be read natively.
/// bound: in, one suite's record and the change, and out, the tests that record holds
#[napi]
pub fn select_recorded(asked: SelectionAsked) -> Option<SelectionAnswered> {
    let leg = match asked.at_distance.as_deref() {
        Some(raw) => Some(leg(Leg::parse(raw)?, asked.environment, asked.partition)),
        None => None,
    };
    // The record is kept under the checkout's physical name, whichever link it was asked through.
    let from = crate::checkout_layers::physical(Path::new(&asked.root));
    let execution = asked.execution.as_deref().map(|at| from.join(at));
    let request = Request {
        suite: asked.suite.as_deref(),
        patch: asked.patch.as_deref(),
        execution: execution.as_deref(),
        one_record: false,
        journey: asked.journey.as_deref(),
        located: asked.located.as_deref().map(Path::new),
        since: asked.since.as_deref(),
        format: Some(NODE),
        no_git: asked.no_git,
        ci: asked.ci,
        ignore_expressions: asked.ignore_expressions.as_deref(),
        source: asked.source.as_deref(),
        leg,
    };
    let mut probe_gap = false;
    Some(match record::answer(super::checkout(&from), request, &mut |line| eprint!("{line}"), Some(&mut probe_gap))? {
        Ok((answer, _)) => SelectionAnswered { answer: Some(answer), refused: None, probe_gap: probe_gap.then_some(true) },
        Err(why) => SelectionAnswered { answer: None, refused: Some(why), probe_gap: None },
    })
}

/// An answer to `atDistance: '0-'`, cut to other hops, or nothing where it is no such answer.
/// bound: in, the tests one answer holds, and out, the same tests cut by hops
#[napi]
pub fn recut_selection(answer: String, at_distance: Either<String, DistanceRange>, environment: Option<bool>, partition: Option<bool>) -> Option<String> {
    let bounds = match at_distance {
        Either::A(raw) => Leg::parse(&raw)?,
        Either::B(range) => Leg::of(range)?,
    };
    record::recut(&answer, leg(bounds, environment, partition))
}

#[napi(object, object_from_js = false)]
pub struct EnteredRange {
    pub start: u32,
    pub end: u32,
}

#[napi(object, object_from_js = false)]
pub struct EnteredFile {
    pub file: String,
    pub ranges: Vec<EnteredRange>,
}

/// The files and lines the selected cases may be read from.
/// bound: at most one output range per selected region reference in the supplied answer
#[napi]
pub fn entered_selection_lines(answer: String) -> Option<Vec<EnteredFile>> {
    Some(record::entered_lines(&answer)?.into_iter().map(|(file, ranges)| EnteredFile {
        file,
        ranges: ranges.into_iter().map(|(start, end)| EnteredRange { start, end }).collect(),
    }).collect())
}

fn leg(mut leg: Leg, environment: Option<bool>, partition: Option<bool>) -> Leg {
    leg.environment = environment.unwrap_or_default();
    leg.partition = partition.unwrap_or_default();
    leg
}

#[napi(object, object_from_js = false)]
pub struct JourneyConversion {
    pub needed: bool,
    pub refused: Option<String>,
}

/// Check the request before the shell converts an older journey encoding.
#[napi]
pub fn selection_journey_conversion(file: String, patch: Option<String>, since: bool, at_distance: bool) -> JourneyConversion {
    let needed = record::legacy_journey(Path::new(&file));
    let refused = needed.then(|| record::validate_journey(patch.as_deref(), since, at_distance).err()).flatten();
    JourneyConversion { needed, refused }
}
