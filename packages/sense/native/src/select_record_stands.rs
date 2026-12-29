//! The change each group of tests is charged, when some last ran at another commit than the record's.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use super::charge::{self, Charged};
use super::lines::in_record;
use super::standing::Stand;
use super::{patch, regions, rowless, source::Worktree, Snapshot};
use crate::import_choice::many;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};

/// One stand and what changed since it, in the record's lines.
pub(super) struct Since<'p> {
    pub(super) stand: Stand,
    pub(super) files: Vec<patch::File<'p>>,
}

/// What changed since each stand, or none where git cannot say. A file that did not move between
/// the stand and the record's `commit` keeps the reading `full` gives it.
pub(super) fn since<'p>(stands: Vec<Stand>, commit: &str, now: &Worktree, full: &[patch::File<'p>]) -> Option<Vec<Since<'p>>> {
    let whole: HashMap<_, _> = full.iter().map(|file| (file.change.file.as_str(), file)).collect();
    let read = |stand: Stand| {
        let diff = now.diff(&stand.commit, None)?;
        let moved: HashSet<_> = now.names(&stand.commit, Some(commit), false)?.into_iter().collect();
        let files = patch::changes(&diff)?.iter().map(|file| {
            let name = file.change.file.as_str();
            let record = whole.get(name).copied();
            match record {
                Some(record) if !moved.contains(name) => record.again(),
                _ => {
                    let at: Vec<_> = file.hunks.iter().map(|hunk| hunk.at).collect();
                    patch::File::part(name.to_owned(), in_record(record, &at, &file.ranges()))
                }
            }
        }).collect();
        Some(Since { stand, files })
    };
    stands.into_iter().map(read).collect()
}

impl<'p> Since<'p> {
    pub(super) fn names(&self) -> HashSet<&str> {
        self.files.iter().map(|file| file.change.file.as_str()).collect()
    }

    /// Answer this stand's tests in `all` from what changed since it.
    pub(super) fn charge<'a, 'r>(
        &'r self,
        all: &mut Charged<'a, 'r>,
        held: &Snapshot,
        (coverage, dictionary): (&'r Coverage, &'a Text<'r>),
        known: &rowless::Held<'r>,
        proven: &dyn Fn(&[usize], &str) -> bool,
    ) -> Option<()> {
        let own = charge::charged(held, coverage, dictionary, known, proven, &self.files)?;
        all.state.without(&self.stand.tests);
        all.state.take_from(own.state, &self.stand.tests);
        for (into, from) in [(&mut all.stale, own.stale), (&mut all.unread, own.unread), (&mut all.declined, own.declined)] {
            into.extend(from);
            into.sort_unstable_by(|left, right| code_unit(left, right));
            into.dedup();
        }
        Some(())
    }
}

/// What a change moves that tests rest on before any import: why, and the files.
pub(super) type Hit = Option<(String, Vec<String>)>;

/// The files every test rests on that moved, or none while some group's change moves none.
pub(super) fn whole(journal: &Hit, stood: &[Hit]) -> Hit {
    let (reason, rests) = journal.as_ref()?;
    let mut rests = rests.clone();
    for one in stood {
        for rest in &one.as_ref()?.1 {
            if !rests.contains(rest) {
                rests.push(rest.clone());
            }
        }
    }
    Some((reason.clone(), rests))
}

/// Why each group whose `before` moved runs, while another group does not.
pub(super) fn hits<'s>(journal: &Hit, since: impl Iterator<Item = (&'s Since<'s>, &'s Hit)>, commit: &str) -> Vec<String> {
    let from = journal.iter().map(|(why, _)| format!("{why}, so every test file read from the journal's commit {} runs", &commit[..12]));
    let stood = since.filter_map(|(one, hit)| {
        let (why, _) = hit.as_ref()?;
        Some(match one.stand.tests.len() {
            1 => format!("{why}, so the test file that last ran there runs"),
            count => format!("{why}, so the {} that last ran there run", many(count, "test file")),
        })
    });
    from.chain(stood).collect()
}

/// Pick every test of each group whose `before` moved.
pub(super) fn pick<'r>(state: &mut regions::Selection<'_, 'r>, tests: u32, journal: &'r Hit, since: impl Iterator<Item = (&'r Since<'r>, &'r Hit)> + Clone) {
    let mut all = |test: u32, rests: &'r [String]| {
        for name in rests {
            state.pick(test, regions::Reason::Precondition { name });
        }
    };
    if let Some((_, rests)) = journal {
        let elsewhere = |test: &u32| since.clone().any(|(one, _)| one.stand.tests.contains(test));
        (0..tests).filter(|test| !elsewhere(test)).for_each(|test| all(test, rests));
    }
    for (one, hit) in since {
        if let Some((_, rests)) = hit {
            one.stand.tests.iter().for_each(|test| all(*test, rests));
        }
    }
}

/// The tests that last ran before `HEAD`, where the record landed at `HEAD` without them.
pub(super) fn unrun<'a>(
    since: &[Since<'_>],
    commit: &str,
    coverage: &Coverage,
    text: &Text<'a>,
    head: impl FnOnce() -> Option<String>,
) -> HashSet<&'a str> {
    let earlier = || since.iter().filter(|one| one.stand.commit != commit).flat_map(|one| &one.stand.tests);
    if earlier().next().is_none() || head().as_deref() != Some(commit) {
        return HashSet::new();
    }
    earlier().map(|&test| text.at(coverage.test_path[test as usize])).collect()
}

/// Pick, for no cause, every test last run where `doubts` says its install cannot be compared.
pub(super) fn doubted(state: &mut regions::Selection<'_, '_>, tests: u32, since: &[Since<'_>], doubts: impl Fn(Option<usize>) -> bool) {
    if doubts(None) {
        let stood: HashSet<_> = since.iter().flat_map(|one| &one.stand.tests).collect();
        (0..tests).filter(|test| !stood.contains(test)).for_each(|test| state.run(test));
    }
    for (_, one) in since.iter().enumerate().filter(|(at, _)| doubts(Some(*at))) {
        one.stand.tests.iter().for_each(|&test| state.run(test));
    }
}
