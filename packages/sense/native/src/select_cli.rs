//! The standalone selection from an explicit journey file.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::path::Path;

use serde::Serialize;

use super::root_config;
use crate::journey_columns::FileFrame;
use crate::journey_query::JourneyChange;
use crate::journey_select::{self, JourneySelection};
use crate::module_verdict::classified;
use crate::read_any::{language_of, Language};
use crate::reading_lines::{lines, How, RanOver, ReadOver, Said, Unread};

#[path = "select_patch.rs"]
mod patch;
#[path = "select_napi.rs"]
mod in_process;
#[path = "select_record.rs"]
mod record;
#[path = "select_source.rs"]
mod source;

/// The top of the checkout `from` is in, or `from` itself.
fn checkout(from: &Path) -> &Path {
    from.ancestors().find(|at| at.join(".git").exists()).unwrap_or(from)
}

pub(super) fn answer(args: &[&str], from: &Path, waiting: &mut impl FnMut(&str)) -> Option<(String, String)> {
    let (mut execution, mut diff, mut since, mut format, mut suite) = (None, None, None, None, None);
    let (mut no_git, mut leg) = (false, None);
    let mut args = args.iter().copied();
    while let Some(flag) = args.next() {
        if flag == "--no-git" && !no_git {
            no_git = true;
            continue;
        }
        let (flag, value) = match flag.split_once('=') {
            Some(pair) => pair,
            None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
        };
        match flag {
            "--execution" if execution.is_none() => execution = Some(value),
            "--suite" if suite.is_none() && !value.is_empty() => suite = Some(value),
            "--diff" if diff.is_none() && value != "-" => diff = Some(value),
            "--since" if since.is_none() && !value.starts_with('-') => since = Some(value),
            "--format" if format.is_none() && matches!(value, "plain" | "json") => format = Some(value),
            "--at-distance" if leg.is_none() => leg = Some(record::Leg::parse(value)?),
            _ => return None,
        }
    }

    if (execution.is_some() && suite.is_some()) || (diff.is_some() && (execution.is_none() || since.is_some())) {
        return None;
    }
    // Asked from anywhere in a checkout, it answers for the checkout, and reads the files it is handed where it was asked.
    let root = checkout(from);
    let execution = execution.map(|at| from.join(at));
    let patch = diff.map(|at| std::fs::read_to_string(from.join(at))).transpose().ok()?;
    let recorded = record::Request { suite, execution: execution.as_deref(), located: None, patch: patch.as_deref(), since, format, no_git, leg, source: None };
    if let Some(answer) = record::answer(root, recorded, waiting) {
        return Some(answer);
    }

    // A journey file records no imports to count hops by.
    if leg.is_some() || suite.is_some() || root_config(root)?.is_some() || !root.join(".git").exists() {
        return None;
    }
    let execution = execution?;
    if execution.components().any(|component| component == std::path::Component::ParentDir) {
        return None;
    }
    let at = std::path::absolute(execution).ok()?;
    let mut record = FileFrame::open(&at).ok()??;
    if record.version != crate::record_layout::LAYOUT.cases.format
        || !record.columns.iter().any(|column| column.name == "tests.id")
    {
        return None;
    }
    let at = at.to_str()?;
    let patch = match (diff, since) {
        (Some(path), None) => std::fs::read_to_string(path).ok()?,
        (None, Some(since)) => source::diff_since(root, since)?,
        _ => return None,
    };
    let files = patch::changes(&patch)?;
    if files.is_empty() || files.iter().any(|file| file.created || file.deleted || language_of(&file.change.file) != Some(Language::Module)) {
        return None;
    }
    let (changes, readings) = read_patch(root.to_str()?, files)?;
    super::follow_ups::source_readied(&crate::published_index::source_index(root)?, waiting)?;
    let names: Vec<String> = changes.iter().map(|change| change.file.clone()).collect();
    let tree = source::refresh(root, no_git, crate::resolve::Tsconfig::Auto, &names)?;
    let declared = tree.declared_readers(changes.iter().map(|change| change.file.as_str()));
    let selected = journey_select::select_lines(at, record.whole().ok()?, &changes, &tree, &declared).ok()?;
    if !selected.unread.is_empty() {
        return None;
    }
    render(at, format, selected, readings)
}

