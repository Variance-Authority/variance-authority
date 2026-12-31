//! The lines a run prints for what the reader made of each changed file.
//!
//! `variance run --since`, and `variance select` whether Rust or Node answers
//! it, print these, so the words are here once: a second copy of a printed
//! finding drifts from the first the day one of them learns a new verdict.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use serde::{Deserialize, Serialize};

/// What is charged for a file whose lines are taken as they fall.
const LINES: &str = " — its changed lines are charged";

/// Why a changed file was not read, as `FileReading` in TypeScript names it.
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Unread {
    Source,
    Hunk,
    Parse,
    Addon,
    Language,
    Exports,
    Nothing,
    Stale,
    Declined,
    Ignored,
    Answered,
}

impl Unread {
    /// The reason `name` spells, as the `readings` of an answer spell it.
    fn named(name: &str) -> Option<Self> {
        serde_json::from_value(name.into()).ok()
    }

    /// The reason, and what is charged for it.
    fn said(self) -> (&'static str, &'static str) {
        const NO_TEST: &str = " — it keeps no test in the run";
        match self {
            Self::Source => ("no recorded text to read it against", LINES),
            Self::Hunk => ("the diff does not apply to the recorded text", LINES),
            Self::Parse => ("one side does not parse", LINES),
            Self::Addon => ("no native scanner on this machine", LINES),
            Self::Language => ("not a JavaScript or TypeScript module", LINES),
            // A file with no row has no lines to charge: the walk charges what imports it.
            Self::Exports => ("it names no export to follow", " — every test that loaded its nearest measured importers is charged"),
            Self::Nothing => ("the record and the file graph hold nothing about it", NO_TEST),
            Self::Stale => ("recorded from a text nobody kept", " — every region of it is charged"),
            Self::Declined => ("the suite declines relations and its record did not measure it", NO_TEST),
            Self::Ignored => ("the suite's `ignore` matches it", " — only a test that declares it runs for it"),
            // The reason says it all: the record answers for the file without its text.
            Self::Answered => ("its rows, its preconditions, its importers or the install comparison answer for it", ""),
        }
    }
}

/// How one file was read.
pub(crate) enum How<'a> {
    Unread(Unread),
    /// The record was taken over the text the change arrives at.
    Kept,
    Compared {
        verdict: &'a str,
        names: &'a [String],
        effects: &'a [String],
        unfollowed: &'a [String],
        /// Whether a `values` or a `load` charges the changed lines alone, as a journey does.
        by_lines: bool,
    },
}

impl How<'_> {
    /// The verdict, and what it charges.
    fn said(&self) -> (String, &'static str) {
        match self {
            Self::Unread(unread) => {
                let (reason, gloss) = unread.said();
                (format!("unread ({reason})"), gloss)
            }
            // No parser compared two texts here, so the parser's gloss would be a claim nothing made; the
            // reason is on every line, as `unread`'s is. It names the record, not its tests: a run of one
            // file lays a record over its own text that still names every test carried from an earlier one.
            // The landing that laid it demoted each carried test that ran an edited region (`layRecord`),
            // so those are selected as incomplete rather than skipped as having run this text.
            Self::Kept => (
                "none (the record was taken over this text)".to_owned(),
                " — a test recorded over an earlier text of an edited region is not skipped",
            ),
            Self::Compared { verdict, names, effects, unfollowed, by_lines } => {
                let gloss = match *verdict {
                    "none" => " — the runtime text is equal",
                    "bodies" => " — the changed regions are charged, not the whole module",
                    _ if *by_lines => LINES,
                    "load" => " — every test that loaded it is charged",
                    _ => " — the readers of the changed values and the changed regions are charged",
                };
                let said = match *verdict {
                    "values" if !names.is_empty() => format!("values ({})", names.join(", ")),
                    "load" if !effects.is_empty() => format!("load (`sideEffects` declares {})", effects.join(", ")),
                    "load" if !unfollowed.is_empty() => format!("load (no file graph follows {})", unfollowed.join(", ")),
                    verdict => verdict.to_owned(),
                };
                (said, gloss)
            }
        }
    }
}

/// The reading of a file a run held the text of as it is now, so nothing moved since.
#[derive(Serialize)]
pub(crate) struct RanOver {
    verdict: &'static str,
    names: [String; 0],
    kept: bool,
}

impl RanOver {
    pub(crate) const READING: Self = Self { verdict: "none", names: [], kept: true };
}

