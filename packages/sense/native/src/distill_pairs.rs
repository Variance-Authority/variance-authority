//! What a scope loaded for nothing, summed by the two packages it crossed
//! between: the package of the import that owns a module (`distill_own.rs`),
//! and the first other package every way from that import to the module enters.
//!
//! The import itself need not cross. A package's own index that nothing used
//! owns all that its files bring in, so the crossing is looked for behind it,
//! at the file that makes it, and not at the import's two ends.

use std::collections::HashMap;

use napi_derive::napi;

use crate::distill_read::Paths;
use crate::order::code_unit;
use crate::package_owners::{packages_above, Ownership};

/// Each path's package, by path id.
pub(crate) struct Packages {
    of: Vec<u32>,
    owners: Ownership,
}

impl Packages {
    /// The packages the code map beside the index at `index` read; failing that, the manifests
    /// above every file in `paths`, read once from the checkout at `root`.
    pub fn read(root: &str, index: &str, paths: &Paths) -> Packages {
        let names = || (0..paths.len() as u32).map(|id| paths.name(id));
        let owners = crate::orient_map_state::packages(index).unwrap_or_else(|| packages_above(root, names()));
        let owners = Ownership::of(owners);
        Packages { of: names().map(|name| owners.owner(name)).collect(), owners }
    }

    /// The package of a path, `NO_OWNER` when no manifest is above it.
    pub fn of(&self, path: u32) -> u32 {
        self.of[path as usize]
    }
}

/// Where the packages are read: the checkout, and its source index.
#[napi(object)]
pub struct DistillCheckout {
    pub root: String,
    pub index: String,
}

/// Two packages, by the lines the first brought in from the second on for nothing, heaviest first.
#[napi(object)]
pub struct DistillPair {
    /// The packages' directories, `''` at the root.
    pub importer: String,
    pub imported: String,
    pub lines: f64,
    /// How many test files loaded some of them.
    pub files: u32,
    /// The import that owns the most of them.
    pub heaviest_importer: String,
    pub heaviest_imported: String,
    pub heaviest_lazy: bool,
    pub heaviest_lines: f64,
}

#[derive(Default)]
struct Pair {
    lines: u64,
    files: Vec<u32>,
    by: HashMap<(u32, u32), (bool, u64)>,
}

/// The pairs of a scope, gathered one test file after another.
#[derive(Default)]
pub(crate) struct Pairs(HashMap<(u32, u32), Pair>);

impl Pairs {
    /// `lines` of one module `file` loaded, owned by `import` and crossing between `pair`.
    pub fn add(&mut self, pair: (u32, u32), file: u32, import: (u32, u32), lazy: bool, lines: u64) {
        let held = self.0.entry(pair).or_default();
        held.lines += lines;
        if held.files.last() != Some(&file) {
            held.files.push(file);
        }
        held.by.entry(import).or_insert((lazy, 0)).1 += lines;
    }

    pub fn present(self, paths: &Paths, packages: &Packages) -> Vec<DistillPair> {
        let mut pairs: Vec<DistillPair> = self
            .0
            .into_iter()
            .map(|((from, to), mut pair)| {
                // Two suites may record one test file.
                pair.files.sort_unstable();
                pair.files.dedup();
                let (import, (lazy, most)) = pair
                    .by
                    .into_iter()
                    .min_by(|(a, (_, left)), (b, (_, right))| {
                        right.cmp(left)
                            .then_with(|| code_unit(paths.name(a.0), paths.name(b.0)))
                            .then_with(|| code_unit(paths.name(a.1), paths.name(b.1)))
                    })
                    .expect("a pair is made by the import that owns its first module");
                DistillPair {
                    importer: packages.owners.directory(from).to_owned(),
                    imported: packages.owners.directory(to).to_owned(),
                    lines: pair.lines as f64,
                    files: pair.files.len() as u32,
                    heaviest_importer: paths.name(import.0).to_owned(),
                    heaviest_imported: paths.name(import.1).to_owned(),
                    heaviest_lazy: lazy,
                    heaviest_lines: most as f64,
                }
            })
            .collect();
        pairs.sort_by(|a, b| {
            b.lines.total_cmp(&a.lines)
                .then_with(|| code_unit(&a.importer, &b.importer))
                .then_with(|| code_unit(&a.imported, &b.imported))
        });
        pairs
    }
}
