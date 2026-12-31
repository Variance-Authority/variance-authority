//! The parse half of a source-index segment, as columns: `parses.key` to
//! `declares.name`, with the harvest, mock, member, member-declaration,
//! member-use, own-use, nested and binding-member columns, as
//! `index_reader.rs` reads them back.
//!
//! Two kinds of row are written into it. The graph walk's own reads
//! (`index.rs`), whose absences are empty lists, and the parses JavaScript
//! held for the files the walk did not reach (`held.rs`), whose absences are
//! absent fields. Each row type says what it holds through `ParseRow`, and the
//! columns are laid out once, here, so the two cannot drift into two layouts
//! of one format.

// compass: variance-authority.reach.source-index

use std::borrow::Cow;

use crate::name_table::{Item, NameColumn};
use crate::segment::{Collected, Strings, NONE};
use crate::source_size::Size;

/// One parse row, as the encoder asks for it.
pub trait ParseRow: Sync {
    /// Every string the row's columns will name, the key's two parts excluded.
    fn strings<'s>(&'s self, into: &mut Collected<'s>);
    /// The row's columns. `row` has already been called for it.
    fn write(&self, strings: &Strings, into: &mut ParseColumns);
    /// Whether the row wrote an export list — present, even when empty.
    fn exports_present(&self) -> bool;
    fn declares_present(&self) -> bool;
    fn unknown(&self) -> Option<&str>;
    fn harvested(&self) -> bool;
    /// How big the module is; absent for a row whose reader did not measure it.
    fn size(&self) -> Option<Size>;
    /// The module's own doc comment, inside its marks, and its text when the
    /// row holds it; absent when it writes none.
    fn doc(&self) -> Option<(u32, u32, Option<&str>)>;
    /// The words of the doc of the `at`-th row of `item` this row writes:
    /// `Some(None)` for a row with no doc or none left once cut, and `None`,
    /// unknown, for a doc the row spans without its text.
    fn words(&self, item: Item, at: usize) -> Option<Option<Cow<'_, str>>>;
}

/// A text span's two ends and the text it holds, when the row kept it; absent
/// when there is no span.
pub type Span<'t> = Option<(u32, u32, Option<&'t str>)>;

/// What [`ParseRow::words`] answers of a doc: absent when there is no span,
/// unknown when the span has no text, else the words of its cut.
pub fn words_at(doc: Option<Option<&str>>) -> Option<Option<Cow<'static, str>>> {
    match doc {
        None => Some(None),
        Some(None) => None,
        Some(Some(text)) => Some(crate::dependency_namespace::cut(text).map(|cut| Cow::Owned(crate::name_table::words_of(&cut)))),
    }
}

