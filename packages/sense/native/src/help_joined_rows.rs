//! What a published entry's rows are joined into when they are read: who
//! imports it, how often, and the order its opening lists it in. No row holds
//! these, because each is counted across sites other files own; the TypeScript
//! reader's `store-joined.ts` counts them the same way.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;

use crate::stored::partition;

use super::Rows;

impl Rows {
    /// The opening entry `row` is published through, and that opening's package.
    pub(super) fn opening_of(&self, row: usize) -> Option<(usize, usize)> {
        let opening = self.column("open.entryOff");
        let parent = partition(opening.len(), |at| opening.at(at) as usize <= row).checked_sub(1)?;
        let packages = self.column("pkg.openOff");
        let package = partition(packages.len(), |at| packages.at(at) as usize <= parent).checked_sub(1)?;
        Some((parent, package))
    }

    /// How many places import entry `row` by its published path: its sites,
    /// those read through the module's `default` apart.
    pub(crate) fn uses(&self, row: usize) -> Option<usize> {
        Some(self.range("pub.sitesOff", row)?.len())
    }

    /// The other packages whose sites import entry `row`, each once, in the
    /// order its sites name them; its own package's reads are not among them.
    /// Joined here, off the rows each importing file owns, never stored.
    pub(crate) fn used_by(&self, row: usize) -> Option<Vec<&str>> {
        let (_, package) = self.opening_of(row)?;
        // A string lives once in the pool: the same id is the same package.
        let owner = self.number("pkg.name", package)?;
        let mut seen = HashSet::new();
        let mut found = Vec::new();
        for site in self.range("pub.sitesOff", row)? {
            let by = self.number("use.by", site)?;
            if by != owner && seen.insert(by) { found.push(self.text(by)?); }
        }
        Some(found)
    }

    /// Whether another package imports entry `row`: `used_by` short of naming them.
    #[cfg(feature = "standalone-cli")]
    pub(crate) fn used_elsewhere(&self, row: usize) -> Option<bool> {
        let (_, package) = self.opening_of(row)?;
        let owner = self.number("pkg.name", package)?;
        for site in self.range("pub.sitesOff", row)? {
            if self.number("use.by", site)? != owner { return Some(true) }
        }
        Some(false)
    }

    /// The entries of opening `row`, most used first: by how many other
    /// packages import them, then how often, then by name in code units.
    #[cfg(feature = "standalone-cli")]
    pub(crate) fn entries_of(&self, row: usize) -> Option<Vec<usize>> {
        let mut ranked = Vec::new();
        for entry in self.range("open.entryOff", row)? {
            ranked.push((self.used_by(entry)?.len(), self.uses(entry)?, self.number("pub.name", entry)?, entry));
        }
        ranked.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)).then(a.2.cmp(&b.2)));
        Some(ranked.into_iter().map(|(.., entry)| entry).collect())
    }
}
