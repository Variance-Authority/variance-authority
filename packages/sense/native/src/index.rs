//! The parse half of the existing source-index generation format: the layer a
//! graph walk's own reads become, published beside the generation that holds
//! the records.

// compass: variance-authority.reach.source-index

use crate::acquire::Answer;
use crate::generation::{encode_generation, Deleted, Generation};
use crate::order;
use crate::parse_columns::{ParseColumns, ParseRow};
use crate::read::Read;
use crate::segment::{Collected, Strings};

/// A complete generation containing parses and empty values for every other
/// source-index layer. A following generation may carry records and tree shape;
/// the existing immutable-log reader already folds those layers together.
///
/// Every column the decoder names has to be here, including the ones this half
/// never has rows for. An absent section is not an empty one: the decoder
/// rejects the segment that omits it, and a rejected segment rejects the whole
/// chain it was committed with — the records of the generation published beside
/// it included.
///
/// A row `kept` names is left out: its parse is the store's, whole, and the
/// read beside it holds only what a record needs.
pub fn parse_segment(
    files: &[String],
    digests: &[String],
    reads: &[Answer],
    kept: &[bool],
) -> Vec<u8> {
    let fresh = |row: usize| reads[row].2.parsed() && !kept.get(row).copied().unwrap_or(false);
    placed_segment(files, digests, |row| &reads[row].0, fresh).0
}

/// The parse-only segment of the rows `fresh` names, each keyed by its digest
/// and the way its file is read, and where each row's parse lies in it: rows
/// sharing a key share one row, as they share one in a generation, and a row
/// left out has none.
pub(crate) fn placed_segment<'r>(
    files: &[String],
    digests: &[String],
    read: impl Fn(usize) -> &'r Read,
    fresh: impl Fn(usize) -> bool,
) -> (Vec<u8>, Vec<Option<u32>>) {
    let mut keyed: Vec<(String, usize)> =
        (0..files.len()).filter(|&row| fresh(row)).map(|row| (crate::parse_store::key(&digests[row], &way(&files[row])), row)).collect();
    keyed.sort_unstable_by(|left, right| order::code_unit(&left.0, &right.0));
    let mut places = vec![None; files.len()];
    let mut rows: Vec<(&str, &Read)> = Vec::with_capacity(keyed.len());
    for (key, row) in &keyed {
        if rows.last().is_none_or(|(last, _)| *last != key.as_str()) {
            rows.push((key.as_str(), read(*row)));
        }
        places[*row] = Some(rows.len() as u32 - 1);
    }
    (parses_only(&rows), places)
}

/// The generation for parse rows alone, keyed and sorted by the caller.
pub(crate) fn parses_only<P: ParseRow>(rows: &[(&str, &P)]) -> Vec<u8> {
    encode_generation(&Generation { config: None, directories: &[], parses: rows, records: &[], deleted: Deleted::default() })
}

