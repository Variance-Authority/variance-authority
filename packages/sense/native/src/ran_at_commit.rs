//! Whether a run read the texts of its commit: what lets its passes answer for the commit.
//!
//! Every text the run recorded is compared with the commit's own, by digest, and
//! never with the disk alone: a file edited while the run went and put back
//! leaves a clean checkout and a recorded digest the commit does not hold. What
//! cannot be compared is not the commit's.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use rayon::prelude::*;

use crate::commit_text;
use crate::digest::of_string;
use crate::git::worktree_moved;

/// Whether `commit` holds each of `files`, named from the top of the checkout `root`, at the digest
/// in the same place of `digests`. A file the commit lacks passes only when git ignores it, such as a
/// built one: no diff names it, which `docs/selecting.md` says of every reader.
/// bound: the files the run loaded or rests on
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn ran_at_commit(root: String, commit: String, files: Vec<String>, digests: Vec<String>) -> bool {
    let read: HashSet<(&str, &str)> = files.iter().map(String::as_str).zip(digests.iter().map(String::as_str)).collect();
    let mut asked: Vec<String> = read.iter().map(|(file, _)| (*file).to_owned()).collect();
    asked.sort_unstable();
    asked.dedup();
    let Ok(held) = commit_text::read(&root, &[commit], std::slice::from_ref(&asked)) else { return false };
    if !held.refused.is_empty() {
        return false;
    }
    let texts: HashMap<&str, String> = held.file.par_iter().map(String::as_str).zip(held.text.par_iter().map(|text| of_string(text))).collect();
    let lacked: Vec<String> = asked.into_iter().filter(|file| !texts.contains_key(file.as_str())).collect();
    read.iter().all(|(file, digest)| texts.get(file).is_none_or(|text| text == digest)) && worktree_moved::ignores_all(&root, &lacked)
}
