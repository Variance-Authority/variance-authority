//! Whether a recorded case ran a line, for many lines of many files at once:
//! the reading `covering --line` gives one line, over every declared suite.

// compass: variance-authority.reach

use std::cell::{OnceCell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};

use crate::coverage_rows::CoverageRows;
use crate::covering_answer::seen::{seen, Cases, Loaders, Seen, Texts};
use crate::journey_columns::FileFrame;
use crate::journey_read::Journey;
use crate::journeys_graph::short;
use crate::journeys_read::{diff_since, line_then};
use crate::line_map::LineMap;
use crate::recorded_text::{Recorded, RecordedTexts};
use crate::source_query::RuntimeTree;

/// What the recordings hold of one line, weakest claim first: a later one wins across suites.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Held {
    /// No recording holds the line's file.
    Unrecorded,
    /// The line was written since its file was recorded.
    Since,
    /// The file was recorded, and no region the recorder counts is on the line.
    Uncounted,
    /// No case ran the line.
    Unrun,
    /// No case ran the line, and one that could have reached it stopped first.
    Hole,
    /// Why it is not known whether a case ran the line.
    Unknown(String),
    /// A case ran the line, a load did, or which case did was not kept.
    Ran,
}

/// Every declared suite's recording that reads, and why each other one does not.
pub(crate) struct Recordings {
    root: PathBuf,
    suites: Vec<Suite>,
    unread: RefCell<Vec<String>>,
    tree: OnceCell<Option<RuntimeTree>>,
}

struct Suite {
    name: Option<String>,
    journey: Journey,
    commit: String,
    recording: String,
    /// The text of each module the recording holds, `None` where it keeps cases alone.
    texts: OnceCell<Result<Option<RecordedTexts>, String>>,
    rows: OnceCell<Result<CoverageRows, String>>,
}

impl Recordings {
    pub(crate) fn open(root: &str) -> Result<Self, String> {
        let (recorded, mut unread) = crate::recordings::found(Path::new(root))?;
        let mut suites = Vec::new();
        for record in recorded {
            let of_suite = |why: String| crate::recordings::of_suite(record.suite.as_deref(), &why);
            match (record.unread, record.commit) {
                (None, Some(commit)) => match Journey::open(&record.recording) {
                    Ok(journey) => suites.push(Suite { name: record.suite, journey, commit, recording: record.recording, texts: OnceCell::new(), rows: OnceCell::new() }),
                    Err(why) => unread.push(of_suite(why)),
                },
                (why, _) => unread.extend(why.map(of_suite)),
            }
        }
        Ok(Self { root: root.into(), suites, unread: RefCell::new(unread), tree: OnceCell::new() })
    }

    /// Why each recording that does not read does not.
    pub(crate) fn unread(&self) -> String { self.unread.borrow().join("; ") }

    /// Whether no recording reads.
    pub(crate) fn is_empty(&self) -> bool { self.suites.is_empty() }

    /// What the recordings hold of each line of `lines`, keyed as it is and
    /// numbered in the text whose digest the source index holds, `digest`.
    pub(crate) fn held<'l, 'd>(&self, lines: &BTreeMap<&'l str, Vec<u32>>, digest: impl Fn(&str) -> Option<&'d str>) -> Result<HashMap<(&'l str, u32), Held>, String> {
        let mut held: HashMap<_, _> = lines.iter().flat_map(|(&file, lines)| lines.iter().map(move |&line| ((file, line), Held::Unrecorded))).collect();
        let root = self.root.to_string_lossy();
        let mut texts: HashMap<&str, Result<String, String>> = HashMap::new();
        for suite in &self.suites {
            // One suite whose columns do not decode is one recording not read, and the others still answer.
            let (cases, holds) = match suite.holding(lines.keys().copied()) {
                Ok(Some(holding)) => holding,
                Ok(None) => continue,
                Err(why) => {
                    let why = crate::recordings::of_suite(suite.name.as_deref(), &why);
                    let mut unread = self.unread.borrow_mut();
                    if !unread.contains(&why) { unread.push(why); }
                    continue;
                }
            };
            for (&file, asked) in lines.iter().filter(|(file, _)| holds.contains(*file)) {
                let text = texts.entry(file).or_insert_with(|| {
                    crate::parse_origin::checked_source(&root, file, digest(file)).map_err(|_| format!("{file} is not the text the source index read; run `variance index`"))
                });
                let placed = match text { Ok(text) => suite.placed(&root, file, text, asked), Err(why) => Err(why.clone()) };
                let found = placed.and_then(|then| self.found(suite, &cases, file, &then));
                for &line in asked {
                    let found = match &found {
                        Ok(found) => found.get(&line).cloned().unwrap_or(Held::Since),
                        Err(why) => Held::Unknown(why.clone()),
                    };
                    if let Some(known) = held.get_mut(&(file, line)) { if found > *known { *known = found; } }
                }
            }
        }
        Ok(held)
    }