fn read_patch(root: &str, files: Vec<patch::File<'_>>) -> Option<(Vec<JourneyChange>, Vec<Reading>)> {
    let ids: Vec<_> = files.iter().filter_map(|file| file.preimage).collect();
    let blobs = if ids.is_empty() { Vec::new() } else { crate::commit_text::objects(root, &ids).ok()? };
    let mut blobs = blobs.into_iter();
    let mut changes = Vec::with_capacity(files.len());
    let mut readings = Vec::with_capacity(files.len());
    for mut file in files {
        let preimage = file.preimage.and_then(|_| blobs.next()?.ok());
        let (reading, read) = match preimage {
            None => (Read::Unread { unread: Unread::Source }, None),
            Some(bytes) => {
                let before = String::from_utf8_lossy(&bytes);
                match file.applied(&before) {
                    None => (Read::Unread { unread: Unread::Hunk }, None),
                    Some(after) => match classified(&file.change.file, &before, &after) {
                        None => (Read::Unread { unread: Unread::Parse }, None),
                        // A new binding import can trigger package-declared side effects.
                        Some(change) if change.kind == "bodies" && !change.imported.is_empty() => return None,
                        Some(change) => {
                            let read = matches!(change.kind.as_str(), "none" | "bodies").then(|| change.kind.clone());
                            (Read::Compared { verdict: change.kind, names: change.names, effects: Vec::new(), unseen: None }, read)
                        }
                    },
                }
            }
        };
        file.change.read = read;
        readings.push(Reading { file: file.change.file.clone(), reading });
        changes.push(file.change);
    }
    Some((changes, readings))
}

#[derive(Serialize)]
struct Reading {
    file: String,
    #[serde(flatten)]
    reading: Read,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Read {
    Unread { unread: Unread },
    /// A run held the file's text as it is now, so nothing moved since.
    RanOver(RanOver),
    Compared {
        verdict: String,
        names: Vec<String>,
        /// The files whose declared side effects the change starts to run.
        #[serde(skip_serializing_if = "Vec::is_empty")]
        effects: Vec<String>,
        /// The tests that loaded the file through no importer its moved values were followed to.
        #[serde(skip_serializing_if = "Option::is_none")]
        unseen: Option<Vec<String>>,
    },
}

impl Read {
    fn ran_over() -> Self {
        Self::RanOver(RanOver::READING)
    }
}

impl ReadOver for Reading {
    fn file(&self) -> &str {
        &self.file
    }

    fn over(file: String) -> Self {
        Self { file, reading: Read::ran_over() }
    }
}

impl Reading {
    fn said(&self) -> Said<'_> {
        let (how, unseen) = match &self.reading {
            Read::Unread { unread } => (How::Unread(*unread), None),
            Read::RanOver(_) => (How::Kept, None),
            Read::Compared { verdict, names, effects, unseen } => (How::Compared { verdict, names, effects }, unseen.as_deref()),
        };
        Said { file: &self.file, how, unseen: unseen.unwrap_or_default() }
    }
}

#[derive(Serialize)]
struct Recorded {
    whole: usize,
    entered: usize,
}

#[derive(Serialize)]
struct Journal<'a> {
    at: &'a str,
    recorded: Recorded,
}

#[derive(Serialize)]
struct Answer<'a> {
    ground: &'static str,
    skip: Vec<String>,
    because: String,
    notes: [&'static str; 1],
    journal: Journal<'a>,
    unread: [(); 0],
    stale: [(); 0],
    readings: Vec<Reading>,
}

fn render(
    at: &str,
    format: Option<&str>,
    selected: JourneySelection,
    readings: Vec<Reading>,
) -> Option<(String, String)> {
    let JourneySelection { mut whole, entered, .. } = selected;
    if whole.is_empty() {
        return None;
    }
    let recorded = Recorded { whole: whole.len(), entered: entered.len() };
    let noun = if whole.len() == 1 { "test file" } else { "test files" };
    let entered: HashSet<_> = entered.into_iter().collect();
    whole.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    let skip: Vec<_> = whole.into_iter().filter(|test| !entered.contains(test)).collect();
    let because = format!(
        "skipping {} of {} {noun} recorded whole: none covered a changed line; a test file this record does not hold runs when it imports a changed file",
        skip.len(),
        recorded.whole
    );
    let note = concat!(
        "this repository declares nothing before reach, so a change to its runner config or the setup it loads ",
        "is read like any other file; name them in `before` in variance.config.json to run the whole suite when they change"
    );
    let mut err = format!("{because}.\n{note}.\n");
    for line in lines(readings.iter().map(Reading::said)) {
        err.push_str(&line);
        err.push('\n');
    }
    let out = match format {
        Some("json") => {
            let answer = Answer {
                ground: "read",
                skip,
                because,
                notes: [note],
                journal: Journal { at, recorded },
                unread: [],
                stale: [],
                readings,
            };
            format!("{}\n", serde_json::to_string_pretty(&answer).ok()?)
        }
        _ => skip.into_iter().map(|test| format!("{test}\n")).collect(),
    };
    Some((out, err))
}
