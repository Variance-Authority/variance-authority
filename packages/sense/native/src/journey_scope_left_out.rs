//! The functions of an area a `variance-disable` comment leaves out of the recording, which no grade and no count of
//! unrun code says anything of: a case that calls one is not recorded.

// compass: variance-authority.reach

use std::collections::HashMap;

use napi_derive::napi;

/// The functions a comment leaves out of one file, in the text one record of it ran over.
#[napi(object)]
#[derive(Clone)]
pub struct ScopeLeftOut {
    /// The record whose text was read, by its place in `records`.
    pub record: u32,
    pub file: String,
    /// The first and last line of each that no other function holds.
    pub functions: Vec<(u32, u32)>,
}

/// The files a comment leaves functions out of, by path, each in the record that frames it.
pub(super) struct LeftOut<'a>(HashMap<&'a str, &'a [(u32, u32)]>);

impl<'a> LeftOut<'a> {
    pub fn of(asked: Option<&'a [ScopeLeftOut]>, framed: &HashMap<String, usize>) -> Self {
        let frames = |one: &&ScopeLeftOut| !one.functions.is_empty() && framed.get(&one.file) == Some(&(one.record as usize));
        Self(asked.unwrap_or_default().iter().filter(frames).map(|one| (one.file.as_str(), one.functions.as_slice())).collect())
    }

    /// Whether the function on these lines is left out, or inside one that is: held whole, where `left_out::meets`
    /// asks of lines, because one that only shares a line with it is recorded.
    pub fn function(&self, file: &str, start: u32, end: u32) -> bool {
        self.0.get(file).is_some_and(|all| all.iter().any(|&(first, last)| first <= start && end <= last))
    }

    /// Whether the file holds one, so nothing that did not run in it says the file did not.
    pub fn file(&self, file: &str) -> bool {
        self.0.contains_key(file)
    }

    /// How many functions of `files` are left out.
    pub fn count<'f>(&self, files: impl Iterator<Item = &'f String>) -> u32 {
        files.filter_map(|file| self.0.get(file.as_str())).map(|all| all.len() as u32).sum()
    }
}