    /// What `suite` holds of each line of `then`, a line now beside the line it was recorded as.
    fn found(&self, suite: &Suite, cases: &Cases<'_>, file: &str, then: &BTreeMap<u32, u32>) -> Result<BTreeMap<u32, Held>, String> {
        let lines: BTreeSet<_> = then.values().copied().collect();
        let tree = || {
            let tree = self.tree.get_or_init(|| crate::published_index::runtime_tree(&self.root));
            tree.as_ref().ok_or_else(|| "the import tree of this checkout does not read".to_owned())
        };
        let seen = seen(&suite.journey, cases, file, &lines, tree, || suite.loaders(file))?;
        let held = |line: &u32| match seen.get(line) {
            None => Held::Unrecorded,
            Some(Seen::Uncounted) => Held::Uncounted,
            Some(Seen::Unrun) => Held::Unrun,
            Some(Seen::Hole) => Held::Hole,
            Some(Seen::Ran) => Held::Ran,
        };
        Ok(then.iter().map(|(&line, then)| (line, held(then))).collect())
    }
}

impl Suite {
    /// The cases, and which of `files` the recording holds: `None` where it holds none of them.
    fn holding<'f>(&self, files: impl Iterator<Item = &'f str>) -> Result<Option<(Cases<'_>, BTreeSet<&'f str>)>, String> {
        let mut holds = BTreeSet::new();
        for file in files {
            if self.journey.module_of(file)?.is_some() { holds.insert(file); }
        }
        if holds.is_empty() { return Ok(None) }
        Ok(Some((Cases::of(&self.journey)?, holds)))
    }

    fn frame(&self) -> Result<FileFrame, String> {
        FileFrame::open(Path::new(&self.recording)).map_err(|why| why.to_string())?.ok_or_else(|| "the recording is not one this reading knows".to_owned())
    }

    fn texts(&self) -> Result<Option<&RecordedTexts>, String> {
        let read = || Ok(Texts::read(&mut self.frame()?)?.map(|texts| RecordedTexts::new(texts, Some(self.commit.clone()))));
        self.texts.get_or_init(read).as_ref().map(Option::as_ref).map_err(Clone::clone)
    }

    fn loaders(&self, file: &str) -> Result<Loaders, String> {
        if self.texts()?.is_none() { return Ok(Loaders::default()) }
        Loaders::of(self.rows.get_or_init(|| CoverageRows::of_frame(&mut self.frame()?)).as_ref().map_err(Clone::clone)?, file)
    }

    /// Each of `lines` of `file`, whose text is now `text`, beside its number in the text that was recorded.
    /// A line written since has none.
    fn placed(&self, root: &str, file: &str, text: &str, lines: &[u32]) -> Result<BTreeMap<u32, u32>, String> {
        let commit = short(&self.commit);
        let texts = self.texts()?;
        if texts.is_some_and(|texts| !texts.follows()) { return Err(format!("the recording at commit {commit} was instrumented in a way this reading does not know")) }
        let recorded = texts.map(|texts| texts.of(root, file, text)).transpose()?.flatten();
        let diff = match recorded {
            // The recording names no text for the file, so the commit it ran at stands for it.
            None => diff_since(root, &self.commit, file)?,
            Some(Recorded::Held) => String::new(),
            Some(Recorded::Found(recorded)) => crate::text_diff::diff_pairs(&[(&recorded, text)])?.concat(),
            Some(Recorded::Lost) => return Err(format!("the text of {file} that was recorded is not on disk, in commit {commit} or among the texts kept beside the recording")),
        };
        let edit = LineMap::from(diff.as_str());
        Ok(lines.iter().filter_map(|&line| Some((line, line_then(&edit, line)?))).collect())
    }
}
