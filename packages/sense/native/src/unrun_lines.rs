//! Whether a recorded case ran a line, for many lines of many files at once:
//! the reading `covering --line` gives one line, over every declared suite.

// compass: variance-authority.reach

use std::cell::OnceCell;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};

use crate::coverage_rows::CoverageRows;
use crate::covering_answer::seen::{seen, Cases, Loaders, Seen, Texts};
use crate::journey_columns::FileFrame;
use crate::journey_read::Journey;
use crate::journeys_graph::short;
use crate::journeys_read::{diff_since, line_then};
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
    pub unread: Vec<String>,
    tree: OnceCell<Option<RuntimeTree>>,
}

struct Suite {
    journey: Journey,
    commit: String,
    /// Why the checkout does not hold `commit`, when it does not.
    absent: OnceCell<Option<String>>,
    recording: String,
    /// The text of each module the recording holds, `None` where it keeps cases alone.
    texts: OnceCell<Result<Option<Texts>, String>>,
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
                    Ok(journey) => suites.push(Suite { journey, commit, absent: OnceCell::new(), recording: record.recording, texts: OnceCell::new(), rows: OnceCell::new() }),
                    Err(why) => unread.push(of_suite(why)),
                },
                (why, _) => unread.extend(why.map(of_suite)),
            }
        }
        Ok(Self { root: root.into(), suites, unread, tree: OnceCell::new() })
    }

    /// Whether no recording reads.
    pub(crate) fn is_empty(&self) -> bool { self.suites.is_empty() }

    /// What the recordings hold of each line of `lines`, keyed as it is and
    /// numbered in the text whose digest the source index holds, `digest`.
    pub(crate) fn held<'l, 'd>(&self, lines: &BTreeMap<&'l str, Vec<u32>>, digest: impl Fn(&str) -> Option<&'d str>) -> Result<HashMap<(&'l str, u32), Held>, String> {
        let mut held: HashMap<_, _> = lines.iter().flat_map(|(&file, lines)| lines.iter().map(move |&line| ((file, line), Held::Unrecorded))).collect();
        let root = self.root.to_string_lossy();
        let mut texts: HashMap<&str, Result<String, String>> = HashMap::new();
        for suite in &self.suites {
            let mut cases = None;
            for (&file, asked) in lines {
                if suite.journey.module_of(file)?.is_none() { continue }
                let text = texts.entry(file).or_insert_with(|| {
                    crate::parse_origin::checked_source(&root, file, digest(file)).map_err(|_| format!("{file} is not the text the source index read; run `variance index`"))
                });
                let placed = match text { Ok(text) => suite.placed(&root, file, text, asked), Err(why) => Err(why.clone()) };
                if cases.is_none() { cases = Some(Cases::of(&suite.journey)?); }
                let found = match (placed, &cases) {
                    (Ok(then), Some(cases)) => self.found(suite, cases, file, &then),
                    (Err(why), _) => Err(why),
                    (Ok(_), None) => continue,
                };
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
            let tree = self.tree.get_or_init(|| crate::cli::runtime_tree(&self.root));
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
    fn frame(&self) -> Result<FileFrame, String> {
        FileFrame::open(Path::new(&self.recording)).map_err(|why| why.to_string())?.ok_or_else(|| "the recording is not one this reading knows".to_owned())
    }

    fn texts(&self) -> Result<Option<&Texts>, String> {
        self.texts.get_or_init(|| Texts::read(&mut self.frame()?)).as_ref().map(Option::as_ref).map_err(Clone::clone)
    }

    fn loaders(&self, file: &str) -> Result<Loaders, String> {
        if self.texts()?.is_none() { return Ok(Loaders::default()) }
        Loaders::of(self.rows.get_or_init(|| CoverageRows::of_frame(&mut self.frame()?)).as_ref().map_err(Clone::clone)?, file)
    }

    /// The text of `file` at the commit that was recorded. None when the commit does not hold it.
    fn committed(&self, root: &str, file: &str) -> Result<Option<String>, String> {
        if let Some(why) = self.absent.get_or_init(|| crate::commit_text::absent(root, &self.commit)) { return Err(why.clone()) }
        crate::commit_text::text_at(root.to_owned(), self.commit.clone(), file.to_owned()).map_err(|why| why.reason.to_string())
    }

    /// Each of `lines` of `file`, whose text is now `text`, beside its number in the text that was recorded.
    /// A line written since has none.
    // FIXME: `frameOf` and `placeInTexts` in `test-selection` are this step for `covering --line`;
    // they should ask the addon for it, as this answers without Node.
    fn placed(&self, root: &str, file: &str, text: &str, lines: &[u32]) -> Result<BTreeMap<u32, u32>, String> {
        let commit = short(&self.commit);
        let texts = self.texts()?;
        if texts.is_some_and(|texts| !texts.follows()) { return Err(format!("the recording at commit {commit} was instrumented in a way this reading does not know")) }
        let holds = |text: &str| texts.and_then(|texts| texts.holds(file, &crate::digest::of_string(text)));
        let diff = match holds(text) {
            Some(true) => return Ok(lines.iter().map(|&line| (line, line)).collect()),
            // The recording names no text for the file, so the commit it ran at stands for it.
            None => diff_since(root, &self.commit, file)?,
            Some(false) => match self.committed(root, file) {
                Ok(Some(text)) if holds(&text) == Some(true) => diff_since(root, &self.commit, file)?,
                // No commit holds a text that was recorded over an uncommitted edit; a landing kept it by its digest.
                other => match texts.and_then(|texts| texts.only(file)).and_then(|digest| crate::kept_texts::kept(Path::new(root), digest)) {
                    Some(kept) => crate::git::diff_files(root, &kept.to_string_lossy(), file)?,
                    None => return Err(other.err().unwrap_or_else(|| format!("the text of {file} that was recorded is not on disk, in commit {commit} or among the texts kept beside the recording"))),
                },
            },
        };
        Ok(lines.iter().filter_map(|&line| Some((line, if diff.is_empty() { line } else { line_then(&diff, line)? }))).collect())
    }
}
