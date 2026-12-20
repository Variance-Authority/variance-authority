//! The attempts of the cases a run retried, each folded as a case of its own,
//! so a retry's failed attempt and its passing one can be read apart. A case
//! that settled once has no attempts here, and the run's case index still
//! holds every case as the union of its attempts: selection needs the union.

use std::collections::{HashMap, HashSet};

use super::journey_fold::{fold, CaseShape, Placed};
use crate::case_charge::NOBODY;
use crate::case_readings_lay;
use crate::journey_format::{self, CaseExtras};
use crate::journey_journal::{CaseRun, Test, UNSETTLED};

/// One attempt of a retried case: how it settled, and the frames it wrote.
#[derive(Clone, Debug, PartialEq)]
pub struct Attempt {
    pub settled: u8,
    pub frames: Vec<usize>,
}

/// A case's frames as its attempts, or `None` where it settled once: a frame
/// that settles ends an attempt, and one that does not is late work, which
/// joins the attempt before it (the first, where none came before).
pub(crate) fn attempts_of(frames: &[usize], settles: &[u8]) -> Option<Vec<Attempt>> {
    if settles.iter().filter(|settled| **settled != UNSETTLED).count() < 2 {
        return None;
    }
    let mut attempts: Vec<Attempt> = Vec::new();
    let mut early = Vec::new();
    for (frame, settled) in frames.iter().zip(settles) {
        match attempts.last_mut() {
            _ if *settled != UNSETTLED => {
                let mut frames = std::mem::take(&mut early);
                frames.push(*frame);
                attempts.push(Attempt { settled: *settled, frames });
            }
            Some(last) => last.frames.push(*frame),
            None => early.push(*frame),
        }
    }
    Some(attempts)
}

/// The readings section of every attempt of every case `retried` names, as
/// `case_readings_lay::attempts::section` writes it; `None` where none was
/// retried. Only the journals holding a retried case's frames are replayed.
pub(crate) fn attempt_readings(
    run: &CaseRun,
    retried: &[(u32, Vec<Attempt>)],
    placed: Vec<Placed>,
    shape: &CaseShape<'_>,
    budget: usize,
) -> Result<Option<Vec<u8>>, String> {
    let retried = split_here(run, retried);
    if retried.is_empty() {
        return Ok(None);
    }
    let retried = retried.as_slice();
    let (attempts, cases) = attempt_run(run, retried);
    let lined: Option<Vec<bool>> = shape.lined.map(|lined| retried.iter().flat_map(|(row, tried)| tried.iter().map(|_| lined[*row as usize])).collect());
    let shape = CaseShape { readings: shape.readings, lined: lined.as_deref() };
    let folded = fold(&attempts, placed, budget, Some(&shape), |modules, lines, sets| {
        let extras = CaseExtras { durations: Vec::new(), limits: Vec::new(), times: Vec::new(), lines, visits: Vec::new(), endpoints: Vec::new(), always_timed: false };
        journey_format::encode(&attempts.tests, &extras, modules, sets, None)
    })?;
    case_readings_lay::attempts::section(&folded.bytes, &cases).map(Some)
}

/// The retried cases of `run` whose attempts this fold can read whole. A case a
/// part journal claims reached code past a process boundary that only the run's
/// own fold joins, so its attempts are left joined, as the record held them,
/// rather than read without that code and compared as if it were all.
fn split_here(run: &CaseRun, retried: &[(u32, Vec<Attempt>)]) -> Vec<(u32, Vec<Attempt>)> {
    let crossed: HashSet<u32> = run.part_tests.iter().flatten().copied().collect();
    retried.iter().filter(|(row, _)| !crossed.contains(row)).cloned().collect()
}