/// A walk's read, as a parse row: an empty list is how a `Read` says a list
/// is absent, so presence is non-emptiness — what JavaScript's `harvested`
/// path has always written for these keys.
impl ParseRow for Read {
    fn strings<'s>(&'s self, values: &mut Collected<'s>) {
        for request in &self.requests {
            values.insert(&request.value);
            values.insert(request.kind.as_str());
            for binding in &request.bindings {
                values.insert(&binding.imported);
                values.insert(&binding.local);
            }
        }
        for export in &self.exports {
            for value in [&export.exported, &export.local, &export.from, &export.imported].into_iter().flatten() {
                values.insert(value);
            }
        }
        for symbol in &self.symbols {
            values.insert(&symbol.name);
            values.insert(symbol.kind);
            values.extend(symbol.supertypes.iter().map(String::as_str));
            values.extend(symbol.js_export.iter().map(|export| export.name.as_str()));
        }
        for nested in &self.nested {
            values.insert(&nested.name);
            values.insert(nested.kind);
            values.extend(nested.holder.as_deref());
        }
        values.extend(self.declares.iter().map(String::as_str));
        values.extend(self.mocks.minus.iter().map(String::as_str));
        values.extend(self.mocks.plus.iter().map(String::as_str));
        values.extend(self.members.iter().map(|member| member.name.as_str()));
        for declared in &self.member_declarations {
            values.insert(&declared.name);
            values.insert(declared.kind);
            values.insert(&declared.on);
        }
        for used in &self.member_uses {
            values.insert(&used.name);
            values.insert(&used.of);
            values.insert(&used.how);
        }
        values.extend(self.own_uses.iter().map(|used| used.name.as_str()));
        for read in &self.binding_members {
            values.insert(&read.binding);
            values.extend(read.within.iter().map(String::as_str));
            values.insert(&read.name);
        }
        values.extend(self.unknown.as_deref());
    }

    fn write(&self, strings: &Strings, into: &mut ParseColumns) {
        let id = |value: &str| strings.id(value);
        for request in &self.requests {
            into.request(
                id(&request.value),
                id(request.kind.as_str()),
                request.line,
                crate::parse_columns::request_flags(request.guessed, request.item, request.binds, request.glob, request.prefix),
                request.republishes,
                request.bindings.iter().map(|binding| {
                    (id(&binding.imported), id(&binding.local), binding.type_only, binding.line)
                }),
            );
        }
        let span = raw;
        for export in &self.exports {
            into.export(
                [&export.exported, &export.local, &export.from, &export.imported]
                    .map(|value| strings.optional(value.as_deref())),
                export.type_only,
                export.line,
                span(&export.signature),
                span(&export.doc),
                export.tags,
                export.line_text.as_deref(),
            );
        }
        for (at, symbol) in self.symbols.iter().enumerate() {
            into.symbol(id(&symbol.name), id(symbol.kind), (symbol.line, symbol.end_line), span(&symbol.signature), span(&symbol.doc), crate::harvest::reach_code(symbol.reach), symbol.supertypes.iter().map(|name| id(name)));
            if let Some((export, through)) = symbol.js_export.as_ref().and_then(|export| Some((export, crate::harvest::binding_code(export.through)?))) {
                into.js_export(at, through, id(&export.name));
            }
        }
        for name in &self.declares {
            into.declare(id(name));
        }
        into.mock(self.mocks.minus.iter().map(|value| id(value)), self.mocks.plus.iter().map(|value| id(value)));
        for member in &self.members {
            into.member(member.request, id(&member.name), member.line, member.through_default);
        }
        for declared in &self.member_declarations {
            into.member_declaration(id(&declared.name), id(declared.kind), (declared.line, declared.end_line), id(&declared.on), span(&declared.doc), declared.line_text.as_deref());
        }
        for used in &self.member_uses {
            into.member_use(id(&used.name), used.line, id(&used.of), id(&used.how));
        }
        for used in &self.own_uses {
            into.own_use(id(&used.name), used.line);
        }
        for nested in &self.nested {
            let holder = strings.optional(nested.holder.as_deref());
            into.nested(id(&nested.name), id(nested.kind), (nested.line, nested.end_line), Some((nested.signature.start, nested.signature.end, nested.signature.text.as_deref())), span(&nested.doc), holder, nested.holder_line);
        }
        for read in &self.binding_members {
            into.binding_member(read.request, id(&read.binding), read.within.iter().map(|name| id(name)), id(&read.name), read.line);
        }
    }

    fn exports_present(&self) -> bool {
        !self.exports.is_empty()
    }

    fn declares_present(&self) -> bool {
        !self.declares.is_empty()
    }

    fn unknown(&self) -> Option<&str> {
        self.unknown.as_deref()
    }

    fn harvested(&self) -> bool {
        self.harvested
    }

    fn size(&self) -> Option<crate::source_size::Size> {
        self.size
    }

    fn doc(&self) -> Option<(u32, u32, Option<&str>)> {
        raw(&self.doc)
    }

    fn words(&self, item: crate::name_table::Item, at: usize) -> Option<Option<std::borrow::Cow<'_, str>>> {
        use crate::name_table::Item;
        let doc = match item {
            Item::Module => self.doc.as_ref(),
            Item::Symbol => self.symbols.get(at).and_then(|symbol| symbol.doc.as_ref()),
            Item::Nested => self.nested.get(at).and_then(|nested| nested.doc.as_ref()),
            Item::Member => self.member_declarations.get(at).and_then(|member| member.doc.as_ref()),
        };
        crate::parse_columns::words_at(doc.map(|doc| doc.text.as_deref()))
    }
}

/// A span's ends and the text it holds, as [`ParseRow::doc`] gives them.
fn raw(span: &Option<crate::harvest::TextSpan>) -> Option<(u32, u32, Option<&str>)> {
    span.as_ref().map(|span| (span.start, span.end, span.text.as_deref()))
}

/// What the path says about reading it: `parseWay` and the second half of
/// `keyFor` in `files.ts`.
pub(crate) fn way(file: &str) -> String {
    let (stem, suffix) = crate::path::name_and_suffix(file);
    // The leading dot in `.d.css.ts` belongs to the declaration extension.
    let leading = if stem == ".d" && crate::resolve::is_declaration(file) { stem } else { "" };
    let declaring = ![".test.", ".spec.", ".stories.", ".d.ts"]
        .iter()
        .any(|part| file.contains(part));
    format!("{leading}{suffix}\0{}", if declaring { "+" } else { "-" })
}