#[derive(Default)]
pub struct ParseColumns {
    digest: Vec<u32>,
    way: Vec<u32>,
    requests: Vec<u32>,
    exports: Vec<u32>,
    exports_present: Vec<u8>,
    declares: Vec<u32>,
    declares_present: Vec<u8>,
    unknown: Vec<u32>,
    harvested: Vec<u8>,
    bytes: Vec<u32>,
    lines: Vec<u32>,
    blocks: Vec<u32>,
    doc: [Vec<u32>; 3],
    request_value: Vec<u32>,
    request_kind: Vec<u32>,
    request_line: Vec<u32>,
    request_flags: Vec<u8>,
    request_bindings: Vec<u32>,
    request_republishes: Vec<u8>,
    binding_imported: Vec<u32>,
    binding_local: Vec<u32>,
    binding_type: Vec<u8>,
    binding_line: Vec<u32>,
    export_exported: Vec<u32>,
    export_local: Vec<u32>,
    export_from: Vec<u32>,
    export_imported: Vec<u32>,
    export_type: Vec<u8>,
    export_line: Vec<u32>,
    export_signature: [Vec<u32>; 3],
    export_doc: [Vec<u32>; 3],
    export_tags: Vec<u8>,
    export_line_text: Vec<u32>,
    symbols: Vec<u32>,
    symbol_name: Vec<u32>,
    symbol_kind: Vec<u32>,
    symbol_line: Vec<u32>,
    symbol_end_line: Vec<u32>,
    symbol_signature: [Vec<u32>; 3],
    symbol_doc: [Vec<u32>; 3],
    symbol_reach: Vec<u8>,
    symbol_supertypes: Vec<u32>,
    supertype_name: Vec<u32>,
    js_exports: Vec<u32>,
    js_export_symbol: Vec<u32>,
    js_export_through: Vec<u8>,
    js_export_name: Vec<u32>,
    mocks_minus: Vec<u32>,
    mocks_plus: Vec<u32>,
    mock_minus: Vec<u32>,
    mock_plus: Vec<u32>,
    members: Vec<u32>,
    member_request: Vec<u32>,
    member_name: Vec<u32>,
    member_line: Vec<u32>,
    member_through_default: Vec<u8>,
    member_declarations: Vec<u32>,
    member_declaration_name: Vec<u32>,
    member_declaration_kind: Vec<u32>,
    member_declaration_line: Vec<u32>,
    member_declaration_end_line: Vec<u32>,
    member_declaration_on: Vec<u32>,
    member_declaration_doc: [Vec<u32>; 3],
    member_declaration_line_text: Vec<u32>,
    member_uses: Vec<u32>,
    member_use_name: Vec<u32>,
    member_use_line: Vec<u32>,
    member_use_of: Vec<u32>,
    member_use_how: Vec<u32>,
    own_uses: Vec<u32>,
    own_use_name: Vec<u32>,
    own_use_line: Vec<u32>,
    nested: Vec<u32>,
    nested_name: Vec<u32>,
    nested_kind: Vec<u32>,
    nested_line: Vec<u32>,
    nested_end_line: Vec<u32>,
    nested_signature: [Vec<u32>; 3],
    nested_doc: [Vec<u32>; 3],
    nested_holder: Vec<u32>,
    nested_holder_line: Vec<u32>,
    binding_members: Vec<u32>,
    binding_member_request: Vec<u32>,
    binding_member_binding: Vec<u32>,
    binding_member_name: Vec<u32>,
    binding_member_line: Vec<u32>,
    binding_member_within: Vec<u32>,
    binding_within_name: Vec<u32>,
    declare_name: Vec<u32>,
    /// The name table, one column per [`Item`].
    names: [NameColumn; 4],
    texts: Heap,
}

fn span(into: &mut [Vec<u32>; 3], texts: &mut Heap, value: Span) {
    into[0].push(value.map_or(NONE, |(start, _, _)| start));
    into[1].push(value.map_or(NONE, |(_, end, _)| end));
    into[2].push(texts.push(value.and_then(|(_, _, text)| text)));
}

impl ParseColumns {
    /// Every row, keyed and sorted by the caller, written in that order. Runs
    /// of rows are written side by side and joined: the bytes are the ones one
    /// pass in order writes.
    pub fn of<P: ParseRow>(rows: &[(&str, &P)], strings: &Strings) -> Self {
        Self::in_runs(rows, strings, rows.len().div_ceil(rayon::current_num_threads() * 4).max(1024))
    }

    fn run<P: ParseRow>(rows: &[(&str, &P)], strings: &Strings) -> Self {
        let mut columns = Self { request_bindings: vec![0], binding_member_within: vec![0], symbol_supertypes: vec![0], ..Self::default() };
        for (key, row) in rows {
            let (digest, way) = key.split_once('\0').unwrap_or((key, ""));
            columns.row(strings.id(digest), strings.id(way));
            columns.exports_present.push(u8::from(row.exports_present()));
            columns.declares_present.push(u8::from(row.declares_present()));
            columns.unknown.push(strings.optional(row.unknown()));
            columns.harvested.push(u8::from(row.harvested()));
            let size = row.size();
            columns.bytes.push(size.map_or(NONE, |size| size.bytes));
            columns.lines.push(size.map_or(NONE, |size| size.lines));
            columns.blocks.push(size.and_then(|size| size.blocks).unwrap_or(NONE));
            span(&mut columns.doc, &mut columns.texts, row.doc());
            columns.names[Item::Module as usize].push("", row.doc().is_some(), row.words(Item::Module, 0).as_ref().map(|words| words.as_deref()));
            let before = [columns.symbol_name.len(), columns.nested_name.len(), columns.member_declaration_name.len()];
            row.write(strings, &mut columns);
            columns.name(strings, *row, before);
        }
        columns.close();
        columns
    }

