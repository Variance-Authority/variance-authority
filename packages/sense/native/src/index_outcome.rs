//! Whether an index run failed, for the native command and for Node's.

// compass: variance-authority.reach.source-index

use napi_derive::napi;

/// Which of an index run's follow-ups it could not write.
#[napi(object)]
#[derive(Clone, Copy, Default)]
pub struct Unwritten {
    pub code_map: bool,
    pub journeys: bool,
    pub lexicon: bool,
    pub questions: bool,
}

/// Whether a run that left these unwritten exits 2. `variance ask` answers from every one of them, so any is a failure.
#[napi]
pub fn index_run_failed(unwritten: Unwritten) -> bool {
    let Unwritten { code_map, journeys, lexicon, questions } = unwritten;
    code_map || journeys || lexicon || questions
}
