//! The change each group of tests is charged, when some last ran at another commit than the record's.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::path::Path;

use super::charge::{self, Charged};
use super::lines::in_record;
use super::standing::{charged_from, Stand};
use super::{imports, mainline_fork, patch, regions, rowless, source, source::Worktree, Snapshot};
use crate::cli::root_config;
use crate::import_choice::many;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};
use crate::source_query::RuntimeTree;

/// One stand and what changed since it, in the record's lines.
pub(super) struct Since<'p> {
    pub(super) stand: Stand,
    pub(super) files: Vec<patch::File<'p>>,
    pub(super) ignored: Vec<String>,
    pub(super) lost: Option<Lost>,
}

/// What stands in for the change since a stand no commit answers for: its tests are
/// chosen by the imports of what this checkout changed.
pub(super) struct Lost {
    /// The commit this checkout's change is since and how it is named, or none where the journal's change is read.
    pub(super) base: Option<(String, String)>,
    /// Why the install since `base` cannot be compared.
    pub(super) why: Option<String>,
}

/// What this checkout changed, and since when.
pub(super) struct OwnChange {
    pub(super) names: Vec<String>,
    pub(super) base: String,
    /// The base branch, no mainline, that what changed before `base` is left to.
    pub(super) onto: Option<String>,
    /// Why the base branch could not be told apart.
    pub(super) missed: Option<String>,
}

/// What this checkout changed since it left the base branch of its pull request in a stack, unless `since` is nearer,
/// else since `since`, else since it left the mainline, else since `HEAD`.
pub(super) fn own_change(root: &Path, since: Option<&str>, ci: bool) -> Option<OwnChange> {
    let text = root.to_str()?;
    let read = |base: String, onto, missed| Some(OwnChange { names: source::changed_names(root, &base)?, base, onto, missed });
    let mainline_fork::Forked { mut fork, mut missed } = mainline_fork::fork(text, root_config(root)?.as_ref());
    if let Some(since) = since {
        fork = fork.filter(|fork| fork.onto.is_some() && reaches_past(text, since, &fork.commit));
        // A change that holds no commit holds none of the base branch's.
        missed = missed.filter(|_| shared(text, since, "HEAD") != mainline_fork::said(text, &["rev-parse", "HEAD"]));
    }
    match (fork, since) {
        (Some(fork), _) => read(fork.commit, fork.onto, missed),
        (None, Some(since)) => read(since.to_owned(), None, missed),
        // CI's change is committed, so `HEAD` would read as no change there.
        (None, None) if ci => None,
        (None, None) => read("HEAD".to_owned(), None, missed),
    }
}

/// Whether the change since `since` holds commits `fork` already has.
fn reaches_past(root: &str, since: &str, fork: &str) -> bool {
    shared(root, since, "HEAD").is_some_and(|from| from != fork && shared(root, &from, fork).as_ref() == Some(&from))
}

fn shared(root: &str, one: &str, other: &str) -> Option<String> {
    mainline_fork::said(root, &["merge-base", "--end-of-options", one, other])
}

/// What changed since each stand, those no commit answers for first. A file that did not move between the
/// stand and the record's `commit` keeps the reading `full` gives it. A stand git cannot diff is lost, and
/// `notes` stops saying that its tests are charged from there.
pub(super) fn since<'p>(
    root: &Path,
    stands: Vec<Stand>,
    commit: &str,
    now: &Worktree,
    full: &[patch::File<'p>],
    notes: &mut Vec<String>,
    ci: bool,
) -> Option<Vec<Since<'p>>> {
    let text = root.to_str()?;
    let whole: HashMap<_, _> = full.iter().map(|file| (file.change.file.as_str(), file)).collect();
    let read = |stand: &Stand| {
        let diff = now.diff(&stand.commit, None)?;
        let moved: HashSet<_> = now.names(&stand.commit, Some(commit), false)?.into_iter().collect();
        let changes = patch::changes(&diff)?;
        let files = changes.iter().map(|file| {
            let name = file.change.file.as_str();
            let record = whole.get(name).copied();
            match record {
                Some(record) if !moved.contains(name) => record.again(),
                _ => {
                    let at: Vec<_> = file.hunks.iter().map(|hunk| hunk.at).collect();
                    patch::File::part(name.to_owned(), in_record(record, &at, &file.ranges()))
                }
            }
        });
        Some(files.collect::<Vec<_>>())
    };
    let (mut gone, mut held) = (Vec::new(), Vec::new());
    for stand in stands {
        if stand.unread.is_some() {
            gone.push(stand);
        } else if let Some(files) = read(&stand) {
            held.push(Since { stand, files, ignored: Vec::new(), lost: None });
        } else {
            let charged = charged_from(&stand, &commit[..12]);
            notes.retain(|note| *note != charged);
            gone.push(stand);
        }
    }
    let own = if gone.is_empty() { None } else { own_change(root, None, ci) };
    notes.extend(own.as_ref().and_then(|own| own.missed.clone()));
    let base = own.as_ref().and_then(|own| Some((mainline_fork::said(text, &["merge-base", &own.base, "HEAD"])?, own.base.clone())));
    let lost = gone.into_iter().map(|stand| {
        let files = match &own {
            Some(own) => own.names.iter().map(|name| patch::File::part(name.clone(), Vec::new())).collect(),
            None => full.iter().map(patch::File::again).collect(),
        };
        Since { stand, files, ignored: Vec::new(), lost: Some(Lost { base: base.clone(), why: None }) }
    });
    Some(lost.chain(held).collect())
}