    /// The name-table entries of the children `row` just wrote, from where each table stood before it.
    fn name<P: ParseRow>(&mut self, strings: &Strings, row: &P, before: [usize; 3]) {
        let tables = [
            (Item::Symbol, &self.symbol_name, &self.symbol_doc[0]),
            (Item::Nested, &self.nested_name, &self.nested_doc[0]),
            (Item::Member, &self.member_declaration_name, &self.member_declaration_doc[0]),
        ];
        for ((item, names, docs), start) in tables.into_iter().zip(before) {
            for at in start..names.len() {
                self.names[item as usize].push(strings.text(names[at]), docs[at] != NONE, row.words(item, at - start).as_ref().map(|words| words.as_deref()));
            }
        }
    }

    /// A row's offsets: each list's length where the row starts.
    fn row(&mut self, digest: u32, way: u32) {
        self.digest.push(digest);
        self.way.push(way);
        self.close();
    }

    fn close(&mut self) {
        self.requests.push(self.request_value.len() as u32);
        self.exports.push(self.export_exported.len() as u32);
        self.declares.push(self.declare_name.len() as u32);
        self.symbols.push(self.symbol_name.len() as u32);
        self.js_exports.push(self.js_export_name.len() as u32);
        self.mocks_minus.push(self.mock_minus.len() as u32);
        self.mocks_plus.push(self.mock_plus.len() as u32);
        self.members.push(self.member_name.len() as u32);
        self.member_declarations.push(self.member_declaration_name.len() as u32);
        self.member_uses.push(self.member_use_name.len() as u32);
        self.own_uses.push(self.own_use_name.len() as u32);
        self.nested.push(self.nested_name.len() as u32);
        self.binding_members.push(self.binding_member_name.len() as u32);
    }

    /// One request; `flags` is [`request_flags`] of what its reader said about
    /// it, and `republishes` marks an `export … from`.
    pub fn request(&mut self, value: u32, kind: u32, line: u32, flags: u8, republishes: bool, bindings: impl IntoIterator<Item = (u32, u32, bool, u32)>) {
        self.request_value.push(value);
        self.request_kind.push(kind);
        self.request_line.push(line);
        self.request_flags.push(flags);
        self.request_republishes.push(u8::from(republishes));
        for (imported, local, type_only, line) in bindings {
            self.binding_imported.push(imported);
            self.binding_local.push(local);
            self.binding_type.push(u8::from(type_only));
            self.binding_line.push(line);
        }
        self.request_bindings.push(self.binding_imported.len() as u32);
    }

    /// One export; each name is an id or `NONE`.
    #[allow(clippy::too_many_arguments, reason = "one column each, in the encoder's order")]
    /// `line_text` is the text of the line it is written on, when the row kept it.
    pub fn export(&mut self, names: [u32; 4], type_only: bool, line: u32, signature: Span, doc: Span, tags: u8, line_text: Option<&str>) {
        let [exported, local, from, imported] = names;
        self.export_exported.push(exported);
        self.export_local.push(local);
        self.export_from.push(from);
        self.export_imported.push(imported);
        self.export_type.push(u8::from(type_only));
        self.export_line.push(line);
        span(&mut self.export_signature, &mut self.texts, signature);
        span(&mut self.export_doc, &mut self.texts, doc);
        self.export_tags.push(tags);
        self.export_line_text.push(self.texts.push(line_text));
    }

    /// `lines` are the first and the last its declaration spans; `reach` as
    /// [`crate::harvest::reach_code`] stores it, and `supertypes` the ids of
    /// the names it extends or implements.
    #[allow(clippy::too_many_arguments, reason = "one column each, in the encoder's order")]
    pub fn symbol(&mut self, name: u32, kind: u32, (line, end_line): (u32, u32), signature: Span, doc: Span, reach: u8, supertypes: impl IntoIterator<Item = u32>) {
        self.symbol_name.push(name);
        self.symbol_kind.push(kind);
        self.symbol_line.push(line);
        self.symbol_end_line.push(end_line);
        span(&mut self.symbol_signature, &mut self.texts, signature);
        span(&mut self.symbol_doc, &mut self.texts, doc);
        self.symbol_reach.push(reach);
        self.supertype_name.extend(supertypes);
        self.symbol_supertypes.push(self.supertype_name.len() as u32);
    }

    /// The row's declaration at `symbol`, counted from its first, is exported
    /// to JavaScript as `name` through [`crate::harvest::BINDINGS`]' `through`.
    pub fn js_export(&mut self, symbol: usize, through: u8, name: u32) {
        self.js_export_symbol.push(symbol as u32);
        self.js_export_through.push(through);
        self.js_export_name.push(name);
    }

