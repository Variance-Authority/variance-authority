//! Files consulted outside source facts, including absent nearer READMEs.
// compass: variance-authority.report.agent-surface

use std::path::Path;
use serde::{Deserialize, Serialize};
use crate::file_stamp::{self, Stamp};

#[derive(PartialEq, Serialize, Deserialize)]
pub(crate) enum State { Missing, Present(Stamp), Unknown }

#[derive(Serialize, Deserialize)]
pub(crate) struct Input { pub path: String, pub state: State }

pub(crate) fn state(root: &Path, path: &str) -> State {
    match std::fs::metadata(root.join(path)) {
        Ok(metadata) => file_stamp::of(&metadata).map_or(State::Unknown, State::Present),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => State::Missing,
        Err(_) => State::Unknown,
    }
}

pub(crate) const COLUMN: &str = "publication.inputs";
pub(crate) const SOURCE: &str = "publication.source";
