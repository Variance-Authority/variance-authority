//! The questions' layer: what an update writes over a cold store when only a
//! few files moved (`help_update.rs`). It holds the packages and the files its
//! [`Scope`] names, encoded as a store of their own by the same writer
//! (`body_of`), and says which of the base's rows they replace or remove. It
//! is always taken against the base, never against the layer before it, so a
//! store is at most a base and one layer. A reader looks each row up in the
//! layer first, then in the base (`help_layered_rows.rs`); the two are merged
//! into one segment only for the TypeScript reader (`help_store_merge.rs`).
//!
//! An unchanged package an edited file imports appears in the layer as a stub:
//! its openings and the entries the file's uses land on, flagged so the merge
//! takes its uses and leaves its declarations to the base.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;

use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

use crate::help_search::joined;
use crate::help_store::{DeepRef, EntryRef, OpeningRef, PackageRef, StoreRef, UseRef, NONE};
use crate::help_store_encode::body_of;
use crate::help_usage::NamedExport;
use crate::segment::{u32s, u8s, Column};
use crate::stored::Stored;

/// What a layer replaces of the base under it.
pub(crate) struct Scope<'s> {
    /// The packages the layer writes whole; any other it holds is a stub.
    pub(crate) replaced: HashSet<&'s str>,
    /// The files whose uses, exports and requests the layer writes.
    pub(crate) edited: HashSet<&'s str>,
    /// The packages and the files whose rows in the base no longer answer.
    pub(crate) masked_packages: Vec<&'s str>,
    pub(crate) masked_files: Vec<&'s str>,
    /// Every package of the generation, in its order.
    pub(crate) order: Vec<&'s str>,
}

/// The columns of the layer over `base` that writes what `scope` names of `input` and `exported`.
pub(crate) fn written<'a>(input: &'a StoreRef<'a>, exported: &'a [NamedExport], scope: Scope, base: &Stored) -> Vec<Column> {
    let Scope { replaced, edited, masked_packages, masked_files, order } = scope;
    let mut packages: Vec<PackageRef<'a>> = Vec::new();
    let mut stub = Vec::new();
    input.packages.each(&mut |run| {
        for owner in run {
            let whole = replaced.contains(owner.name);
            let moved = |held: &[UseRef<'a>]| -> Vec<UseRef<'a>> { held.iter().filter(|site| edited.contains(site.at)).cloned().collect() };
            let openings: Vec<OpeningRef<'a>> = owner.openings.iter().filter_map(|opening| {
                let entries: Vec<EntryRef<'a>> = opening.entries.iter()
                    .map(|entry| EntryRef { sites: moved(&entry.sites), through_default: moved(&entry.through_default), ..entry.clone() })
                    .filter(|entry| whole || !entry.sites.is_empty() || !entry.through_default.is_empty())
                    .collect();
                let held = OpeningRef { entries, whole: moved(&opening.whole), ..opening.clone() };
                (whole || !held.entries.is_empty() || !held.whole.is_empty()).then_some(held)
            }).collect();
            if whole || !openings.is_empty() {
                packages.push(PackageRef { openings, ..owner.clone() });
                stub.push(u8::from(!whole));
            }
        }
    });
    let deep = input.deep.each_ref().map(|held| held.iter().filter(|deep| edited.contains(deep.at)).cloned().collect::<Vec<DeepRef>>());
    let exported: Vec<NamedExport> = exported.iter().filter(|named| edited.contains(named.at.as_str())).cloned().collect();
    let layer = StoreRef { packages: &packages, deep, unreadable: input.unreadable };
    let mut columns = body_of(&layer, &exported);

    let [off, blob] = ["strings.off", "strings.blob"].map(|name| columns.iter().find(|column| column.name() == name).map(Column::bytes).unwrap_or_default());
    let off: Vec<u32> = off.chunks_exact(4).map(|at| u32::from_le_bytes([at[0], at[1], at[2], at[3]])).collect();
    let texts: Vec<Option<&str>> = off.windows(2).map(|at| std::str::from_utf8(&blob[at[0] as usize..at[1] as usize]).ok()).collect();
    // The base keeps its strings in the order it met them, so the few this layer names are found in one pass.
    let sought: FxHashSet<&str> = texts.iter().flatten().chain(&masked_packages).chain(&masked_files).copied().collect();
    let in_base: FxHashMap<&str, u32> = (0..base.string_count() as u32).into_par_iter().filter(|&id| sought.contains(base.text(id))).map(|id| (base.text(id), id)).collect::<Vec<_>>().into_iter().collect();
    let based = texts.iter().map(|text| text.and_then(|text| in_base.get(text).copied()).unwrap_or(NONE)).collect();
    let [masked_packages, masked_files] = [masked_packages, masked_files].map(|names| {
        let mut ids: Vec<u32> = names.iter().filter_map(|name| in_base.get(name).copied()).collect();
        ids.sort_unstable();
        ids
    });
    let (order_off, order) = joined(order.iter(), "");
    columns.extend([
        u32s("layer.base", based), u8s("layer.stub", stub), u32s("layer.packages", masked_packages), u32s("layer.files", masked_files),
        u32s("layer.orderOff", order_off), u8s("layer.order", order),
    ]);
    columns
}