    pub fn declare(&mut self, name: u32) {
        self.declare_name.push(name);
    }

    pub fn mock(&mut self, minus: impl IntoIterator<Item = u32>, plus: impl IntoIterator<Item = u32>) {
        self.mock_minus.extend(minus);
        self.mock_plus.extend(plus);
    }

    pub fn member(&mut self, request: u32, name: u32, line: u32, through_default: bool) {
        self.member_request.push(request);
        self.member_name.push(name);
        self.member_line.push(line);
        self.member_through_default.push(u8::from(through_default));
    }

    /// `lines` are its name's and the last its declaration spans; `line_text`
    /// is as [`Self::export`] takes it.
    pub fn member_declaration(&mut self, name: u32, kind: u32, (line, end_line): (u32, u32), on: u32, doc: Span, line_text: Option<&str>) {
        self.member_declaration_name.push(name);
        self.member_declaration_kind.push(kind);
        self.member_declaration_line.push(line);
        self.member_declaration_end_line.push(end_line);
        self.member_declaration_on.push(on);
        span(&mut self.member_declaration_doc, &mut self.texts, doc);
        self.member_declaration_line_text.push(self.texts.push(line_text));
    }

    pub fn member_use(&mut self, name: u32, line: u32, of: u32, how: u32) {
        self.member_use_name.push(name);
        self.member_use_line.push(line);
        self.member_use_of.push(of);
        self.member_use_how.push(how);
    }

    pub fn own_use(&mut self, name: u32, line: u32) {
        self.own_use_name.push(name);
        self.own_use_line.push(line);
    }

    /// One function a function's body declares; `lines` are the first and the
    /// last it spans, and `holder` is an id, or `NONE` when nothing names the
    /// function that holds it.
    #[allow(clippy::too_many_arguments, reason = "one column each, in the encoder's order")]
    pub fn nested(&mut self, name: u32, kind: u32, (line, end_line): (u32, u32), signature: Span, doc: Span, holder: u32, holder_line: u32) {
        self.nested_name.push(name);
        self.nested_kind.push(kind);
        self.nested_line.push(line);
        self.nested_end_line.push(end_line);
        span(&mut self.nested_signature, &mut self.texts, signature);
        span(&mut self.nested_doc, &mut self.texts, doc);
        self.nested_holder.push(holder);
        self.nested_holder_line.push(holder_line);
    }

    /// One name read off a value inside a module; `within` are the names read
    /// off `binding` to reach the value, nearest first.
    pub fn binding_member(&mut self, request: u32, binding: u32, within: impl IntoIterator<Item = u32>, name: u32, line: u32) {
        self.binding_member_request.push(request);
        self.binding_member_binding.push(binding);
        self.binding_member_name.push(name);
        self.binding_member_line.push(line);
        self.binding_within_name.extend(within);
        self.binding_member_within.push(self.binding_within_name.len() as u32);
    }
}

/// A guessed request sets the low bit, an item asked for by its whole path the
/// next, an item whose binding the file's scope holds the third, a glob's
/// pattern the fourth ([`GLOB_FLAG`]), and an item a longer path passes through
/// the fifth ([`PREFIX_FLAG`]), as `guessed`, `item`, `binds`, `glob` and
/// `prefix` on `Request` in `read.ts` say them.
pub fn request_flags(guessed: bool, item: bool, binds: bool, glob: bool, prefix: bool) -> u8 {
    u8::from(guessed) | (u8::from(item) << 1) | (u8::from(binds) << 2) | if glob { GLOB_FLAG } else { 0 } | if prefix { PREFIX_FLAG } else { 0 }
}

/// The bit [`request_flags`] sets for a glob's pattern.
pub const GLOB_FLAG: u8 = 8;

/// The bit [`request_flags`] sets for an item a longer path passes through.
pub const PREFIX_FLAG: u8 = 16;

#[path = "parse_columns_heap.rs"]
mod heap;
use heap::Heap;
#[cfg(test)]
use heap::PART;

#[path = "parse_columns_order.rs"]
mod order;

#[path = "parse_columns_runs.rs"]
mod runs;

#[cfg(test)]
#[path = "parse_columns_tests.rs"]
mod tests;
