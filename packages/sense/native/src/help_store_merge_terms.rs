//! The end of a merge (`help_store_merge.rs`): the names, the terms and the
//! files counted again off the rows that stand, and the segment written as
//! `body_of` writes one (`help_store_body.rs`).

// compass: variance-authority.report.agent-surface

use rustc_hash::FxHashMap;

use crate::help_search::{joined, postings, Runs};
use crate::help_store::{FORMAT, NONE, VERSION};
use crate::help_store_body::Body;
use crate::help_store_merge_rows::{Merged, Side, Uses, PUB_AT};
use crate::order::code_unit;
use crate::segment::{u32s, u8s, Column};
use crate::stored::U32s;

/// The five postings a term holds, by the rows they name.
const POSTED: [(&str, &str, Kind); 5] = [
    ("terms.nameOff", "terms.name", Kind::Name), ("terms.pubOff", "terms.pub", Kind::Entry), ("terms.expOff", "terms.exp", Kind::Export),
    ("terms.pubSigOff", "terms.pubSig", Kind::Entry), ("terms.expSigOff", "terms.expSig", Kind::Export),
];

#[derive(Clone, Copy)]
enum Kind { Name, Entry, Export }

impl Merged<'_, '_> {
    /// A merged string id's text.
    fn text(&self, id: u32) -> &str {
        let count = self.base.stored.string_count() as u32;
        if id < count { self.base.text(id) } else { self.layer.added[(id - count) as usize] }
    }

    /// The segment: `uses` are the sites, the reads through `default` and the whole openings' uses, in that order,
    /// `sites` and `defaults` the offsets of the first two by entry, and `doc_lower` each entry's lowered doc.
    pub(crate) fn finished(mut self, mut uses: Uses, sites: Vec<u32>, defaults: Vec<u32>, doc_lower: Runs) -> Result<Vec<u8>, String> {
        let sites_end = *sites.last().unwrap_or(&0) as usize;
        let deep = self.deep_columns(&mut uses);
        let named = |side: &Side, of: &U32s, row: u32| side.id(side.names_name.at(of.at(row as usize) as usize));
        let entry_names: Vec<u32> = self.entries.iter().map(|&(layer, row)| named(self.side(layer), &self.side(layer).pub_name, row)).collect();
        let export_names: Vec<u32> = self.exports.iter().map(|&(layer, row)| named(self.side(layer), &self.side(layer).exp_name, row)).collect();
        let mut names: Vec<u32> = entry_names.iter().chain(&export_names).copied().collect();
        names.sort_unstable();
        names.dedup();
        names.sort_by(|&a, &b| code_unit(self.text(a), self.text(b)));
        let place: FxHashMap<u32, u32> = names.iter().enumerate().map(|(at, &id)| (id, at as u32)).collect();
        let pub_name: Vec<u32> = entry_names.iter().map(|id| place[id]).collect();
        let exp_name: Vec<u32> = export_names.iter().map(|id| place[id]).collect();
        let (mut name_pub, mut name_exp) = (vec![Vec::new(); names.len()], vec![Vec::new(); names.len()]);
        for (row, &name) in pub_name.iter().enumerate() { name_pub[name as usize].push(row as u32) }
        for (row, &name) in exp_name.iter().enumerate() { name_exp[name as usize].push(row as u32) }

        // Where each side's rows and names went.
        let mut maps: [[Vec<u32>; 3]; 2] = [self.base, self.layer].map(|side| {
            let name = (0..side.names_name.len()).map(|at| place.get(&side.id(side.names_name.at(at))).copied().unwrap_or(NONE)).collect();
            [name, vec![NONE; side.pub_name.len()], vec![NONE; side.exp_name.len()]]
        });
        for (row, &(layer, at)) in self.entries.iter().enumerate() { maps[usize::from(layer)][1][at as usize] = row as u32 }
        for (row, &(layer, at)) in self.exports.iter().enumerate() { maps[usize::from(layer)][2][at as usize] = row as u32 }
        let terms = self.terms(&maps)?;

        let mut files: Vec<u32> = self.pub_cols[PUB_AT].iter().chain(&uses.at()[..sites_end]).chain(&self.exp_cols[0]).copied().collect();
        files.sort_unstable();
        files.dedup();
        files.sort_by(|&a, &b| self.text(a).as_bytes().cmp(self.text(b).as_bytes()));

        let (mut strings_off, mut strings_blob) = (self.base.stored.u32s("strings.off")?.iter().collect::<Vec<u32>>(), self.base.stored.u8s("strings.blob")?.to_vec());
        for added in &self.layer.added {
            strings_blob.extend_from_slice(added.as_bytes());
            strings_off.push(strings_blob.len() as u32);
        }
        let lists = |lists: &[Vec<u32>]| postings(&lists.iter().map(Vec::as_slice).collect::<Vec<_>>());
        let unreadable = self.layer.stored.u32s("unreadable")?.iter().map(|id| self.layer.id(id)).collect();

        let held = |name: &str| self.layer.stored.copied(|column| column == name);
        let mut columns: Vec<Column> = held(crate::publication_inputs::COLUMN).into_iter().chain(held(crate::publication_inputs::SOURCE)).collect();
        columns.extend(Body {
            strings: (strings_off, strings_blob),
            files,
            names_lower: joined(names.iter().map(|&id| self.text(id).to_lowercase()), "\0"),
            names,
            names_pub: lists(&name_pub),
            names_exp: lists(&name_exp),
            pub_name,
            entries: std::mem::take(&mut self.pub_cols),
            sites_off: sites,
            td_off: defaults,
            doc_lower: doc_lower.done(),
            exp_name,
            exports: std::mem::take(&mut self.exp_cols),
            exp_kind: std::mem::take(&mut self.exp_kind),
            exp_doc_lower: std::mem::replace(&mut self.exp_doc_lower, Runs::new("\0", 0)).done(),
            exp_type: std::mem::take(&mut self.exp_type),
            uses: uses.columns(),
            pkg_name: std::mem::take(&mut self.pkg_name),
            pkg_entry: std::mem::take(&mut self.pkg_entry),
            pkg_open_off: std::mem::take(&mut self.pkg_open_off),
            openings: [
                std::mem::take(&mut self.open_subpath), std::mem::take(&mut self.open_source),
                std::mem::take(&mut self.open_entry_off), std::mem::take(&mut self.open_whole_off),
            ],
            deep,
            unreadable,
            terms,
        }.columns());
        Ok(crate::segment::encode_as(FORMAT, VERSION, columns))
    }

