//! How a reader reads a column of the rows: by id, as a cold store holds it, or through the layer over the rows
//! (`help_layered_rows.rs`). The `raw_` reads are one side's, by its own row; every other read is by id.

// compass: variance-authority.report.agent-surface

use std::io::{Read, Seek};
use std::ops::Range;

use crate::help_store::{FORMAT, VERSION};
use crate::stored::{partition, read_named, read_sections, U32s};

use super::{layered, Rows};

/// What rows are read from: a file of rows, and the layer over them when there is one.
pub(crate) trait Source: Read + Seek {
    fn layer(&self) -> Option<&[u8]> {
        None
    }
}

/// Rows held in memory, and the layer over them when there is one: what JavaScript lends a question.
pub(crate) struct Lent<'a> {
    rows: std::io::Cursor<&'a [u8]>,
    layer: Option<&'a [u8]>,
}

impl<'a> Lent<'a> {
    pub(crate) fn new(rows: &'a [u8], layer: Option<&'a [u8]>) -> Self {
        Self { rows: std::io::Cursor::new(rows), layer }
    }
}

impl Read for Lent<'_> {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        self.rows.read(into)
    }
}

impl Seek for Lent<'_> {
    fn seek(&mut self, to: std::io::SeekFrom) -> std::io::Result<u64> {
        self.rows.seek(to)
    }
}

impl Source for Lent<'_> {
    fn layer(&self) -> Option<&[u8]> {
        self.layer
    }
}

impl Source for std::fs::File {}
impl<T: AsRef<[u8]>> Source for std::io::Cursor<T> {}
impl Source for crate::help_store_files::Rows {
    fn layer(&self) -> Option<&[u8]> {
        crate::help_store_files::Rows::layer(self)
    }
}

