//! The lines a run prints for what the reader made of each changed file.
//!
//! `variance run --since`, and `variance select` whether Rust or Node answers
//! it, print these, so the words are here once: a second copy of a printed
//! finding drifts from the first the day one of them learns a new verdict.

// compass: variance-authority.reach

use std::collections::HashSet;

use napi_derive::napi;
use serde::Serialize;

/// Why a changed file was not read, as `FileReading` in TypeScript names it.
#[derive(Clone, Copy, Serialize)]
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
        Some(match name {
            "source" => Self::Source,
            "hunk" => Self::Hunk,
            "parse" => Self::Parse,
            "addon" => Self::Addon,
            "language" => Self::Language,
            "exports" => Self::Exports,
            "nothing" => Self::Nothing,
            "stale" => Self::Stale,
            "declined" => Self::Declined,
            "ignored" => Self::Ignored,
            "answered" => Self::Answered,
            _ => return None,
        })
    }

    /// The reason, and what is charged for it.
    fn said(self) -> (&'static str, &'static str) {
        const LINES: &str = " — its changed lines are charged";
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
    Compared { verdict: &'a str, names: &'a [String], effects: &'a [String] },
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
            Self::Compared { verdict, names, effects } => {
                let gloss = match *verdict {
                    "none" => " — the runtime text is equal",
                    "bodies" => " — the changed regions are charged, not the whole module",
                    "load" => " — every test that loaded it is charged",
                    _ => " — the readers of the changed values and the changed regions are charged",
                };
                let said = match *verdict {
                    "values" if !names.is_empty() => format!("values ({})", names.join(", ")),
                    "load" if !effects.is_empty() => format!("load (`sideEffects` declares {})", effects.join(", ")),
                    verdict => verdict.to_owned(),
                };
                (said, gloss)
            }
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
#[napi(object, object_to_js = false)]
pub struct ReadFile {
    pub file: String,
    pub unread: Option<String>,
    pub verdict: Option<String>,
    pub names: Option<Vec<String>>,
    pub effects: Option<Vec<String>>,
    pub kept: Option<bool>,
    pub unseen: Option<Vec<String>>,
}

/// [`lines`] for the selector in Node.
/// bound: the files of one change
#[napi(catch_unwind)]
pub fn reading_lines(readings: Vec<ReadFile>) -> napi::Result<Vec<String>> {
    let said: napi::Result<Vec<_>> = readings.iter().map(|one| {
        let how = match (one.unread.as_deref(), one.verdict.as_deref()) {
            (Some(reason), _) => How::Unread(Unread::named(reason).ok_or_else(|| napi::Error::from_reason(format!("{}: `{reason}` is no reason a file is unread for", one.file)))?),
            (None, Some(_)) if one.kept == Some(true) => How::Kept,
            (None, Some(verdict)) => How::Compared { verdict, names: one.names.as_deref().unwrap_or_default(), effects: one.effects.as_deref().unwrap_or_default() },
            (None, None) => return Err(napi::Error::from_reason(format!("{}: a reading holds a verdict or why there is none", one.file))),
        };
        Ok(Said { file: &one.file, how, unseen: one.unseen.as_deref().unwrap_or_default() })
    }).collect();
    Ok(lines(said?))
}
