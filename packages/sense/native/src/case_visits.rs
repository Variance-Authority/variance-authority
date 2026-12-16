// compass: variance-authority.reach.crossings
//! Each case's visits as `case-visits.ts` stores them: the paths, the sets of
//! visits, then the case's lines bytes, whose value for a region is 0 where no
//! visit holds it, else one past its set's index.
//!
//! Two runs of one case saw two orders of pages, so their visits are never
//! joined into one: one run's are kept whole, and a region only the other run
//! crossed is written as one no visit holds.

use std::collections::BTreeMap;

use rustc_hash::FxHashMap;

use crate::case_lines::{self, Lines};
use crate::case_shard::{self, Shard, Varints};
use crate::journey::case_layer_lines::LaidLines;
use crate::journey::case_layer_sets::Translation;

/// A case's lines bytes that name every region as one no visit holds.
const NO_VISIT: [u8; 2] = [1, 0];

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

/// The visits of a fold's cases, over the shards that hold each.
pub(crate) struct FoldedVisits {
    kept: Vec<Vec<u8>>,
    /// The shard and the row in it each case's visits were kept from.
    from: Vec<Option<(usize, u32)>>,
    holdings: Vec<u32>,
    /// What a case more than one shard holds crossed, by its value.
    shared: FxHashMap<u32, (Lines, BTreeMap<(u32, u32), u64>)>,
}

impl FoldedVisits {
    pub(crate) fn new(cases: usize) -> Self {
        FoldedVisits { kept: vec![Vec::new(); cases], from: vec![None; cases], holdings: vec![0; cases], shared: FxHashMap::default() }
    }

    /// Case `global`'s visits as shard `at` holds them at its row `local`. Of
    /// two that differ the lesser bytes are kept, whichever shard came first.
    pub(crate) fn hold(&mut self, global: usize, at: (usize, u32), bytes: &[u8], rows: &[Result<u32, &str>]) -> Result<(), String> {
        self.holdings[global] += 1;
        let bytes = remapped(bytes, rows)?;
        if !bytes.is_empty() && (self.kept[global].is_empty() || bytes < self.kept[global]) {
            self.kept[global] = bytes;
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

    pub(crate) fn finish(mut self) -> Result<Vec<Vec<u8>>, String> {
        for (global, (_, crossed)) in self.shared {
            let bytes = &mut self.kept[global as usize];
            let tail = read(bytes)?.expect("a shared case keeps visits").tail;
            bytes.truncate(tail);
            bytes.extend(case_lines::encode(&crossed));
        }
        Ok(self.kept)
    }
}

/// What a layer keeps of each case beside its sets: its lines, and its visits,
/// whose set for a region is laid as the region's line is.
#[derive(Default)]
pub(crate) struct LaidCases {
    lines: Option<LaidLines>,
    /// Each case's paths and sets, beside the values that name them.
    visits: Option<(Vec<Vec<u8>>, LaidLines)>,
}

/// Each case's lines and visits, no row where no case holds any.
#[derive(Default)]
pub(crate) struct CaseRows {
    pub(crate) lines: Vec<Vec<u8>>,
    pub(crate) visits: Vec<Vec<u8>>,
}

impl LaidCases {
    /// As [`LaidLines::open`] reads `held_at` and `run_at`.
    pub(crate) fn open(held: &Shard, run: Option<&Shard>, held_at: &[i64], run_at: &[usize], count: usize) -> Result<Self, String> {
        let (run_lines, run_visits) = run.map_or((&[][..], &[][..]), |run| (&run.lines[..], &run.visits[..]));
        let lines = LaidLines::open(&held.lines, run_lines, held_at, run_at, count)?;
        Ok(LaidCases { lines, visits: laid_visits(&held.visits, run_visits, held_at, run_at, count)? })
    }

    /// As [`LaidLines::carried`].
    pub(crate) fn carried(&mut self, module: u32, row: u32) {
        for laid in self.lines.iter_mut().chain(self.visits.as_mut().map(|(_, on)| on)) {
            laid.carried(module, row);
        }
    }

    /// As [`LaidLines::recorded`]. A region that `inherits` the held cases of
    /// the region around it holds them as a superset: nothing says any of them
    /// ran it, so it is on no visit of theirs.
    pub(crate) fn recorded(&mut self, module: u32, block: u32, run_module: u32, mine: u32, held: Option<(u32, u32, u32)>, inherits: bool) {
        let named = |inherits: bool| held.map(|(row, from, members)| (row, (!inherits).then_some(from), members));
        if let Some(lines) = &mut self.lines {
            lines.recorded(module, block, run_module, mine, named(false));
        }
        if let Some((_, on)) = &mut self.visits {
            on.recorded(module, block, run_module, mine, named(inherits));
        }
    }

    pub(crate) fn finish(self, sets: &Translation) -> Result<CaseRows, String> {
        let visits = match self.visits {
            // A case whose newest run kept no paths has no values either.
            Some((heads, on)) => heads.into_iter().zip(on.finish(sets)?).map(|(head, on)| if on.is_empty() { on } else { [head, on].concat() }).collect(),
            None => Vec::new(),
        };
        Ok(CaseRows { lines: self.lines.map(|lines| lines.finish(sets)).transpose()?.unwrap_or_default(), visits })
    }
}

/// The paths and sets of each output case, and the values that name them. A
/// case that ran again has its new run's, and what only its held run crossed
/// is on no visit of it.
fn laid_visits(held_rows: &[Vec<u8>], run_rows: &[Vec<u8>], held_at: &[i64], run_at: &[usize], count: usize) -> Result<Option<(Vec<Vec<u8>>, LaidLines)>, String> {
    if held_rows.iter().chain(run_rows).all(Vec::is_empty) {
        return Ok(None);
    }
    let mut heads = vec![Vec::new(); count];
    let mut ran = vec![false; count];
    let mut split = |at: usize, bytes: &[u8]| -> Result<Vec<u8>, String> {
        let Some(visits) = read(bytes)? else { return Ok(Vec::new()) };
        let (head, tail) = bytes.split_at(visits.tail);
        heads[at] = head.to_vec();
        Ok(tail.to_vec())
    };
    let mut run = Vec::with_capacity(run_rows.len());
    for (bytes, at) in run_rows.iter().zip(run_at) {
        ran[*at] = true;
        run.push(split(*at, bytes)?);
    }
    let mut held = Vec::with_capacity(held_rows.len());
    for (bytes, at) in held_rows.iter().zip(held_at) {
        held.push(match usize::try_from(*at) {
            Err(_) => Vec::new(),
            Ok(at) if ran[at] => NO_VISIT.to_vec(),
            Ok(at) => split(at, bytes)?,
        });
    }
    Ok(LaidLines::open(&held, &run, held_at, run_at, count)?.map(|on| (heads, on)))
}

#[cfg(test)]
#[path = "case_visits_tests.rs"]
mod tests;
