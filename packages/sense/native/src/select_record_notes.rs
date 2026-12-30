//! The explanation printed locally, or passed to the Node shell with a probe gap to fill in.

// compass: variance-authority.reach

use serde::Serialize;

use crate::probe_note::ProbeGap;

#[derive(Clone, Copy)]
pub(super) struct Positioned<'a> {
    pub(super) gap: ProbeGap<'a>,
    /// A note identifying whose record was read, when there is one, goes first.
    pub(super) source_note: bool,
}

#[derive(Serialize)]
#[serde(untagged)]
pub(super) enum Notes<'a> {
    Plain(Vec<String>),
    WithProbes(Vec<Note<'a>>),
}

#[derive(Serialize)]
#[serde(untagged)]
pub(super) enum Note<'a> {
    Text(String),
    Probes { probes: ProbeGap<'a> },
}

impl<'a> Notes<'a> {
    pub(super) fn with_probe(mut notes: Vec<String>, probe: Option<Positioned<'a>>, prefix: usize, node: bool) -> Self {
        let Some(Positioned { gap, source_note }) = probe else { return Self::Plain(notes) };
        let at = prefix + usize::from(source_note);
        if node {
            let mut notes: Vec<_> = notes.into_iter().map(Note::Text).collect();
            notes.insert(at, Note::Probes { probes: gap });
            Self::WithProbes(notes)
        } else {
            notes.insert(at, gap.said());
            Self::Plain(notes)
        }
    }

    pub(super) fn terminal(&self, format: Option<&str>) -> Option<&[String]> {
        match self {
            Self::Plain(notes) if format != Some(super::render::NODE) => Some(notes),
            _ => None,
        }
    }
}
