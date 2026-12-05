//! The questions' layer: what a publish over a cold store writes when only a
//! few owners moved (`help_store_owners.rs`). It holds every owner whose digest
//! differs from the base's, encoded as a store of its own by the same writer
//! (`body_of`), and says which of the base's owners it replaces or removes. It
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

use rustc_hash::FxHashMap;

use crate::help_search::joined;
use crate::help_store::{DeepRef, EntryRef, OpeningRef, PackageRef, StoreRef, UseRef, NONE};
use crate::help_store_encode::body_of;
use crate::help_store_owners::Owners;
use crate::help_usage::NamedExport;
use crate::segment::{u32s, u8s, Column};
use crate::stored::Stored;

/// The columns of the layer of `input` and `exported`, whose owners are `owners`, over the cold store `base`, whose
/// owners are `under`.
pub(crate) fn layer_over<'a>(input: &'a StoreRef<'a>, exported: &'a [NamedExport], owners: &Owners<'a>, base: &Stored, under: &Owners) -> Vec<Column> {
    let pooled: FxHashMap<&str, u32> = (0..base.string_count() as u32).map(|id| (base.text(id), id)).collect();
    let in_base = |text: &str| pooled.get(text).copied();

    let held: FxHashMap<&str, _> = under.packages.iter().map(|(name, digest)| (*name, digest)).collect();
    let now: HashSet<&str> = owners.packages.iter().map(|(name, _)| *name).collect();
    let replaced: HashSet<&str> = owners.packages.iter().filter(|(name, digest)| held.get(name) != Some(&digest)).map(|(name, _)| *name).collect();
    let mut masked_packages: Vec<u32> = under.packages.iter().filter(|(name, _)| replaced.contains(name) || !now.contains(name)).filter_map(|(name, _)| in_base(name)).collect();
    masked_packages.sort_unstable();

    let edited: HashSet<&str> = owners.files.iter().filter(|(file, digest)| under.files.get(*file) != Some(digest)).map(|(file, _)| *file).collect();
    let mut masked_files: Vec<u32> = edited.iter().copied().chain(under.files.keys().copied().filter(|file| !owners.files.contains_key(file))).filter_map(in_base).collect();
    masked_files.sort_unstable();

    let mut packages: Vec<PackageRef<'a>> = Vec::new();
    let mut stub = Vec::new();
    input.packages.each(&mut |run| {
        for owner in run {
            let whole = replaced.contains(owner.name);
            let written = |held: &[UseRef<'a>]| -> Vec<UseRef<'a>> { held.iter().filter(|site| edited.contains(site.at)).cloned().collect() };
            let openings: Vec<OpeningRef<'a>> = owner.openings.iter().filter_map(|opening| {
                let entries: Vec<EntryRef<'a>> = opening.entries.iter()
                    .map(|entry| EntryRef { sites: written(&entry.sites), through_default: written(&entry.through_default), ..entry.clone() })
                    .filter(|entry| whole || !entry.sites.is_empty() || !entry.through_default.is_empty())
                    .collect();
                let held = OpeningRef { entries, whole: written(&opening.whole), ..opening.clone() };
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
    let based = off.windows(2).map(|at| std::str::from_utf8(&blob[at[0] as usize..at[1] as usize]).ok().and_then(in_base).unwrap_or(NONE)).collect();
    let (order_off, order) = joined(owners.packages.iter().map(|(name, _)| name), "");
    columns.extend([
        u32s("layer.base", based), u8s("layer.stub", stub), u32s("layer.packages", masked_packages), u32s("layer.files", masked_files),
        u32s("layer.orderOff", order_off), u8s("layer.order", order),
    ]);
    columns
}
