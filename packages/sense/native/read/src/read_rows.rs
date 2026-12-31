//! The rows of one module's read that name another module or a name it hands
//! out: its requests and the bindings each takes, and its exports.

use serde::Serialize;

use crate::harvest::TextSpan;

/// How a file asks for another one.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// An `import` or a `require` that runs what it names.
    Imports = 0,
    /// An `export … from`, which hands on what it names.
    Reexports,
    /// An `import()`.
    Dynamic,
    /// An import or a re-export of types alone, erased before anything runs.
    Type,
    /// A `/// <depends path="…" />` line.
    Depends,
    /// What a stylesheet names: a file it pulls in, not a module it imports.
    Asset,
}

impl Kind {
    pub const ALL: [Kind; 6] = [Kind::Imports, Kind::Reexports, Kind::Dynamic, Kind::Type, Kind::Depends, Kind::Asset];
    pub fn code(self) -> u8 {
        self as u8
    }
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Imports => "imports",
            Self::Reexports => "reexports",
            Self::Dynamic => "dynamic",
            Self::Type => "type",
            Self::Depends => "depends",
            Self::Asset => "asset",
        }
    }
}

/// A name a request takes: what the other file calls it, and what this one does.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Binding {
    pub imported: String,
    pub local: String,
    #[serde(rename = "type")]
    pub type_only: bool,
    pub line: u32,
}

/// One file, module or package a file asks for.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Request {
    /// What it asks for, as the file writes it or, for a path in Python, Rust
    /// or a JVM language, the dotted or `::` path it derives.
    pub value: String,
    pub kind: Kind,
    pub bindings: Vec<Binding>,
    pub line: u32,
    /// An `export … from` group: what it binds it passes on, and takes for no
    /// use of its own. Every `reexports` request is one, and a `type` one is
    /// when `export type` writes it, which its kind alone cannot tell from
    /// `import type`.
    #[serde(skip_serializing_if = "is_false")]
    pub republishes: bool,
    /// The syntax does not say that it names a file: Python's `from a.b import c`
    /// may name the modules `a`, `a.b` and `a.b.c`. One that leads to no file is
    /// no request.
    #[serde(skip_serializing_if = "is_false")]
    pub guessed: bool,
    /// The whole path asked for as the item it names, where the path does not
    /// say where its modules end, such as `crate::map::Map::new`.
    #[serde(skip_serializing_if = "is_false")]
    pub item: bool,
    /// An item whose binding is a name the file's scope holds, as a type of
    /// Java's `import p.*;` is.
    #[serde(skip_serializing_if = "is_false")]
    pub binds: bool,
    /// An item that names what a longer path passes through, so a module or a
    /// type and never a function, as `crate::map` in `crate::map::reach()` is;
    /// or the module a `use a::*` takes all of.
    #[serde(skip_serializing_if = "is_false")]
    pub prefix: bool,
    /// The value is a pattern an `import.meta.glob` wrote, for every file it
    /// matches, rather than a specifier for one. It may match none.
    #[serde(skip_serializing_if = "is_false")]
    pub glob: bool,
}

/// A name a JavaScript or TypeScript module hands out.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Export {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exported: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub imported: Option<String>,
    #[serde(rename = "type")]
    pub type_only: bool,
    pub line: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<TextSpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<TextSpan>,
    /// The role tags its doc declares, as `declared_role` bits.
    #[serde(rename = "roles", skip_serializing_if = "is_zero", serialize_with = "crate::declared_role::serialize")]
    pub tags: u8,
    /// A key of the object `export =` or `module.exports =` hands out.
    #[serde(skip_serializing_if = "is_false")]
    pub assigned: bool,
    /// The line it is written on, up to its line break and less one `\r`
    /// before that, as a reader prints where a name is passed on.
    #[serde(rename = "lineText", skip_serializing_if = "Option::is_none")]
    pub line_text: Option<std::sync::Arc<str>>,
}

pub fn is_false(value: &bool) -> bool {
    !*value
}

pub fn is_zero(value: &u8) -> bool {
    *value == 0
}
