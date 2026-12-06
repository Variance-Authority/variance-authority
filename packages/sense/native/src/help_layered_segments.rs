//! The order a reader over rows and a layer counts in (`help_layered_rows.rs`): each table's ids in the order a
//! cold store of the same tree writes them, held as runs of one side's rows, never row by row. A run is as long
//! as an owner the layer did not touch, so a store with a small layer is a few runs.

// compass: variance-authority.report.agent-surface

use std::cell::Cell;
use std::cmp::Ordering;
use std::ops::Range;

use rustc_hash::FxHashMap;

use crate::help_store::NONE;
use crate::stored::partition;

/// A table's ids as runs of the rows of one side: the rows (`false`) or the layer (`true`).
#[derive(Default)]
pub(super) struct Segments {
    start: Vec<u32>,
    layer: Vec<bool>,
    local: Vec<u32>,
    total: u32,
    /// Each side's runs, by where they start on that side.
    by_side: [Vec<u32>; 2],
    /// The run the last id was found in, then each side's last run by place: a reader walks rows in order, so the
    /// next one most often falls in the same run, as a cursor over sorted runs keeps its place.
    last: Cell<u32>,
    last_side: [Cell<u32>; 2],
}

impl Segments {
    /// `len` rows of one side from `local` on, after every run before them; a run that goes on where the last one
    /// stopped joins it.
    pub(super) fn push(&mut self, layer: bool, local: usize, len: usize) {
        if len == 0 { return }
        let (local, len) = (local as u32, len as u32);
        if let Some(last) = self.start.len().checked_sub(1) {
            if self.layer[last] == layer && self.local[last] + (self.total - self.start[last]) == local {
                self.total += len;
                return;
            }
        }
        self.start.push(self.total);
        self.layer.push(layer);
        self.local.push(local);
        self.total += len;
    }

    pub(super) fn done(mut self) -> Self {
        for side in 0..2 {
            let mut held: Vec<u32> = (0..self.start.len() as u32).filter(|&at| self.layer[at as usize] == (side == 1)).collect();
            held.sort_by_key(|&at| self.local[at as usize]);
            self.by_side[side] = held;
        }
        self
    }

    pub(super) fn total(&self) -> usize {
        self.total as usize
    }

    fn end(&self, at: usize) -> u32 {
        self.start.get(at + 1).copied().unwrap_or(self.total)
    }

    /// The side and the row there that id `id` stands for.
    #[inline]
    pub(super) fn local(&self, id: usize) -> Option<(bool, usize)> {
        if id >= self.total() { return None }
        let mut at = self.last.get() as usize;
        if at >= self.start.len() || self.start[at] as usize > id || self.end(at) as usize <= id {
            at = partition(self.start.len(), |at| self.start[at] as usize <= id).checked_sub(1)?;
            self.last.set(at as u32);
        }
        Some((self.layer[at], self.local[at] as usize + id - self.start[at] as usize))
    }

    /// The id of row `local` of a side, or `None` when no id stands for it: the layer replaced it.
    #[inline]
    pub(super) fn global(&self, layer: bool, local: usize) -> Option<usize> {
        let (held, last) = (&self.by_side[usize::from(layer)], &self.last_side[usize::from(layer)]);
        let mut place = last.get() as usize;
        let holds = |place: usize| place < held.len() && self.local[held[place] as usize] as usize <= local
            && held.get(place + 1).is_none_or(|&next| self.local[next as usize] as usize > local);
        if !holds(place) {
            place = partition(held.len(), |at| self.local[held[at] as usize] as usize <= local).checked_sub(1)?;
            last.set(place as u32);
        }
        let at = held[place] as usize;
        let off = local - self.local[at] as usize;
        (off < (self.end(at) - self.start[at]) as usize).then(|| self.start[at] as usize + off)
    }

    /// Each run in id order: its first id, its side and its rows there.
    pub(super) fn runs(&self) -> impl Iterator<Item = (usize, bool, Range<usize>)> + '_ {
        (0..self.start.len()).map(|at| {
            let local = self.local[at] as usize;
            (self.start[at] as usize, self.layer[at], local..local + (self.end(at) - self.start[at]) as usize)
        })
    }

    /// The rows of `0..rows` on the base that no id stands for.
    pub(super) fn gaps(&self, rows: usize) -> Vec<Range<usize>> {
        let (mut gaps, mut next) = (Vec::new(), 0);
        for &at in &self.by_side[0] {
            let local = self.local[at as usize] as usize;
            if local > next { gaps.push(next..local) }
            next = local + (self.end(at as usize) - self.start[at as usize]) as usize;
        }
        if rows > next { gaps.push(next..rows) }
        gaps
    }
}