/// A reading of one changed file, which a run over the file's text as it is now replaces.
pub(crate) trait ReadOver {
    fn file(&self) -> &str;
    /// `file` read as [`RanOver`].
    fn over(file: String) -> Self;
}

/// `readings` with each of the `over` files' read as [`RanOver`] in its place, and one added for an `over` file nothing read.
pub(crate) fn read_over<'a, T: ReadOver>(readings: &mut Vec<T>, over: impl IntoIterator<Item = &'a str>) {
    let mut at = HashMap::new();
    for (place, reading) in readings.iter().enumerate() {
        at.entry(reading.file().to_owned()).or_insert_with(Vec::new).push(place);
    }
    for file in over {
        let reading = || T::over(file.to_owned());
        match at.get(file) {
            Some(places) => places.iter().for_each(|&place| readings[place] = reading()),
            None => readings.push(reading()),
        }
    }
}

/// One changed file as its line says it.
pub(crate) struct Said<'a> {
    pub(crate) file: &'a str,
    pub(crate) how: How<'a>,
    /// The tests that loaded it by an import the file graph does not list.
    pub(crate) unseen: &'a [String],
}

/// One line per file saying how it was read or why it was not, and one per test in its `unseen`.
/// What a verdict charges is said on the first line that prints it: a change to forty files that
/// all read `bodies` is one explanation and forty names.
pub(crate) fn lines<'a>(readings: impl IntoIterator<Item = Said<'a>>) -> Vec<String> {
    const UNSEEN: &str = " by an import the file graph does not list; named, not selected";
    let mut said = HashSet::new();
    let mut once = |gloss: &'static str| if said.insert(gloss) { gloss } else { "" };
    let mut lines = Vec::new();
    for Said { file, how, unseen } in readings {
        let (verdict, gloss) = how.said();
        lines.push(format!("read {file}: {verdict}{}", once(gloss)));
        for test in unseen {
            lines.push(format!("unseen {test}: loaded {file}{}", once(UNSEEN)));
        }
    }
    lines
}

/// `FileReading` in TypeScript: `unread` alone, or a verdict and what goes with it.
#[napi(object)]
pub struct ReadFile {
    pub file: String,
    pub unread: Option<String>,
    pub verdict: Option<String>,
    pub names: Option<Vec<String>>,
    pub effects: Option<Vec<String>>,
    pub unfollowed: Option<Vec<String>>,
    pub by_lines: Option<bool>,
    pub kept: Option<bool>,
    pub unseen: Option<Vec<String>>,
}

impl ReadOver for ReadFile {
    fn file(&self) -> &str {
        &self.file
    }

    fn over(file: String) -> Self {
        let RanOver { verdict, names, kept } = RanOver::READING;
        Self { file, unread: None, verdict: Some(verdict.to_owned()), names: Some(names.into()), effects: None, unfollowed: None, by_lines: None, kept: Some(kept), unseen: None }
    }
}

/// [`read_over`] for the selector in Node.
/// bound: the files of one change
#[napi(catch_unwind)]
pub fn readings_ran_over(mut readings: Vec<ReadFile>, over: Vec<String>) -> Vec<ReadFile> {
    read_over(&mut readings, over.iter().map(String::as_str));
    readings
}

/// [`lines`] for the selector in Node.
/// bound: the files of one change
#[napi(catch_unwind)]
pub fn reading_lines(readings: Vec<ReadFile>) -> napi::Result<Vec<String>> {
    let said: napi::Result<Vec<_>> = readings.iter().map(|one| {
        let how = match (one.unread.as_deref(), one.verdict.as_deref()) {
            (Some(reason), _) => How::Unread(Unread::named(reason).ok_or_else(|| napi::Error::from_reason(format!("{}: `{reason}` is no reason a file is unread for", one.file)))?),
            (None, Some(_)) if one.kept == Some(true) => How::Kept,
            (None, Some(verdict)) => How::Compared {
                verdict,
                names: one.names.as_deref().unwrap_or_default(),
                effects: one.effects.as_deref().unwrap_or_default(),
                unfollowed: one.unfollowed.as_deref().unwrap_or_default(),
                by_lines: one.by_lines == Some(true),
            },
            (None, None) => return Err(napi::Error::from_reason(format!("{}: a reading holds a verdict or why there is none", one.file))),
        };
        Ok(Said { file: &one.file, how, unseen: one.unseen.as_deref().unwrap_or_default() })
    }).collect();
    Ok(lines(said?))
}
