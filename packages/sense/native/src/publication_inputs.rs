//! Files consulted outside source facts, including absent nearer READMEs.
// compass: variance-authority.report.agent-surface

use std::path::Path;
use napi_derive::napi;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use crate::file_stamp::{self, Stamp};

#[derive(PartialEq, Serialize, Deserialize)]
enum State { Missing, Present(Stamp), Unknown }

#[derive(Serialize, Deserialize)]
pub(crate) struct Input { pub path: String, state: State }

impl Input {
    pub(crate) fn read(root: &Path, path: String) -> Self {
        let state = state(root, &path);
        Self { path, state }
    }

    pub(crate) fn present(&self) -> bool { matches!(self.state, State::Present(_)) }
}

fn state(root: &Path, path: &str) -> State {
    match std::fs::metadata(root.join(path)) {
        Ok(metadata) => file_stamp::of(&metadata).map_or(State::Unknown, State::Present),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => State::Missing,
        Err(_) => State::Unknown,
    }
}

pub(crate) fn current(root: &Path, inputs: &[Input]) -> bool {
    let check = || inputs.par_iter().all(|input| input.state != State::Unknown && state(root, &input.path) == input.state);
    match crate::acquire::opening_pool(None, inputs.len()) { Ok(pool) => pool.install(check), Err(_) => check() }
}

pub(crate) const COLUMN: &str = "publication.inputs";

/// Whether the published questions' non-source inputs still have their observed identities.
#[napi]
pub fn help_publication_inputs_current(root: String, path: String) -> bool {
    let read = || -> Option<Vec<Input>> {
        let mut file = std::fs::File::open(path).ok()?;
        let [bytes] = crate::stored::read_sections(&mut file, crate::help_store::FORMAT, crate::help_store::VERSION, [(COLUMN, 1)]).ok()?;
        serde_json::from_slice(&bytes).ok()
    };
    read().is_some_and(|inputs| current(Path::new(&root), &inputs))
}