/// Where a key goes among the base's: on a base key, or before one.
pub(super) enum Place { On(usize), Before(usize) }

/// A dictionary of both sides, its keys in one order: names or terms.
pub(super) struct Dict {
    pub(super) ids: Segments,
    /// Each layer key's id, `NONE` for none.
    layer: Vec<u32>,
    /// The layer key an id the base also holds stands for.
    twins: FxHashMap<u32, u32>,
}

impl Dict {
    /// The base's `rows` keys but `dead`, ascending, and the layer's, each placed among them.
    pub(super) fn merged(rows: usize, placed: Vec<Place>, dead: &[usize]) -> Self {
        let mut cuts: Vec<(usize, u8, usize)> = dead.iter().map(|&row| (row, 1, row)).collect();
        let (mut on, keys) = (Vec::new(), placed.len());
        for (key, place) in placed.into_iter().enumerate() {
            match place {
                Place::On(row) => on.push((row, key)),
                Place::Before(row) => cuts.push((row, 0, key)),
            }
        }
        cuts.sort_unstable();
        let (mut ids, mut next) = (Segments::default(), 0);
        let mut layer = vec![NONE; keys];
        for (at, what, key) in cuts {
            if at > next {
                ids.push(false, next, at - next);
                next = at;
            }
            if what == 0 {
                layer[key] = ids.total;
                ids.push(true, key, 1);
            } else if !on.iter().any(|&(row, _)| row == at) {
                next = next.max(at + 1);
            }
        }
        ids.push(false, next, rows.saturating_sub(next));
        let ids = ids.done();
        let mut twins = FxHashMap::default();
        for (row, key) in on {
            if let Some(id) = ids.global(false, row) {
                layer[key] = id as u32;
                twins.insert(id as u32, key as u32);
            }
        }
        Dict { ids, layer, twins }
    }

    pub(super) fn global(&self, layer: bool, local: usize) -> Option<usize> {
        if layer { self.layer.get(local).copied().filter(|&id| id != NONE).map(|id| id as usize) } else { self.ids.global(false, local) }
    }

    /// Every key id `id` stands for, on each side.
    pub(super) fn sides(&self, id: usize) -> Vec<(bool, usize)> {
        let mut held: Vec<(bool, usize)> = self.ids.local(id).into_iter().collect();
        held.extend(self.twins.get(&(id as u32)).map(|&key| (true, key as usize)));
        held
    }
}

/// Where each of `keys`, in order, goes among the base's `rows` keys, `base(row)` each, ordered by `order`.
pub(super) fn placed<'a>(rows: usize, base: impl Fn(usize) -> Option<&'a str>, keys: impl Iterator<Item = Option<&'a str>>, order: fn(&str, &str) -> Ordering) -> Option<Vec<Place>> {
    keys.map(|key| {
        let key = key?;
        let failed = std::cell::Cell::new(false);
        let at = partition(rows, |row| base(row).map_or_else(|| { failed.set(true); false }, |held| order(held, key) == Ordering::Less));
        if failed.get() { return None }
        Some(if at < rows && base(at)? == key { Place::On(at) } else { Place::Before(at) })
    }).collect()
}

/// The rows `base` and `layer` in file order, as one run in file order: the base's rows of a file in `masked` are
/// left out, and the layer's of a file go where the file falls among the base's.
pub(super) fn in_file_order<'a>(ids: &mut Segments, base: Range<usize>, layer: Range<usize>, base_file: impl Fn(usize) -> Option<&'a str>, layer_file: impl Fn(usize) -> Option<&'a str>, masked: &[&str]) -> Option<()> {
    let first = |file: &str, past: bool| {
        let rows = base.len();
        base.start + partition(rows, |at| base_file(base.start + at).is_some_and(|held| {
            let order = crate::order::code_unit(held, file);
            order == Ordering::Less || past && order == Ordering::Equal
        }))
    };
    let mut cuts: Vec<(usize, u8, usize, usize)> = masked.iter().map(|file| (first(file, false), 1, 0, first(file, true))).filter(|cut| cut.0 < cut.3).collect();
    let mut row = layer.start;
    while row < layer.end {
        let file = layer_file(row)?;
        let mut end = row + 1;
        while end < layer.end && layer_file(end)? == file { end += 1 }
        cuts.push((first(file, false), 0, row, end));
        row = end;
    }
    cuts.sort_unstable();
    let mut next = base.start;
    for (at, what, from, to) in cuts {
        if at > next {
            ids.push(false, next, at - next);
            next = at;
        }
        if what == 0 { ids.push(true, from, to - from) } else { next = next.max(to) }
    }
    ids.push(false, next, base.end.saturating_sub(next));
    Some(())
}
