//! The record columns of one layer, and one row of them read back as the
//! `Indexed` the encoder writes (`compact.rs`).
//!
//! A record is read into owned values rather than viewed in place: it is a
//! handful of short lists, `RecordColumns` already takes it in that shape, and
//! a second row trait for it would be a second layout to keep in step. A list
//! the row marks absent is absent, as the reader reads it.

// compass: variance-authority.reach.source-index

use crate::record::{Edge, FileRecord, Indexed};
use crate::stored::{same_length, Stored, U32s};

use super::check::{held, maybe};
use super::flag;

pub(crate) struct Records<'a> {
    pub file: U32s<'a>,
    pub deleted: U32s<'a>,
    pub digest: U32s<'a>,
    edges: U32s<'a>,
    edges_present: &'a [u8],
    declares: U32s<'a>,
    declares_present: &'a [u8],
    packages: U32s<'a>,
    packages_present: &'a [u8],
    unresolved: U32s<'a>,
    unresolved_present: &'a [u8],
    unknown: U32s<'a>,
    not_held: &'a [u8],
    witnesses: U32s<'a>,
    pub targets: U32s<'a>,
    pub targets_present: &'a [u8],
    witness_directory: U32s<'a>,
    pub target_path: U32s<'a>,
    edge_to: U32s<'a>,
    edge_kind: U32s<'a>,
    edge_possible: &'a [u8],
    declare_name: U32s<'a>,
    unresolved_value: U32s<'a>,
    package_to: U32s<'a>,
    package_kind: U32s<'a>,
    reverse_to: U32s<'a>,
    reverse: U32s<'a>,
    reverse_row: U32s<'a>,
}

impl<'a> Records<'a> {
    pub fn open(stored: &Stored<'a>) -> Result<Self, String> {
        let u32s = |name: &str| stored.u32s(name);
        let file = u32s("records.file")?;
        let rows = file.len();
        let (edge_to, declare_name) = (u32s("edges.to")?, u32s("record-declares.name")?);
        let (package_to, unresolved_value) = (u32s("packages.to")?, u32s("unresolved.value")?);
        let (witness_directory, target_path) = (u32s("witnesses.directory")?, u32s("targets.path")?);
        let (reverse_to, reverse_row) = (u32s("targets.reverse-to")?, u32s("targets.reverse-row")?);
        let records = Records {
            reverse: stored.offsets("targets.reverse", reverse_to.len(), reverse_row.len())?,
            reverse_to,
            reverse_row,
            file,
            deleted: stored.maybe_u32s("records.deleted")?,
            digest: u32s("records.digest")?,
            edges: stored.offsets("records.edges", rows, edge_to.len())?,
            edges_present: stored.codes("records.edges-present", 1)?,
            declares: stored.offsets("records.declares", rows, declare_name.len())?,
            declares_present: stored.codes("records.declares-present", 1)?,
            packages: stored.offsets("records.packages", rows, package_to.len())?,
            packages_present: stored.codes("records.packages-present", 1)?,
            unresolved: stored.offsets("records.unresolved", rows, unresolved_value.len())?,
            unresolved_present: stored.codes("records.unresolved-present", 1)?,
            unknown: u32s("records.unknown")?,
            not_held: stored.codes("records.not-held", 1)?,
            witnesses: stored.offsets("records.witnesses", rows, witness_directory.len())?,
            targets: stored.offsets("records.targets", rows, target_path.len())?,
            targets_present: stored.codes("records.targets-present", 1)?,
            edge_kind: u32s("edges.kind")?,
            edge_possible: stored.codes("edges.possible", 1)?,
            package_kind: u32s("packages.kind")?,
            witness_directory,
            target_path,
            edge_to,
            declare_name,
            unresolved_value,
            package_to,
        };
        same_length(rows, &[
            ("records.digest", records.digest.len()),
            ("records.edges-present", records.edges_present.len()),
            ("records.declares-present", records.declares_present.len()),
            ("records.packages-present", records.packages_present.len()),
            ("records.unresolved-present", records.unresolved_present.len()),
            ("records.unknown", records.unknown.len()),
            ("records.not-held", records.not_held.len()),
            ("records.targets-present", records.targets_present.len()),
        ])?;
        same_length(records.edge_to.len(), &[("edges.kind", records.edge_kind.len()), ("edges.possible", records.edge_possible.len())])?;
        same_length(records.package_to.len(), &[("packages.kind", records.package_kind.len())])?;
        if let Some(at) = (0..records.reverse_row.len()).find(|&at| records.reverse_row.at(at) as usize >= rows) {
            return Err(format!("targets.reverse-row names row {} of {rows} records", records.reverse_row.at(at)));
        }
        Ok(records)
    }

