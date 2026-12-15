//! A base and its layer (`help_store_layer.rs`) written as one store, for a
//! reader that opens one segment (the TypeScript reader): the rows a
//! cold store of the same tree would hold, in the orders it would hold them,
//! so every reader of the rows answers as it would over that store.
//!
//! The base's rows of a package or a file the layer replaces or removes are
//! dropped, the layer's are taken in their place, and the rows each owner holds
//! are put back where a cold store puts them: packages in the order the layer
//! lists, an opening's entries as each side wrote them, and uses, exports and
//! deep imports by their file in code units, then in reading order. Names,
//! terms and the files list are counted again off the rows that stand. Strings
//! keep the base's ids, and those the base lacks follow them.

// compass: variance-authority.report.agent-surface

use std::ops::Range;

use rustc_hash::FxHashMap;

use crate::help_search::Runs;
use crate::help_store::{FORMAT, VERSION};
use crate::help_store_merge_rows::{in_file_order, Merged, Side, Uses};
use crate::stored::Stored;

/// The rows `rows` with the layer `layer` over them, as one segment a reader opens as it opens cold rows.
#[napi_derive::napi(catch_unwind)]
pub fn merged_help_rows(rows: napi::bindgen_prelude::Buffer, layer: napi::bindgen_prelude::Buffer) -> napi::Result<napi::bindgen_prelude::Buffer> {
    merged(&rows, &layer).map(Into::into).map_err(napi::Error::from_reason)
}

/// The rows of the base `base` with the layer `layer` over it, as one segment.
pub(crate) fn merged(base: &[u8], layer: &[u8]) -> Result<Vec<u8>, String> {
    let base = Side::open(Stored::open_as(base, FORMAT, VERSION)?, None)?;
    let layer = Side::open(Stored::open_as(layer, FORMAT, VERSION)?, Some(&base))?;
    let mut masked = vec![false; base.stored.string_count()];
    for id in layer.stored.u32s("layer.files")?.iter() { if let Some(held) = masked.get_mut(id as usize) { *held = true } }
    let replaced: std::collections::HashSet<u32> = layer.stored.u32s("layer.packages")?.iter().collect();
    let live = |side: &Side, file: u32| side.layer || !masked.get(file as usize).copied().unwrap_or(false);

    // Each package where the order puts it: the layer's when it replaces the base's.
    let (order_off, order) = (layer.stored.u32s("layer.orderOff")?, layer.stored.u8s("layer.order")?);
    let stub = layer.stored.u8s("layer.stub")?;
    let mut own: FxHashMap<&str, (&Side, usize)> = FxHashMap::default();
    for at in 0..base.pkg_name.len() {
        if !replaced.contains(&base.pkg_name.at(at)) { own.insert(base.text(base.pkg_name.at(at)), (&base, at)); }
    }
    for at in 0..layer.pkg_name.len() {
        if stub.get(at) == Some(&0) { own.insert(layer.text(layer.pkg_name.at(at)), (&layer, at)); }
    }
    let order: Vec<(&Side, usize)> = (0..order_off.len().saturating_sub(1)).map(|at| {
        let name = order.get(order_off.at(at) as usize..order_off.at(at + 1) as usize).and_then(|name| std::str::from_utf8(name).ok()).ok_or("a layer order that is not names")?;
        own.get(name).copied().ok_or_else(|| format!("a layer that orders {name}, which neither side holds"))
    }).collect::<Result<_, String>>()?;

    // Where the other side holds the same opening or entry: the layer's stubs, and the base's replaced packages.
    let layer_keys = layer.keys(|_| true);
    let base_keys = base.keys(|at| replaced.contains(&base.pkg_name.at(at)));
    let mut out = Merged::new(&base, &layer);
    let (mut sites, mut td, mut whole) = (Uses::default(), Uses::default(), Uses::default());
    let (mut sites_off, mut td_off) = (vec![0u32], vec![0u32]);
    let mut doc_lower = Runs::new("\0", 0);
    for (side, package) in order {
        let other = if side.layer { (&base, &base_keys) } else { (&layer, &layer_keys) };
        let name = side.text(side.pkg_name.at(package));
        out.pkg_name.push(side.id(side.pkg_name.at(package)));
        out.pkg_entry.push(side.pkg_entry[package]);
        for opening in side.pkg_open_off.range(package) {
            let subpath = side.text(side.open_subpath.at(opening));
            let there = other.1.openings.get(&(name, subpath)).copied();
            out.open_subpath.push(side.id(side.open_subpath.at(opening)));
            out.open_source.push(side.id(side.open_source.at(opening)));
            let entries = side.open_entry_off.range(opening);
            out.open_entry_off.push(out.open_entry_off.last().copied().unwrap_or(0) + entries.len() as u32);
            let ranged = |row: Option<usize>, off: &crate::stored::U32s, of: &Side| row.map_or(0..0, |row| of.run(off, row));
            by_file(&mut whole, (side, side.run(&side.open_whole_off, opening)), (other.0, ranged(there, &other.0.open_whole_off, other.0)), &live);
            out.open_whole_off.push(whole.len());
            for row in entries {
                let there = other.1.entries.get(&(name, subpath, side.name_of(row))).copied();
                out.entry(side, row, &mut doc_lower);
                by_file(&mut sites, (side, side.run(&side.pub_sites_off, row)), (other.0, ranged(there, &other.0.pub_sites_off, other.0)), &live);
                sites_off.push(sites.len());
                by_file(&mut td, (side, side.run(&side.pub_td_off, row)), (other.0, ranged(there, &other.0.pub_td_off, other.0)), &live);
                td_off.push(td.len());
            }
        }
        out.pkg_open_off.push(out.open_subpath.len() as u32);
    }
    out.exports(&live);
    out.deep(&live);
    td_off.iter_mut().for_each(|off| *off += sites.len());
    let before_whole = sites.len() + td.len();
    out.open_whole_off.iter_mut().for_each(|off| *off += before_whole);
    let mut uses = sites;
    uses.append(td);
    uses.append(whole);
    out.finished(uses, sites_off, td_off, doc_lower)
}

/// The uses in `ours` and `theirs`, each a run in file order, as one run in file order: a base's use of a file
/// the layer replaces is dropped.
fn by_file<'m, 's: 'm>(into: &mut Uses, ours: (&'m Side<'s>, Range<usize>), theirs: (&'m Side<'s>, Range<usize>), live: &dyn Fn(&Side, u32) -> bool) {
    let held = |(side, rows): (&'m Side<'s>, Range<usize>)| rows.filter(move |&row| live(side, side.use_at.at(row))).map(move |row| (side, row));
    for (side, row) in in_file_order(held(ours), held(theirs), |side, row| side.text(side.use_at.at(row))) { into.push(side, row) }
}