impl Rows {
    pub(crate) fn columns<const N: usize>(file: &mut impl Source, wanted: [(&'static str, u8); N]) -> Option<Self> {
        let Some(layer) = file.layer().map(<[u8]>::to_vec) else {
            let columns = read_sections(file, FORMAT, VERSION, wanted).ok()?;
            return Some(Self { columns: wanted.into_iter().map(|(name, _)| name.to_owned()).zip(columns).collect(), ..Self::default() });
        };
        let mut asked = wanted.to_vec();
        asked.extend(layered::KEYS.into_iter().filter(|key| !wanted.iter().any(|held| held.0 == key.0)));
        let columns = read_named(file, FORMAT, VERSION, &asked).ok()?;
        let mut rows = Self { columns: asked.iter().map(|(name, _)| (*name).to_owned()).zip(columns).collect(), ..Self::default() };
        rows.over = Some(Box::new(layered::Over::new(&rows, &layer)?));
        Some(rows)
    }

    /// The columns `wanted` of `file`, beside those already read.
    pub(super) fn add<const N: usize>(&mut self, file: &mut (impl Read + Seek), wanted: [(&'static str, u8); N]) -> Option<()> {
        let columns = read_sections(file, FORMAT, VERSION, wanted).ok()?;
        self.columns.extend(wanted.into_iter().map(|(name, _)| name.to_owned()).zip(columns));
        Some(())
    }

    pub(super) fn raw_bytes(&self, key: &str) -> &[u8] {
        self.columns.get(key).map_or(&[], Vec::as_slice)
    }

    pub(super) fn raw_column(&self, key: &str) -> U32s<'_> {
        U32s::from_column(self.raw_bytes(key))
    }

    pub(super) fn raw(&self, key: &str, row: usize) -> Option<u32> {
        let column = self.raw_column(key);
        (row < column.len()).then(|| column.at(row))
    }

    pub(super) fn raw_byte(&self, key: &str, row: usize) -> Option<u8> {
        self.raw_bytes(key).get(row).copied()
    }

    pub(super) fn raw_text(&self, id: u32) -> Option<&str> {
        let at = id as usize;
        let off = self.raw_column("strings.off");
        if at >= off.len().saturating_sub(1) { return None }
        std::str::from_utf8(self.raw_bytes("strings.blob").get(off.range(at))?).ok()
    }

    pub(super) fn raw_range(&self, key: &str, row: usize) -> Option<Range<usize>> {
        let column = self.raw_column(key);
        if row >= column.len().saturating_sub(1) { return None }
        let range = column.range(row);
        (range.start <= range.end).then_some(range)
    }

    /// A run's end counts the separator after it, which the blob does not hold after its last run.
    pub(super) fn raw_run(&self, blob: &str, offsets: &str, row: usize) -> Option<&[u8]> {
        let (bytes, range) = (self.raw_bytes(blob), self.raw_range(offsets, row)?);
        bytes.get(range.start..range.end.min(bytes.len()))
    }

    /// The package opening `row` belongs to.
    pub(super) fn raw_package_of(&self, row: usize) -> Option<usize> {
        let packages = self.raw_column("pkg.openOff");
        partition(packages.len(), |at| packages.at(at) as usize <= row).checked_sub(1)
    }

    /// The opening entry `row` is published through, and that opening's package.
    pub(super) fn raw_opening_of(&self, row: usize) -> Option<(usize, usize)> {
        let opening = self.raw_column("open.entryOff");
        let parent = partition(opening.len(), |at| opening.at(at) as usize <= row).checked_sub(1)?;
        Some((parent, self.raw_package_of(parent)?))
    }

    pub(crate) fn number(&self, key: &str, row: usize) -> Option<u32> {
        match &self.over { None => self.raw(key, row), Some(over) => over.number(self, key, row) }
    }

    pub(crate) fn text(&self, id: u32) -> Option<&str> {
        match &self.over { None => self.raw_text(id), Some(over) => over.text(self, id) }
    }

    /// Byte `row` of a one-byte column.
    pub(crate) fn byte(&self, key: &str, row: usize) -> Option<u8> {
        match &self.over { None => self.raw_byte(key, row), Some(over) => over.byte(self, key, row) }
    }

    /// The rows an opening's or a package's offsets give it; a list of uses or postings is read whole, by
    /// [`Rows::uses_of`] and [`Rows::postings`].
    pub(crate) fn range(&self, key: &str, row: usize) -> Option<Range<usize>> {
        match &self.over { None => self.raw_range(key, row), Some(over) => over.range(self, key, row) }
    }

    /// Row `row`'s run of `blob`, cut by `offsets`.
    pub(crate) fn run(&self, blob: &str, offsets: &str, row: usize) -> Option<&[u8]> {
        match &self.over { None => self.raw_run(blob, offsets, row), Some(over) => over.run(self, blob, offsets, row) }
    }

    /// How long row `row`'s run cut by `offsets` is, its separator counted.
    pub(crate) fn span(&self, offsets: &str, row: usize) -> Option<usize> {
        match &self.over { None => Some(self.raw_range(offsets, row)?.len()), Some(over) => over.span(self, offsets, row) }
    }

    /// How many rows the table of four-byte column `key` holds; an offsets column names the table it cuts.
    pub(crate) fn count(&self, key: &str) -> Option<usize> {
        match &self.over {
            None if key.ends_with("Off") || key.ends_with(".off") => self.raw_column(key).len().checked_sub(1),
            None => Some(self.raw_column(key).len()),
            Some(over) => over.count(self, key),
        }
    }

    /// The rows name or term `id` lists in `values`, ascending.
    pub(crate) fn postings(&self, offsets: &str, values: &str, id: usize) -> Option<Vec<usize>> {
        let Some(over) = &self.over else {
            let column = self.raw_column(values);
            let range = self.raw_range(offsets, id)?;
            if range.end > column.len() { return None }
            return Some(range.map(|at| column.at(at) as usize).collect());
        };
        over.postings(self, offsets, values, id)
    }

    /// The uses `offsets` gives entry, opening or deep import `row`.
    pub(crate) fn uses_of(&self, offsets: &str, row: usize) -> Option<Vec<usize>> {
        match &self.over { None => Some(self.raw_range(offsets, row)?.collect()), Some(over) => over.uses_of(self, offsets, row) }
    }

    /// Every row of `key`'s table in id order, with its value.
    pub(crate) fn values<'a>(&'a self, key: &'a str) -> Option<Box<dyn Iterator<Item = (usize, u32)> + 'a>> {
        match &self.over {
            None => Some(Box::new(self.raw_column(key).iter().enumerate())),
            Some(over) => over.values(self, key),
        }
    }

    /// Every row of `key`'s table in id order with its value, as [`Rows::values`] yields them, handed to `visit`
    /// until it refuses: a scan of a whole column reads each word in place, with no call through an iterator per row.
    pub(crate) fn each(&self, key: &str, mut visit: impl FnMut(usize, u32) -> Option<()>) -> Option<()> {
        match &self.over {
            None => {
                for (row, value) in self.raw_column(key).iter().enumerate() { visit(row, value)? }
                Some(())
            }
            Some(over) => over.each(self, key, visit),
        }
    }

    /// Each side's run of `blob` cut by `offsets`, and the id each of its rows has.
    pub(crate) fn blobs<'a>(&'a self, blob: &str, offsets: &str) -> Option<Vec<(&'a [u8], U32s<'a>, Box<dyn Fn(usize) -> Option<usize> + 'a>)>> {
        match &self.over {
            None => Some(vec![(self.raw_bytes(blob), self.raw_column(offsets), Box::new(Some) as Box<dyn Fn(usize) -> Option<usize>>)]),
            Some(over) => over.blobs(self, blob, offsets),
        }
    }

    /// The opening entry `row` is published through, and that opening's package.
    pub(super) fn opening_of(&self, row: usize) -> Option<(usize, usize)> {
        match &self.over { None => self.raw_opening_of(row), Some(over) => over.opening_of(self, row) }
    }

    /// The pooled name of the package entry `row` is published from.
    pub(super) fn owner_of(&self, row: usize) -> Option<u32> {
        match &self.over { None => self.raw("pkg.name", self.raw_opening_of(row)?.1), Some(over) => over.owner_of(self, row) }
    }

    /// The export rows of file `at`: exports lie by file, in code units, as a cold store writes them.
    pub(super) fn exports_at(&self, at: &str) -> Option<Range<usize>> {
        let rows = self.count("exp.at")?;
        let failed = std::cell::Cell::new(false);
        let before = |past: bool| partition(rows, |row| match self.string("exp.at", row) {
            Some(held) => { let order = crate::order::code_unit(held, at); order.is_lt() || past && order.is_eq() }
            None => { failed.set(true); false }
        });
        let found = before(false)..before(true);
        (!failed.get()).then_some(found)
    }

    /// The deep import use `row` names a binding of.
    pub(super) fn deep_of(&self, row: usize) -> Option<usize> {
        let Some(over) = &self.over else {
            let off = self.raw_column("deep.namesOff");
            return partition(off.len(), |at| off.at(at) as usize <= row).checked_sub(1);
        };
        over.deep_of(self, row)
    }
}
