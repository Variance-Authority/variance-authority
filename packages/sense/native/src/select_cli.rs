//! The standalone selection: what the command line asks, and how each changed file was read.

// compass: variance-authority.reach

use std::path::Path;

use serde::Serialize;

use crate::reading_lines::{How, RanOver, ReadOver, Said, Unread};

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

pub(super) fn answer(args: &[&str], from: &Path, waiting: &mut impl FnMut(&str), optional_node: bool) -> Option<Result<(String, String), String>> {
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
            "--diff" if diff.is_none() => diff = Some(value),
            "--since" if since.is_none() && !value.starts_with('-') => since = Some(value),
            "--format" if format.is_none() && matches!(value, "plain" | "json") => format = Some(value),
            "--at-distance" if leg.is_none() => leg = Some(record::Leg::parse(value)?),
            _ => return None,
        }
    }

    if diff.is_some() && (execution.is_none() || since.is_some()) {
        return None;
    }
    // Asked from anywhere in a checkout, it answers for the checkout, and reads the files it is handed where it was asked.
    let root = checkout(from);
    let execution = execution.map(|at| from.join(at));
    // The share fetch is owned by the Node command. It locates the record and calls this same selector through the addon.
    // Decide which shell owns the request before reading the patch or opening the record.
    if record::needs_node(root, suite, execution.as_deref(), optional_node) || execution.as_deref().is_some_and(record::legacy_journey) {
        return None;
    }
    let patch = match diff.map(|at| if at == "-" { std::io::read_to_string(std::io::stdin()) } else { std::fs::read_to_string(from.join(at)) }).transpose() {
        Ok(patch) => patch,
        Err(error) => return Some(Err(format!("the patch could not be read: {error}"))),
    };
    let recorded = record::Request { suite, execution: execution.as_deref(), one_record: true, journey: None, located: None, patch: patch.as_deref(), since, format, no_git, ci: crate::cli::index::ci(), ignore_expressions: None, leg, source: None };
    Some(record::answer(root, recorded, waiting, None).unwrap_or_else(|| Err("the record cannot be read against this change".to_owned())))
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
        /// The sources the change adds or drops that no graph holding the file could follow.
        #[serde(skip_serializing_if = "Vec::is_empty")]
        unfollowed: Vec<String>,
        /// Whether a `values` or a `load` charges the changed lines alone, as a journey does.
        #[serde(rename = "byLines", skip_serializing_if = "std::ops::Not::not")]
        by_lines: bool,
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
            Read::Compared { verdict, names, effects, unfollowed, by_lines, unseen } => {
                (How::Compared { verdict, names, effects, unfollowed, by_lines: *by_lines }, unseen.as_deref())
            }
        };
        Said { file: &self.file, how, unseen: unseen.unwrap_or_default() }
    }
}
