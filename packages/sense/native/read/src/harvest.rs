//! Top-level declaration facts reduced while OXC's arena is still resident.

use std::collections::HashMap;

use oxc_ast::ast::{Program, Statement};
use oxc_span::Span;
use serde::Serialize;

use crate::read::Lines;
use crate::top_level::top_level;

/// Where a declaration's head or doc is written, in UTF-16 units, and the
/// text written there, as [`crate::span_text`] cuts it from the source the
/// read held: absent until then, and for a read made without its source.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct TextSpan {
    pub start: u32,
    pub end: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

/// A declaration at a file's top level.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct SourceSymbol {
    pub name: String,
    pub kind: &'static str,
    pub line: u32,
    /// The line its declaration ends on, as the parser spans it.
    #[serde(rename = "endLine")]
    pub end_line: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<TextSpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<TextSpan>,
    /// Who can name it when no export of its file binds it, as the reader of
    /// its language knows: one of [`REACHES`]; absent when the reader cannot
    /// tell, as for a script, whose top level is global or handed out through
    /// `module.exports`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reach: Option<&'static str>,
    /// The types it writes after `extends`, `implements` or Kotlin's `:`, each
    /// as it spells the name. Only the Java and Kotlin reader reads them, so a
    /// declaration of another language carries none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub supertypes: Vec<String>,
    /// How it is exported to JavaScript. Only the Rust reader reads it.
    #[serde(rename = "jsExport", skip_serializing_if = "Option::is_none")]
    pub js_export: Option<JsExport>,
}

/// A Rust item exported to JavaScript: `through` one of [`BINDINGS`], under
/// the `name` JavaScript reads it by.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct JsExport {
    pub through: &'static str,
    pub name: String,
}

/// What exports a Rust item to JavaScript, in the order the index stores them.
pub const BINDINGS: [&str; 2] = ["napi", "wasm-bindgen"];

/// A binding as the index stores it; none for one it does not know.
pub fn binding_code(through: &str) -> Option<u8> {
    BINDINGS.iter().position(|known| *known == through).map(|at| at as u8)
}

/// A function another function's body declares, as [`crate::nested`] finds
/// it: a name its holder alone can call. Kept apart from [`SourceSymbol`], so a
/// reader of a file's top level never meets one.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct NestedSymbol {
    pub name: String,
    pub kind: &'static str,
    pub line: u32,
    /// The line its declaration ends on, as the parser spans it.
    #[serde(rename = "endLine")]
    pub end_line: u32,
    pub signature: TextSpan,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<TextSpan>,
    /// The name of the function that holds it; absent when nothing names that
    /// function, as for a callback.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub holder: Option<String>,
    /// The line the function that holds it starts on.
    #[serde(rename = "holderLine")]
    pub holder_line: u32,
}

/// Every kind a declaration is harvested with, each with the nodes the grammars
/// spell it by: `kind_of` in `languages/mod.rs` reads it from the node, and a
/// parse read back from the index from the word it stored. A kind only the
/// JavaScript reader gives has no node.
pub const KINDS: [(&str, &[&str]); 24] = [
    ("function", &["function_item", "function_definition", "function_declaration"]),
    ("struct", &["struct_item"]),
    ("enum", &["enum_item", "enum_declaration"]),
    ("union", &["union_item"]),
    ("trait", &["trait_item"]),
    ("type", &["type_item", "type_alias", "typealias_declaration"]),
    ("const", &["const_item"]),
    ("static", &["static_item"]),
    ("module", &["mod_item"]),
    ("macro", &["macro_definition"]),
    ("class", &["class_definition", "class_declaration"]),
    ("interface", &["interface_declaration"]),
    ("record", &["record_declaration"]),
    ("annotation", &["annotation_type_declaration"]),
    ("object", &["object_declaration"]),
    ("protocol", &["protocol_declaration"]),
    ("property", &["property_declaration"]),
    ("var", &[]),
    ("let", &[]),
    ("using", &[]),
    ("await using", &[]),
    ("namespace", &[]),
    ("import", &[]),
    (BINDING, &[]),
];