/// `run` with each attempt of a retried case as a case, and every other frame
/// charged to nobody; with each retried case's id and its attempts' ids, in order.
fn attempt_run(run: &CaseRun, retried: &[(u32, Vec<Attempt>)]) -> (CaseRun, Vec<(String, Vec<String>)>) {
    let mut owner = vec![NOBODY; run.frame_tests.len()];
    let mut tests = Vec::new();
    let mut cases = Vec::with_capacity(retried.len());
    for (row, tried) in retried {
        let case = &run.tests[*row as usize];
        let mut ids = Vec::with_capacity(tried.len());
        for (at, attempt) in tried.iter().enumerate() {
            let id = format!("{}\u{0}{}", case.id, at + 1);
            for frame in &attempt.frames {
                owner[*frame] = tests.len() as u32;
            }
            tests.push(Test { id: id.clone(), file: case.file.clone(), name: case.name.clone(), project: None, runner: None, settled: attempt.settled, heard: None });
            ids.push(id);
        }
        cases.push((case.id.clone(), ids));
    }
    // A retried case's rows lie together in file order, as the run's do, so a file's ambient work reaches its attempts.
    let mut tests_by_file: HashMap<String, (u32, u32)> = HashMap::new();
    for (row, test) in tests.iter().enumerate() {
        let span = tests_by_file.entry(test.file.clone()).or_insert((row as u32, row as u32));
        span.1 = row as u32 + 1;
    }
    let (mut paths, mut path_frames, mut frame_tests) = (Vec::new(), Vec::new(), Vec::new());
    for (at, path) in run.paths.iter().enumerate() {
        let frames = run.path_frames[at]..run.path_frames.get(at + 1).copied().unwrap_or(run.frame_tests.len());
        if owner[frames.clone()].iter().all(|test| *test == NOBODY) {
            continue;
        }
        paths.push(path.clone());
        path_frames.push(frame_tests.len());
        frame_tests.extend_from_slice(&owner[frames]);
    }
    let attempts = CaseRun {
        root: run.root.clone(),
        paths,
        tests,
        frame_tests,
        path_frames,
        wanted: HashSet::new(),
        tests_by_file,
        parts: Vec::new(),
        journey_tests: HashMap::new(),
        part_tests: Vec::new(),
        part_wanted: HashSet::new(),
        unclaimed: Vec::new(),
        heads: Vec::new(),
        detail: None,
    };
    (attempts, cases)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::journey_journal::{FINISHED, STOPPED};
    use std::path::PathBuf;

    #[test]
    fn a_case_that_settled_once_has_no_attempts_whatever_late_work_followed() {
        assert_eq!(attempts_of(&[3, 7], &[STOPPED, UNSETTLED]), None);
    }

    #[test]
    fn a_retried_case_a_part_journal_claims_keeps_its_attempts_joined() {
        let test = |id: &str| Test { id: id.into(), file: "a.test.ts".into(), name: id.into(), project: None, runner: None, settled: FINISHED, heard: None };
        let run = CaseRun {
            root: PathBuf::new(),
            paths: Vec::new(),
            tests: vec![test("served"), test("local")],
            frame_tests: Vec::new(),
            path_frames: Vec::new(),
            wanted: HashSet::new(),
            tests_by_file: HashMap::new(),
            parts: vec![PathBuf::from("server.journal")],
            journey_tests: HashMap::new(),
            part_tests: vec![vec![0]],
            part_wanted: HashSet::new(),
            unclaimed: Vec::new(),
            heads: Vec::new(),
            detail: None,
        };
        let tried = vec![Attempt { settled: STOPPED, frames: vec![0] }, Attempt { settled: FINISHED, frames: vec![1] }];
        assert_eq!(split_here(&run, &[(0, tried.clone()), (1, tried.clone())]), vec![(1, tried)]);
    }

    #[test]
    fn late_work_joins_the_attempt_before_it() {
        assert_eq!(
            attempts_of(&[1, 2, 5, 9], &[UNSETTLED, STOPPED, UNSETTLED, FINISHED]),
            Some(vec![Attempt { settled: STOPPED, frames: vec![1, 2, 5] }, Attempt { settled: FINISHED, frames: vec![9] }]),
        );
    }
}
