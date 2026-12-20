// compass: variance-authority.reach.crossings
//! Each case's visits as `case-visits.ts` stores them: the paths, the sets of
//! visits, then the case's lines bytes, whose value for a region is 0 where no
//! visit holds it, else one past its set's index.
//!
//! Two runs of one case, and two attempts of one run, saw two orders of pages,
//! so their visits are never joined into one: one run's last attempt is kept
//! whole, and a region only another crossed is written as one no visit holds.

use std::cmp::Reverse;
use std::collections::BTreeMap;

use rustc_hash::FxHashMap;

use crate::case_lines::{self, Lines};
use crate::case_shard::{self, Varints};

/// One case's visits off its bytes.
pub(crate) struct Visits {
    pub(crate) paths: Vec<String>,
    /// Each set's visits, ascending.
    pub(crate) sets: Vec<Vec<u32>>,
    /// Where the case's lines bytes start.
    pub(crate) tail: usize,
}

/// The paths and sets of `bytes`; `None` for a case whose paths were not kept.
pub(crate) fn read(bytes: &[u8]) -> Result<Option<Visits>, String> {
    if bytes.is_empty() {
        return Ok(None);
    }
    let mut reader = Varints::new(bytes);
    let mut paths = Vec::new();
    for _ in 0..reader.take()? {
        let length = reader.take()?;
        paths.push(std::str::from_utf8(reader.bytes(length)?).map_err(|_| "a visited path is not UTF-8".to_owned())?.to_owned());
    }
    let mut sets = Vec::new();
    for _ in 0..reader.take()? {
        let mut set = Vec::new();
        let mut visit = 0_u64;
        for _ in 0..reader.take()? {
            visit += reader.take()?;
            if visit >= paths.len() as u64 {
                return Err("a case names a visit it does not hold".to_owned());
            }
            set.push(visit as u32);
        }
        sets.push(set);
    }
    Ok(Some(Visits { paths, sets, tail: bytes.len() - reader.left() }))
}

/// `bytes` with its modules named by `rows`, as `case_shard::remap_lines` names a case's lines.
fn remapped(bytes: &[u8], rows: &[Result<u32, &str>]) -> Result<Vec<u8>, String> {
    let Some(visits) = read(bytes)? else { return Ok(Vec::new()) };
    let (head, tail) = bytes.split_at(visits.tail);
    Ok([head, &case_shard::remap_lines(tail, rows)?].concat())
}

/// The visits of a fold's cases and the endpoints they asked, over the shards that hold each.
pub(crate) struct FoldedVisits {
    kept: Vec<Vec<u8>>,
    endpoints: Vec<Vec<u8>>,
    /// The shard and the row in it each case's visits and endpoints were kept from.
    from: Vec<Option<(usize, u32)>>,
    holdings: Vec<u32>,
    /// What a case more than one shard holds crossed, by its value.
    shared: FxHashMap<u32, (Lines, BTreeMap<(u32, u32), u64>)>,
}

impl FoldedVisits {
    pub(crate) fn new(cases: usize) -> Self {
        FoldedVisits { kept: vec![Vec::new(); cases], endpoints: vec![Vec::new(); cases], from: vec![None; cases], holdings: vec![0; cases], shared: FxHashMap::default() }
    }

    /// Case `global`'s visits and endpoints as shard `at` holds them at its row
    /// `local`. Both are one run's, so one shard's pair is kept: the one with
    /// the lesser visits, then the greater endpoints, whichever came first.
    pub(crate) fn hold(&mut self, global: usize, at: (usize, u32), bytes: &[u8], endpoints: &[u8], rows: &[Result<u32, &str>]) -> Result<(), String> {
        self.holdings[global] += 1;
        let bytes = remapped(bytes, rows)?;
        let held = (self.kept[global].is_empty(), &self.kept[global], Reverse(self.endpoints[global].as_slice()));
        if (bytes.is_empty(), &bytes, Reverse(endpoints)) < held {
            self.kept[global] = bytes;
            self.endpoints[global] = endpoints.to_vec();
            self.from[global] = Some(at);
        }
        Ok(())
    }

    /// Once every shard is held: the cases whose crossings [`Self::crossed`] is to be told.
    pub(crate) fn share(&mut self) -> Result<(), String> {
        for (global, bytes) in self.kept.iter().enumerate() {
            if self.holdings[global] > 1 {
                if let Some(lines) = read(bytes)?.map_or(Ok(None), |visits| case_lines::decode(&bytes[visits.tail..]))? {
                    self.shared.insert(global as u32, (lines, BTreeMap::new()));
                }
            }
        }
        Ok(())
    }

    /// Shard `at.0`'s case `at.1`, the fold's `global`, crossed region `block` of the module at `row`.
    pub(crate) fn crossed(&mut self, global: u32, at: (usize, u32), row: u32, block: u32) {
        let Some((lines, crossed)) = self.shared.get_mut(&global) else { return };
        let value = if self.from[global as usize] == Some(at) { case_lines::value_at(lines, row, block).unwrap_or(0) } else { 0 };
        let held = crossed.entry((row, block)).or_insert(value);
        *held = (*held).max(value);
    }

    /// Each case's visits, and its endpoints.
    pub(crate) fn finish(mut self) -> Result<(Vec<Vec<u8>>, Vec<Vec<u8>>), String> {
        for (global, (_, crossed)) in self.shared {
            let bytes = &mut self.kept[global as usize];
            let tail = read(bytes)?.expect("a shared case keeps visits").tail;
            bytes.truncate(tail);
            bytes.extend(case_lines::encode(&crossed));
        }
        Ok((self.kept, self.endpoints))
    }
}

#[cfg(test)]
#[path = "case_visits_tests.rs"]
mod tests;