impl<'p> Since<'p> {
    pub(super) fn names(&self) -> HashSet<&str> {
        self.files.iter().map(|file| file.change.file.as_str()).collect()
    }

    /// Pick those of this lost stand's tests the imports reach from the change, or all of them for a job.
    pub(super) fn imported<'r>(&self, state: &mut regions::Selection<'_, 'r>, (coverage, text): (&'r Coverage, &Text<'r>), tree: &RuntimeTree, job: bool) {
        if job {
            return self.stand.tests.iter().for_each(|&test| state.run(test));
        }
        let reach = tree.reach(self.names().into_iter());
        for &test in &self.stand.tests {
            let name = text.at(coverage.test_path[test as usize]);
            if reach.holds(name) {
                state.pick(test, imports::why(&reach, name));
            }
        }
    }

    /// How the tests of this lost stand were chosen, or none where its commit was read.
    fn says(&self, commit: &str, job: bool) -> Option<String> {
        let lost = self.lost.as_ref()?;
        let one = self.stand.tests.len() == 1;
        let how = if job {
            if one { "it runs" } else { "they run" }.to_owned()
        } else {
            let which = if one { "whether it runs" } else { "which of them run" };
            let what = if lost.base.is_some() { "this checkout changed".to_owned() } else { format!("changed since {}", &commit[..12]) };
            let install = lost.why.iter().map(|why| format!("; {why}, so no test was selected for it")).collect::<String>();
            format!("imports chose {which}, by what {what}{install}")
        };
        let (at, tests) = (&self.stand.commit[..12], many(self.stand.tests.len(), "test file"));
        Some(format!("git could not write the diff from {at}, where {tests} last ran, to the tree, so {how}"))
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
        if self.lost.is_some() {
            all.state.without(&self.stand.tests);
            return Some(());
        }
        let own = charge::charged(held, coverage, dictionary, known, proven, &self.files, &self.ignored)?;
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

/// Why each group whose `before` moved runs, while another group does not, how each lost stand's tests were chosen, and
/// what `doubt` says of an install that cannot be compared, a group at a time.
/// `parted` says whether a group is read by the branch's own change, which no `before` moved.
pub(super) fn hits<'s>(
    journal: &Hit,
    since: impl Iterator<Item = (&'s Since<'s>, &'s Hit)>,
    commit: &str,
    job: bool,
    parted: &dyn Fn(Option<usize>) -> bool,
    doubt: impl Fn(Option<usize>) -> Option<String>,
) -> Vec<String> {
    let from = match journal {
        Some((why, _)) => (!parted(None)).then(|| format!("{why}, so every test file read from the journal's commit {} runs", &commit[..12])),
        None => doubt(None),
    };
    let stood = since.enumerate().filter_map(|(stand, (one, hit))| {
        let Some((why, _)) = hit else { return one.says(commit, job).or_else(|| doubt(Some(stand))) };
        if parted(Some(stand)) {
            return None;
        }
        Some(match one.stand.tests.len() {
            1 => format!("{why}, so the test file that last ran there runs"),
            count => format!("{why}, so the {} that last ran there run", many(count, "test file")),
        })
    });
    let mut said = Vec::new();
    for note in from.into_iter().chain(stood) {
        if !said.contains(&note) {
            said.push(note);
        }
    }
    said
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
