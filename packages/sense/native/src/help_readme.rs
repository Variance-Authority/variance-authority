//! The READMEs a mention is looked for in: which are above each asked file,
//! the nearest that is there, and its text, read once however many names
//! under it are asked about, probed and read on every core at once. What a
//! README's text says of a name is `help_mention`'s rule.

// compass: variance-authority.report.agent-surface

use std::collections::{HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;
use rayon::prelude::*;

use crate::help_mention::{mention, Mention, Readme};
use crate::publication_inputs::{self, Input, State};

/// The READMEs above `files`, every directory from each file's own up to the
/// root inclusive, each probed once: by the README path it is named by, `None`
/// where there is none. Only the nearest README above some file is read, once,
/// as the walk reads only the nearest; one of those that is there and does not
/// read refuses the publish, naming it, as it refuses the walk.
pub(crate) fn readmes<'a>(root: &Path, files: impl Iterator<Item = &'a str>) -> Result<HashMap<String, Option<Readme>>, String> {
    readmes_with_inputs(root, files).map(|(held, _)| held)
}

/// `readmes`, with what was seen of each README: its kind where it was only
/// looked for, its bytes where it was read, for a kept publication to check.
pub(crate) fn readmes_with_inputs<'a>(root: &Path, files: impl Iterator<Item = &'a str>) -> Result<(HashMap<String, Option<Readme>>, Vec<Input>), String> {
    let files: Vec<&str> = files.collect();
    let mut asked: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for file in &files {
        for from in candidates(file) {
            if !seen.insert(from.clone()) {
                // A directory already asked about had its parents asked about with it.
                break;
            }
            asked.push(from);
        }
    }
    // `existsSync`: anything there, a directory included, is the README the walk then reads.
    let mut inputs: Vec<Input> = asked.into_par_iter().map(|from| Input { state: publication_inputs::probed(&readme_path(root, &from), true), path: from }).collect();
    let there: HashSet<String> = inputs.iter().filter(|input| matches!(input.state, State::Kind(_))).map(|input| input.path.clone()).collect();
    let mut nearest_ones: HashSet<String> = HashSet::new();
    for file in &files {
        if let Some(from) = candidates(file).find(|from| there.contains(from)) {
            nearest_ones.insert(from);
        }
    }
    let read: HashMap<String, (Readme, State)> = nearest_ones
        .into_par_iter()
        .map(|from| match publication_inputs::read(&readme_path(root, &from)) {
            Ok((bytes, state)) => {
                let readme = Readme { from: from.clone(), text: String::from_utf8_lossy(&bytes).encode_utf16().collect() };
                Ok((from, (readme, state)))
            }
            Err(refused) => Err(format!("{from} is there and could not be read: {refused}")),
        })
        .collect::<Result<_, String>>()?;
    // A README read is observed by its bytes; one only looked for, by what is there.
    for input in &mut inputs {
        if let Some((_, state)) = read.get(&input.path) {
            input.state = state.clone();
        }
    }
    let mut held: HashMap<String, Option<Readme>> = read.into_iter().map(|(from, (readme, _))| (from, Some(readme))).collect();
    for from in seen {
        if !there.contains(&from) {
            held.insert(from, None);
        }
    }
    Ok((held, inputs))
}

/// Where the nearest README above `at`, under `root`, names `name`; `None`
/// when no README is above it or the nearest does not name it. Refused when
/// the nearest is there and does not read.
#[napi(catch_unwind)]
pub fn readme_mention(root: String, at: String, name: String) -> napi::Result<Option<Mention>> {
    mention_at(Path::new(&root), &at, &name).map_err(napi::Error::from_reason)
}

pub(crate) fn mention_at(root: &Path, at: &str, name: &str) -> Result<Option<Mention>, String> {
    let held = readmes(root, std::iter::once(at))?;
    Ok(nearest(&held, at).and_then(|readme| mention(readme, name)))
}

/// The README paths above `at`, nearest first: `nearest`'s walk.
fn candidates(at: &str) -> impl Iterator<Item = String> + '_ {
    let parts: Vec<&str> = at.split('/').collect();
    let dirs = parts.len() - 1;
    (0..=dirs).rev().map(move |depth| {
        let mut from = parts[..depth].join("/");
        if depth > 0 {
            from.push('/');
        }
        from.push_str("README.md");
        from
    })
}

/// Where the README named `from` is on disk: `path.join`'s, empty parts dropped.
fn readme_path(root: &Path, from: &str) -> std::path::PathBuf {
    from.split('/').filter(|part| !part.is_empty()).fold(root.to_path_buf(), |path, part| path.join(part))
}

/// The nearest README above `at` that exists, out of `held`.
pub(crate) fn nearest<'h>(held: &'h HashMap<String, Option<Readme>>, at: &str) -> Option<&'h Readme> {
    candidates(at).find_map(|from| held.get(&from).and_then(Option::as_ref))
}

#[cfg(test)]
#[path = "help_readme_tests.rs"]
mod tests;