    /// The packages a row's file names, each with the kind of the import; `None`
    /// where the row was written without them.
    pub fn packages_of<'s>(
        &self,
        stored: &'s Stored<'a>,
        row: usize,
    ) -> Option<impl Iterator<Item = (&'s str, &'s str)> + use<'s, 'a>> {
        if !flag(self.packages_present, row) {
            return None;
        }
        let (offsets, to, kind) = (self.packages, self.package_to, self.package_kind);
        Some(offsets.range(row).map(move |at| (stored.text(to.at(at)), stored.text(kind.at(at)))))
    }

    /// The edges of `row` as borrowed `(target, kind)` pairs; `None` when the record holds no edge list.
    pub fn edges_of<'s>(&self, stored: &'s Stored<'a>, row: usize) -> Option<impl Iterator<Item = (&'s str, &'s str)> + use<'s, 'a>> {
        if !flag(self.edges_present, row) { return None; }
        let (offsets, to, kind) = (self.edges, self.edge_to, self.edge_kind);
        Some(offsets.range(row).map(move |at| (stored.text(to.at(at)), stored.text(kind.at(at)))))
    }

    pub(crate) fn missing_local_import(&self, stored: &Stored<'a>, row: usize, workspaces: &std::collections::HashSet<&str>) -> bool {
        if self.packages.range(row).any(|at| workspaces.contains(stored.text(self.package_to.at(at)))) {
            return true;
        }
        // A row does not say which block of a component asked, so one that may hold a style is asked as one.
        let style = crate::read_any::language_of(stored.text(self.file.at(row)))
            .is_some_and(|language| language.asks().any(|asked| asked == crate::read_any::Language::Style));
        self.unresolved.range(row)
            .filter_map(|at| crate::specifier::request_of(stored.text(self.unresolved_value.at(at))))
            .any(|request| {
                if request.starts_with('#') { return true }
                if !style || !request.starts_with('~') { return false }
                let builtins = std::collections::HashSet::new();
                crate::style::style_requests(request).iter().any(|spelling| {
                    crate::specifier::package_of(spelling, &builtins).is_some_and(|name| workspaces.contains(name))
                })
            })
    }

    /// The rows of the records here whose imports resolve to `path`,
    /// ascending: `targets.path` read backwards, from the columns the encoder
    /// writes beside it.
    pub fn importing(&self, stored: &Stored<'a>, path: &str) -> impl Iterator<Item = usize> + use<'a> {
        self.importing_any(stored.id_of(path).map_or(0..0, |id| id..id + 1))
    }

    /// The rows of the records here whose imports resolve to a path whose id
    /// is in `ids`, the rows of each path ascending: `importing` over a run of
    /// the dictionary, such as every path under one directory.
    pub fn importing_any(&self, ids: std::ops::Range<u32>) -> impl Iterator<Item = usize> + use<'a> {
        let to = self.reverse_to;
        let (low, high) = (crate::stored::partition(to.len(), |at| to.at(at) < ids.start), crate::stored::partition(to.len(), |at| to.at(at) < ids.end));
        let rows = if low < high { self.reverse.at(low) as usize..self.reverse.at(high) as usize } else { 0..0 };
        let reverse_row = self.reverse_row;
        rows.map(move |at| reverse_row.at(at) as usize)
    }

    /// The directories the record at `row` was answered from.
    pub fn witnesses_of<'s>(&self, stored: &'s Stored<'a>, row: usize) -> impl Iterator<Item = &'s str> + use<'s, 'a> {
        let (offsets, directory) = (self.witnesses, self.witness_directory);
        offsets.range(row).map(move |at| stored.text(directory.at(at)))
    }

    /// Why the file at `row` could not be read, when it could not.
    /// Whether the record at `row` says git's objects hold no blob for its file.
    pub fn not_held_of(&self, row: usize) -> bool {
        flag(self.not_held, row)
    }

    pub fn unknown_of<'s>(&self, stored: &'s Stored<'a>, row: usize) -> Option<&'s str> {
        stored.optional(self.unknown.at(row))
    }

    /// Whether every record reads: every id it names is one the dictionary
    /// holds, absent where the column allows it, checked a column at a time by
    /// [`super::check`]. A list a row marks absent is checked all the same.
    pub fn check(&self, stored: &Stored<'a>) -> Result<(), String> {
        for (column, what) in [
            (self.edge_to, "edge targets"),
            (self.edge_kind, "edge kinds"),
            (self.declare_name, "record declarations"),
            (self.unresolved_value, "unresolved requests"),
            (self.witness_directory, "witnesses"),
            (self.package_to, "package targets"),
            (self.package_kind, "package kinds"),
        ] {
            held(stored, column, what)?;
        }
        for (column, what) in [(self.digest, "record digests"), (self.unknown, "record unknowns"), (self.target_path, "targets")] {
            maybe(stored, column, what)?;
        }
        // A package is named as `package_of` names it: anything else is a column read through the wrong dictionary.
        let none = std::collections::HashSet::new();
        let mut named = true;
        for at in 0..self.package_to.len() {
            let to = stored.text(self.package_to.at(at));
            named &= crate::specifier::package_of(to, &none) == Some(to);
        }
        super::check::need(named, "package targets")
    }

    /// The record at `row`, its absent lists absent.
    pub fn indexed(&self, stored: &Stored<'a>, row: usize) -> Indexed {
        let text = |column: U32s, at: usize| stored.text(column.at(at)).to_owned();
        let texts = |offsets: U32s, column: U32s| offsets.range(row).map(|at| text(column, at)).collect::<Vec<_>>();
        let edges = |offsets: U32s, to: U32s, kind: U32s, possible: &dyn Fn(usize) -> bool| {
            offsets.range(row).map(|at| Edge { to: text(to, at), kind: text(kind, at), possible: possible(at) }).collect::<Vec<_>>()
        };
        let present = |column: &[u8]| flag(column, row);
        Indexed {
            record: FileRecord {
                file: text(self.file, row),
                digest: stored.optional(self.digest.at(row)).map(str::to_owned),
                edges: present(self.edges_present).then(|| edges(self.edges, self.edge_to, self.edge_kind, &|at| flag(self.edge_possible, at))),
                packages: present(self.packages_present)
                    .then(|| edges(self.packages, self.package_to, self.package_kind, &|_| false)),
                declares: present(self.declares_present).then(|| texts(self.declares, self.declare_name)),
                unresolved: present(self.unresolved_present).then(|| texts(self.unresolved, self.unresolved_value)),
                unknown: stored.optional(self.unknown.at(row)).map(str::to_owned),
                not_held: present(self.not_held),
            },
            witnesses: texts(self.witnesses, self.witness_directory),
            targets: present(self.targets_present).then(|| {
                self.targets
                    .range(row)
                    .map(|at| stored.optional(self.target_path.at(at)).map(str::to_owned))
                    .collect()
            }),
        }
    }
}