/// The kind of a top-level name a file binds to a value it did not define
/// there: one destructured out of a value, or a whole module a constant `require` loads.
pub const BINDING: &str = "binding";

/// Whether a name of this kind only binds a value defined elsewhere, which declares nothing.
pub fn is_bound(kind: &str) -> bool {
    kind == BINDING
}

/// The Java declarations whose body holds members, at the top level and in a type's body alike.
pub const CONTAINERS: [&str; 5] = ["class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "annotation_type_declaration"];

/// Whether a member recorded as `kind` is a type declared in another's body.
pub fn declares_type(kind: &str) -> bool {
    KINDS.iter().any(|(named, nodes)| *named == kind && nodes.iter().any(|node| CONTAINERS.contains(node)))
}

/// The word of [`KINDS`] spelled `word`.
pub fn kind_named(word: &str) -> Option<&'static str> {
    KINDS.iter().map(|(kind, _)| *kind).find(|kind| *kind == word)
}

/// Every reach a symbol records, in the order the index stores them, from 1:
/// its file alone (an ES module, a Swift or Kotlin `private`), its module and
/// the modules inside it (a Rust item that is not `pub`), and any module that
/// imports it by name, kept out of `from … import *` by a leading underscore or
/// by `__all__` (Python), its package (a Java type without `public`), and any
/// file, on its module path (a Rust item that is `pub` or `pub(crate)` in inline
/// modules that all are, the outermost of any `pub` but `pub(self)`: the file's
/// export list names only that one).
pub const REACHES: [&str; 6] = ["file", "module", "underscore", "all", "package", "exported"];

/// A reach as the index stores it; 0 is none.
pub fn reach_code(reach: Option<&str>) -> u8 {
    reach.and_then(|reach| REACHES.iter().position(|known| *known == reach)).map_or(0, |at| at as u8 + 1)
}

/// The reach the index stored as `code`.
pub fn reach_of(code: u8) -> Option<&'static str> {
    code.checked_sub(1).and_then(|at| REACHES.get(at as usize)).copied()
}

/// Whether a reach says another file can import a name its file's export list does not hold.
pub fn is_exported(reach: Option<&str>) -> bool {
    reach == Some("exported")
}

/// A file's byte offsets as the UTF-16 units a [`TextSpan`] is written in,
/// built once per file: the one converter every reader spans through. An
/// ASCII file needs no table; a byte inside a character reads as 0.
pub struct Offsets {
    utf16: Option<Vec<u32>>,
}

impl Offsets {
    pub fn new(source: &str) -> Self {
        if source.is_ascii() {
            return Self { utf16: None };
        }
        let mut offsets = vec![0; source.len() + 1];
        let mut units = 0u32;
        for (byte, character) in source.char_indices() {
            offsets[byte] = units;
            units += character.len_utf16() as u32;
            offsets[byte + character.len_utf8()] = units;
        }
        Self {
            utf16: Some(offsets),
        }
    }

    pub fn at(&self, byte: u32) -> u32 {
        self.utf16
            .as_ref()
            .and_then(|offsets| offsets.get(byte as usize).copied())
            .unwrap_or(byte)
    }

    fn span(&self, span: Span) -> TextSpan {
        TextSpan {
            start: self.at(span.start),
            end: self.at(span.end),
            text: None,
        }
    }
}

pub struct Harvest {
    pub symbols: Vec<SourceSymbol>,
    /// Every function a function's body declares, in source order.
    pub nested: Vec<NestedSymbol>,
    docs: HashMap<u32, TextSpan>,
    /// The role tags a doc declares, by where its subject starts; only docs that declare one.
    pub tagged: HashMap<u32, u8>,
    /// The module's own doc comment, inside its marks: the first `/**` that
    /// ends before the first statement that is not an import and documents no
    /// such statement. A doc above an import is the module's, since an import
    /// is not documented, and so is one a blank line parts from that statement,
    /// the banner a file opens on. A leading licence header written as `/**` is
    /// read as the module's doc too: no tag is asked for, unlike TypeDoc's
    /// `@module`.
    pub module_doc: Option<TextSpan>,
    offsets: Offsets,
}

