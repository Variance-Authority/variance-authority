//! The files each case was seen passing through on the way from one file into
//! another. A file with code of its own is passed through when one of its
//! functions was called from a second file and went on to call into a third. A
//! barrel runs nothing, and only the resolver that followed the import through
//! it saw it.
//!
//! Counted while a case's own steps are at hand, because how a call is known is
//! that case's: another case seen making the same call says nothing of this
//! one. Only a call the case was observed making counts. An inferred caller, a
//! reference, or a function handed over says how a function was reached, not
//! that one file called another.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet};

/// The files passed through, and by how many cases.
#[derive(Default)]
pub(crate) struct Passed {
    /// `middle, caller, reached`: files, none of them a test.
    pub through: BTreeSet<[u32; 3]>,
    /// middle → the cases that passed through it, and the last of them.
    cases: BTreeMap<u32, (u32, u32)>,
}

impl Passed {
    fn add(&mut self, case: u32, middle: u32, caller: u32, reached: u32) {
        self.through.insert([middle, caller, reached]);
        let count = self.cases.entry(middle).or_insert((0, case));
        if count.0 == 0 || count.1 != case {
            *count = (count.0 + 1, case);
        }
    }

    pub(crate) fn cases(&self) -> impl Iterator<Item = (u32, u32)> + '_ {
        self.cases.iter().map(|(&middle, &(cases, _))| (middle, cases))
    }
}

/// A recorded function the case stands in.
#[derive(Clone, Copy)]
struct Stood {
    file: u32,
    /// The file whose call led into `file`, when the case was seen making every
    /// call since; none when a test did.
    caller: Option<u32>,
}

pub(crate) struct Crossed {
    /// Per graph file: whether it is a test.
    tests: Vec<bool>,
    /// The way down to the step being read, a function no record holds as none.
    stack: Vec<Option<Stood>>,
    pub own: Passed,
    pub barrels: Passed,
}

impl Crossed {
    pub(crate) fn new(tests: Vec<bool>) -> Self {
        Crossed { tests, stack: Vec::new(), own: Passed::default(), barrels: Passed::default() }
    }

    /// One step of a case, in the order it was walked: at `depth`, into a
    /// function of `file`, or into one no record holds. `called` when the case
    /// was observed making the call, with the files that handed the name on.
    pub(crate) fn step(&mut self, case: u32, depth: u32, file: Option<u32>, called: Option<&[u32]>) {
        self.stack.truncate(depth as usize);
        let from = self.stack.last().copied().flatten();
        let Some(file) = file else { return self.stack.push(None) };
        let caller = match (called, from) {
            (Some(handed), Some(from)) if from.file != file => {
                self.cross(case, from, file, handed);
                (!self.tests[from.file as usize]).then_some(from.file)
            }
            (Some(_), Some(from)) => from.caller,
            _ => None,
        };
        self.stack.push(Some(Stood { file, caller }));
    }

    fn cross(&mut self, case: u32, from: Stood, reached: u32, handed: &[u32]) {
        if self.tests[from.file as usize] || self.tests[reached as usize] {
            return;
        }
        if let Some(caller) = from.caller.filter(|&caller| caller != reached) {
            self.own.add(case, from.file, caller, reached);
        }
        for &barrel in handed {
            if barrel != from.file && barrel != reached && !self.tests[barrel as usize] {
                self.barrels.add(case, barrel, from.file, reached);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SEEN: Option<&[u32]> = Some(&[]);

    /// Each case's steps, walked over five files of which 4 is a test.
    fn crossed(cases: &[&[(u32, Option<u32>, Option<&[u32]>)]]) -> Crossed {
        let mut crossed = Crossed::new(vec![false, false, false, false, true]);
        for (case, steps) in cases.iter().enumerate() {
            for &(depth, file, called) in *steps {
                crossed.step(case as u32, depth, file, called);
            }
        }
        crossed
    }

    fn rows(passed: &Passed) -> (Vec<[u32; 3]>, Vec<(u32, u32)>) {
        (passed.through.iter().copied().collect(), passed.cases().collect())
    }

    #[test]
    fn a_file_is_passed_through_by_the_file_that_called_in_and_the_one_it_called() {
        // 0 calls into 1, which calls beside itself, which calls 2.
        let steps: &[_] = &[(0, Some(0), None), (1, Some(1), SEEN), (2, Some(1), SEEN), (3, Some(2), SEEN)];
        assert_eq!(rows(&crossed(&[steps, steps]).own), (vec![[1, 0, 2]], vec![(1, 2)]));
    }

    #[test]
    fn two_cases_that_each_walked_half_the_way_passed_through_nothing() {
        let crossed = crossed(&[&[(0, Some(0), None), (1, Some(1), SEEN)], &[(0, Some(1), None), (1, Some(2), SEEN)]]);
        assert_eq!(rows(&crossed.own), (vec![], vec![]));
    }

    #[test]
    fn a_call_the_case_was_not_seen_making_breaks_the_way() {
        let inferred_in: &[_] = &[(0, Some(0), None), (1, Some(1), None), (2, Some(2), SEEN)];
        let inferred_beside: &[_] = &[(0, Some(0), None), (1, Some(1), SEEN), (2, Some(1), None), (3, Some(2), SEEN)];
        let inferred_out: &[_] = &[(0, Some(0), None), (1, Some(1), SEEN), (2, Some(2), None)];
        let through_unrecorded: &[_] = &[(0, Some(0), None), (1, None, None), (2, Some(1), SEEN), (3, Some(2), SEEN)];
        assert_eq!(rows(&crossed(&[inferred_in, inferred_beside, inferred_out, through_unrecorded]).own), (vec![], vec![]));
    }

    #[test]
    fn a_file_called_back_and_a_test_are_not_callers() {
        let back: &[_] = &[(0, Some(0), None), (1, Some(1), SEEN), (2, Some(0), SEEN)];
        let test: &[_] = &[(0, Some(4), None), (1, Some(1), SEEN), (2, Some(2), SEEN)];
        assert_eq!(rows(&crossed(&[back, test]).own), (vec![], vec![]));
    }

    #[test]
    fn a_case_that_crosses_twice_is_counted_once() {
        let steps: &[_] = &[(0, Some(0), None), (1, Some(1), SEEN), (2, Some(2), SEEN), (2, Some(2), SEEN), (2, Some(3), SEEN)];
        assert_eq!(rows(&crossed(&[steps]).own), (vec![[1, 0, 2], [1, 0, 3]], vec![(1, 1)]));
    }

    #[test]
    fn a_barrel_is_passed_through_by_the_caller_and_the_file_the_name_is_from() {
        // The name is handed on by 1, by the caller itself and by a test.
        let handed: Option<&[u32]> = Some(&[1, 0, 4]);
        assert_eq!(rows(&crossed(&[&[(0, Some(0), None), (1, Some(2), handed)]]).barrels), (vec![[1, 0, 2]], vec![(1, 1)]));
    }
}
