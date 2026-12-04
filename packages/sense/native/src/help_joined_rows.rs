//! What a published entry's rows are joined into when they are read: who
//! imports it, how often, and the order its opening lists it in. No row holds
//! these, because each is counted across sites other files own. Every reader
//! takes them from here: the questions through [`Rows::used_by`] and
//! [`Rows::entries_of`], and the TypeScript value through
//! [`joined_help_rows`], over the one segment it reads.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;

use napi::bindgen_prelude::{Buffer, Uint32Array};

use super::Rows;

impl Rows {
    /// The pooled names of the other packages whose sites import entry `row`,
    /// each once, in the order its sites name them, its own package's reads
    /// not among them; and how many places import it by its published path:
    /// its sites, those read through the module's `default` apart. Joined
    /// here, off the rows each importing file owns, never stored, and both off
    /// one walk of its sites.
    fn importers(&self, row: usize) -> Option<(Vec<u32>, usize)> {
        // A string lives once in the pool: the same id is the same package.
        let owner = self.owner_of(row)?;
        let sites = self.uses_of("pub.sitesOff", row)?;
        let mut seen = HashSet::new();
        let mut found = Vec::new();
        for &site in &sites {
            let by = self.number("use.by", site)?;
            if by != owner && seen.insert(by) { found.push(by); }
        }
        Some((found, sites.len()))
    }

    /// [`Rows::importers`], the packages spelled.
    pub(crate) fn used_by(&self, row: usize) -> Option<(Vec<&str>, usize)> {
        let (by, uses) = self.importers(row)?;
        Some((by.into_iter().map(|id| self.text(id)).collect::<Option<_>>()?, uses))
    }

    /// The entries of opening `row`, most used first: by how many other
    /// packages import them, then how often, then by name in code units.
    #[cfg(feature = "standalone-cli")]
    pub(crate) fn entries_of(&self, row: usize) -> Option<Vec<usize>> {
        self.ranked(row, |entry| self.importers(entry).map(|(by, uses)| (by.len(), uses)))
    }

    /// The entries of opening `row` in the order [`Rows::entries_of`] names, each entry's audience and imports
    /// read off `figures`.
    fn ranked(&self, row: usize, figures: impl Fn(usize) -> Option<(usize, usize)>) -> Option<Vec<usize>> {
        let mut ranked = Vec::new();
        for entry in self.range("open.entryOff", row)? {
            let (by, uses) = figures(entry)?;
            ranked.push((by, uses, self.number("pub.name", entry)?, entry));
        }
        ranked.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)).then(a.2.cmp(&b.2)));
        Some(ranked.into_iter().map(|(.., entry)| entry).collect())
    }
}

/// The figures of one segment's entries, as columns over its rows.
#[napi_derive::napi(object)]
pub struct JoinedHelpRows {
    /// Where each entry's run of `usedBy` starts, one past the last entry's end closing it.
    pub used_by_off: Uint32Array,
    /// The pooled names of the other packages that import each entry, in the order [`Rows::used_by`] names them.
    pub used_by: Uint32Array,
    /// How many places import each entry by its published path.
    pub uses: Uint32Array,
    /// Each opening's entries, cut by `open.entryOff`, in the order [`Rows::entries_of`] ranks them.
    pub ranked: Uint32Array,
}

/// The figures joined over the one segment `rows`: a merged or a cold store, never one read through a layer.
#[napi_derive::napi(catch_unwind)]
pub fn joined_help_rows(rows: Buffer) -> napi::Result<JoinedHelpRows> {
    joined(&rows).ok_or_else(|| napi::Error::from_reason("not the rows of a questions store of this version"))
}

fn joined(bytes: &[u8]) -> Option<JoinedHelpRows> {
    let rows = Rows::columns(
        &mut std::io::Cursor::new(bytes),
        [
            ("strings.blob", 1), ("strings.off", 4), ("pkg.name", 4), ("pkg.openOff", 4),
            ("open.entryOff", 4), ("pub.name", 4), ("pub.sitesOff", 4), ("use.by", 4),
        ],
    )?;
    let figures = figures(&rows)?;
    Some(JoinedHelpRows {
        used_by_off: figures.used_by_off.into(), used_by: figures.used_by.into(), uses: figures.uses.into(), ranked: figures.ranked.into(),
    })
}

/// [`JoinedHelpRows`]' columns, before they cross to JavaScript.
#[derive(Debug, PartialEq)]
struct Figures {
    used_by_off: Vec<u32>,
    used_by: Vec<u32>,
    uses: Vec<u32>,
    ranked: Vec<u32>,
}

/// The figures of every entry of `rows`, each entry's sites walked once.
fn figures(rows: &Rows) -> Option<Figures> {
    let entries = rows.count("pub.name")?;
    let mut held = Figures { used_by_off: Vec::with_capacity(entries + 1), used_by: Vec::new(), uses: Vec::with_capacity(entries), ranked: Vec::with_capacity(entries) };
    held.used_by_off.push(0);
    let mut audience = Vec::with_capacity(entries);
    for row in 0..entries {
        let (by, sites) = rows.importers(row)?;
        audience.push(by.len());
        held.used_by.extend(by);
        held.used_by_off.push(u32::try_from(held.used_by.len()).ok()?);
        held.uses.push(u32::try_from(sites).ok()?);
    }
    for opening in 0..rows.count("open.entryOff")? {
        let order = rows.ranked(opening, |entry| Some((*audience.get(entry)?, *held.uses.get(entry)? as usize)))?;
        for entry in order { held.ranked.push(u32::try_from(entry).ok()?); }
    }
    Some(held)
}

#[cfg(test)]
#[path = "help_joined_rows_tests.rs"]
mod tests;