impl Harvest {
    pub fn new(program: &Program<'_>, source: &str, lines: &Lines, symbols: bool) -> Self {
        let offsets = Offsets::new(source);
        let mut docs = HashMap::new();
        let mut tagged = HashMap::new();
        let first = program
            .body
            .iter()
            .find(|statement| !matches!(statement, Statement::ImportDeclaration(_)))
            .map(|statement| oxc_span::GetSpan::span(statement).start);
        let mut module_doc = None;
        for comment in &program.comments {
            let start = comment.span.start as usize;
            if !comment.is_block()
                || !source
                    .as_bytes()
                    .get(start..start + 3)
                    .is_some_and(|value| value == b"/**")
            {
                continue;
            }
            let mut subject = comment.span.end as usize;
            while let Some(character) = source.get(subject..).and_then(|rest| rest.chars().next()) {
                if !character.is_whitespace() {
                    break;
                }
                subject += character.len_utf8();
            }
            let banner = first == Some(subject as u32)
                && source.as_bytes()[comment.span.end as usize..subject].iter().filter(|byte| **byte == b'\n').count() > 1;
            let tags = source
                .get(start + 3..(comment.span.end as usize).saturating_sub(2))
                .map_or(0, crate::declared_role::tags_in);
            if tags != 0 && !banner {
                tagged.insert(subject as u32, tags);
            }
            let doc = offsets.span(Span::new(comment.span.start + 2, comment.span.end - 2));
            if module_doc.is_none() && first.is_none_or(|first| comment.span.end <= first && (banner || subject as u32 != first)) {
                module_doc = Some(doc.clone());
            }
            if !banner {
                docs.insert(subject as u32, doc);
            }
        }

        let mut harvest = Self {
            symbols: Vec::new(),
            nested: Vec::new(),
            docs,
            tagged,
            module_doc,
            offsets,
        };
        if symbols {
            top_level(program, |bound| {
                // An `import x = require()` binds a name and declares nothing.
                if bound.kind == "import" {
                    return;
                }
                let doc = harvest.doc(bound.statement.start);
                // A name destructured out of a value, or a module required whole, is bound, not defined, here.
                let kind = if bound.destructured || bound.required { BINDING } else { bound.kind };
                harvest.push(bound.name.to_owned(), kind, (lines.at(bound.statement.start), lines.last(bound.statement)), doc, bound.signature);
            });
            harvest.nested = crate::nested::nested(program)
                .into_iter()
                .map(|found| NestedSymbol {
                    doc: harvest.doc(found.statement.start),
                    signature: harvest.span(found.signature),
                    line: lines.at(found.statement.start),
                    end_line: lines.last(found.statement),
                    holder_line: lines.at(found.holder_at),
                    name: found.name,
                    kind: found.kind,
                    holder: found.holder,
                })
                .collect();
        }
        harvest
    }

    pub fn span(&self, span: Span) -> TextSpan {
        self.offsets.span(span)
    }

    pub fn doc(&self, at: u32) -> Option<TextSpan> {
        self.docs.get(&at).cloned()
    }

    fn push(
        &mut self,
        name: String,
        kind: &'static str,
        (line, end_line): (u32, u32),
        doc: Option<TextSpan>,
        signature: Option<Span>,
    ) {
        self.symbols.push(SourceSymbol {
            name,
            kind,
            line,
            end_line,
            signature: signature.map(|span| self.span(span)),
            doc,
            reach: None,
            supertypes: Vec::new(),
            js_export: None,
        });
    }
}

#[cfg(test)]
#[path = "harvest_tests.rs"]
mod tests;
