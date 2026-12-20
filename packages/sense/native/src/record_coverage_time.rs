//! The time of a test file a run took only a part of, laid over the time the
//! record held, as the file's cases are laid ([`crate::case_layer`]).
//!
//! The case index holds the time of each case, so a case the run finished brings
//! the difference to the file's time, or its whole time where it is new. The phases
//! before the cases are the run's, which went through them whole; the start and
//! lane stay the held reading's, which place it beside the other files of its run.
//!
//! The cases say nothing of the file's time where either side kept none, and where
//! they add up to more than it, before the run or after: they ran side by side, or
//! one is held under an earlier name too. Asking both ways keeps a case that went
//! slow and came back from leaving its difference behind. Whatever the cases say,
//! the whole costs at least what the part was seen to take.

use rustc_hash::{FxHashMap, FxHashSet};

use crate::case_shard::{string, strings};
use crate::journey_columns::{decode_wanted, recorded_cases_in};
use crate::journey_journal::STOPPED;
use crate::record_coverage::{Coverage, Phases, PHASES};
use crate::record_layout::LAYOUT;

/// One file's cases in milliseconds: all the record held, and how far the cases
/// the run finished move them.
#[derive(Default)]
struct Moved {
    held: i64,
    by: i64,
    ran: bool,
}

/// What the cases of each file a run took a part of moved, by the file's path.
pub(crate) struct CaseTimes(FxHashMap<String, Moved>);

/// A case of one index: its time, and whether it was cut short.
struct Case {
    file: String,
    ms: Option<u32>,
    stopped: bool,
}

impl Case {
    fn finished(&self) -> Option<u32> {
        self.ms.filter(|_| !self.stopped)
    }
}

impl CaseTimes {
    /// The cases of `files` in `held`, the record laid over, against those in
    /// `run`; empty where either keeps no case index this build reads.
    pub(crate) fn between(held: &[u8], run: &[u8], files: &FxHashSet<&str>) -> Result<Self, String> {
        let mut moved: FxHashMap<String, Moved> = FxHashMap::default();
        if files.is_empty() {
            return Ok(CaseTimes(moved));
        }
        let (Some(held), Some(run)) = (timed(held, files)?, timed(run, files)?) else { return Ok(CaseTimes(moved)) };
        for case in held.values() {
            moved.entry(case.file.clone()).or_default().held += i64::from(case.ms.unwrap_or(0));
        }
        for (id, case) in run {
            let file = moved.entry(case.file.clone()).or_default();
            file.ran = true;
            // A case cut short on either side says nothing of what it takes whole.
            let Some(ms) = case.finished() else { continue };
            match held.get(&id).filter(|was| was.file == case.file).map(Case::finished) {
                Some(Some(was)) => file.by += i64::from(ms) - i64::from(was),
                Some(None) => {}
                None => file.by += i64::from(ms),
            }
        }
        Ok(CaseTimes(moved))
    }

    /// The duration and phases of the file at `path`, whose row is `test` in
    /// `held` and `part` in `run`, once the part is laid over it.
    pub(crate) fn laid(&self, path: &str, held: (&Coverage, usize), run: (&Coverage, usize)) -> (u32, Phases) {
        let none = LAYOUT.coverage.no_duration;
        let moved = self.0.get(path).filter(|moved| moved.ran);
        let laid = |word: u32, took: u32| {
            if word == none || took == none {
                return word.min(took);
            }
            let held = i64::from(word);
            let by = moved.filter(|moved| moved.held.max(moved.held + moved.by) <= held).map_or(0, |moved| moved.by);
            u32::try_from(held + by).map_or(word, |word| word.min(none - 1)).max(took)
        };
        let (mut phases, took) = (held.0.phases(held.1), run.0.phases(run.1));
        // The cases are the last phase.
        let cases = PHASES - 1;
        for (phase, took) in phases[..cases].iter_mut().zip(took).filter(|(_, took)| *took != none) {
            *phase = if moved.is_some() || *phase == none { took } else { took.max(*phase) };
        }
        phases[cases] = laid(phases[cases], took[cases]);
        (laid(held.0.duration(held.1), run.0.duration(run.1)), phases)
    }
}

/// The cases of `files`, by id, in the case index `bytes` are or carry; `None` where they hold none this build reads.
fn timed(bytes: &[u8], files: &FxHashSet<&str>) -> Result<Option<FxHashMap<String, Case>>, String> {
    let cases = &LAYOUT.cases;
    let (version, columns) = decode_wanted(recorded_cases_in(bytes), &["strings.blob", "strings.off", "tests.id", "tests.file", "tests.stopped", &cases.duration])?;
    if !columns.has("tests.id") || (version != cases.format && version != cases.loaded_sets) {
        return Ok(None);
    }
    let strings = strings(&columns)?;
    let (ids, paths) = (columns.words("tests.id")?, columns.words("tests.file")?);
    let times = if columns.has(&cases.duration) { columns.words(&cases.duration)? } else { vec![LAYOUT.coverage.no_duration; ids.len()] };
    let stopped = if columns.has("tests.stopped") { columns.bytes("tests.stopped")? } else { vec![0; ids.len()] };
    if paths.len() != ids.len() || stopped.len() != ids.len() || times.len() != ids.len() {
        return Err("test columns disagree".to_owned());
    }
    let mut held = FxHashMap::default();
    for (at, id) in ids.into_iter().enumerate() {
        let path = string(&strings, paths[at])?;
        if files.contains(path) {
            let ms = Some(times[at]).filter(|ms| *ms != LAYOUT.coverage.no_duration);
            held.insert(string(&strings, id)?.to_owned(), Case { file: path.to_owned(), ms, stopped: stopped[at] == STOPPED });
        }
    }
    Ok(Some(held))
}