    /// The terms of both sides in byte order, each with the rows that stand: a term no standing row holds is dropped.
    fn terms(&self, maps: &[[Vec<u32>; 3]; 2]) -> Result<Vec<Column>, String> {
        let held = [read_terms(self.base)?, read_terms(self.layer)?];
        let (mut texts, mut lists): (Vec<&str>, [Vec<Vec<u32>>; 5]) = (Vec::new(), Default::default());
        let (mut at, mut other) = (0, 0);
        while at < held[0].0.len() || other < held[1].0.len() {
            let (a, b) = (held[0].0.get(at), held[1].0.get(other));
            let order = match (a, b) { (Some(a), Some(b)) => a.as_bytes().cmp(b.as_bytes()), (Some(_), None) => std::cmp::Ordering::Less, _ => std::cmp::Ordering::Greater };
            let which = [order.is_le().then_some(at), order.is_ge().then_some(other)];
            let mut found: [Vec<u32>; 5] = Default::default();
            for (side, term) in which.into_iter().enumerate().filter_map(|(side, term)| term.map(|term| (side, term))) {
                for (kind, (_, _, of)) in POSTED.iter().enumerate() {
                    let (off, rows) = &held[side].1[kind];
                    let map = &maps[side][*of as usize];
                    found[kind].extend((off.at(term) as usize..off.at(term + 1) as usize).map(|row| map[rows.at(row) as usize]).filter(|&row| row != NONE));
                }
            }
            if found.iter().any(|rows| !rows.is_empty()) {
                texts.push(if order.is_le() { a.copied().unwrap_or_default() } else { b.copied().unwrap_or_default() });
                for (kind, mut rows) in found.into_iter().enumerate() {
                    rows.sort_unstable();
                    rows.dedup();
                    lists[kind].push(rows);
                }
            }
            if order.is_le() { at += 1 }
            if order.is_ge() { other += 1 }
        }
        let (off, blob) = joined(&texts, "");
        let mut columns = vec![u32s("terms.off", off), u8s("terms.blob", blob)];
        for ((off_name, rows_name, _), lists) in POSTED.iter().zip(lists) {
            let (off, rows) = postings(&lists.iter().map(Vec::as_slice).collect::<Vec<_>>());
            columns.push(crate::segment::column((*off_name).to_owned(), 4, off.iter().flat_map(|value| value.to_le_bytes()).collect()));
            columns.push(crate::segment::column((*rows_name).to_owned(), 4, rows.iter().flat_map(|value| value.to_le_bytes()).collect()));
        }
        Ok(columns)
    }
}

/// A side's terms, and the five postings of each.
type Terms<'s> = (Vec<&'s str>, Vec<(U32s<'s>, U32s<'s>)>);

fn read_terms<'s>(side: &Side<'s>) -> Result<Terms<'s>, String> {
    let (off, blob) = (side.stored.u32s("terms.off")?, side.stored.u8s("terms.blob")?);
    let terms = (0..off.len().saturating_sub(1)).map(|at| std::str::from_utf8(&blob[off.at(at) as usize..off.at(at + 1) as usize]).map_err(|_| "a term that is not UTF-8".to_owned())).collect::<Result<_, _>>()?;
    let posted = POSTED.iter().map(|(off, rows, _)| Ok((side.stored.u32s(off)?, side.stored.u32s(rows)?))).collect::<Result<_, String>>()?;
    Ok((terms, posted))
}
