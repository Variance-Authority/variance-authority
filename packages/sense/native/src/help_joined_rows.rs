//! What a published entry's rows are joined into when they are read: who
//! imports it, how often, and the order its opening lists it in. No row holds
//! these, because each is counted across sites other files own; the TypeScript
//! reader's `store-joined.ts` counts them the same way.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;

use super::Rows;

impl Rows {
    /// The other packages whose sites import entry `row`, each once, in the
    /// order its sites name them, its own package's reads not among them; and
    /// how many places import it by its published path: its sites, those read
    /// through the module's `default` apart. Joined here, off the rows each
    /// importing file owns, never stored, and both off one walk of its sites.
    pub(crate) fn used_by(&self, row: usize) -> Option<(Vec<&str>, usize)> {
        // A string lives once in the pool: the same id is the same package.
        let owner = self.owner_of(row)?;
        let sites = self.uses_of("pub.sitesOff", row)?;
        let mut seen = HashSet::new();
        let mut found = Vec::new();
        for &site in &sites {
            let by = self.number("use.by", site)?;
            if by != owner && seen.insert(by) { found.push(self.text(by)?); }
        }
        Some((found, sites.len()))
    }

    /// The entries of opening `row`, most used first: by how many other
    /// packages import them, then how often, then by name in code units.
    #[cfg(feature = "standalone-cli")]
    pub(crate) fn entries_of(&self, row: usize) -> Option<Vec<usize>> {
        let mut ranked = Vec::new();
        for entry in self.range("open.entryOff", row)? {
            let (by, uses) = self.used_by(entry)?;
            ranked.push((by.len(), uses, self.number("pub.name", entry)?, entry));
        }
        ranked.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)).then(a.2.cmp(&b.2)));
        Some(ranked.into_iter().map(|(.., entry)| entry).collect())
    }
}

#[cfg(test)]
#[path = "help_joined_rows_tests.rs"]
mod tests;
