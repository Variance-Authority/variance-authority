//! What every language reader answers, in the shape the JavaScript side holds.
//!
//! One struct per concept and one order-preserving gathering, because a reader's
//! requests are one entry per statement in the order the file wrote them, and
//! the source index is keyed by that alignment: a `HashMap` here would reorder
//! them and point every target at the wrong line. [`language.rs`](../language.rs)
//! is what consumes this.

use std::collections::HashMap;

use serde::Serialize;

/// What a request is, as a file-level edge.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Imports,
    Reexports,
    Dynamic,
    Type,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Imports => "imports",
            Self::Reexports => "reexports",
            Self::Dynamic => "dynamic",
            Self::Type => "type",
        }
    }
}

impl Serialize for Kind {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

/// The name under which a namespace object is published. `read.ts` names it once.
pub const NAMESPACE_NAME: &str = "*";

#[derive(Clone, Debug, Serialize)]
pub struct Binding {
    pub imported: String,
    pub local: String,
    #[serde(rename = "type")]
    pub type_only: bool,
    pub line: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct Request {
    pub value: String,
    pub kind: Kind,
    pub bindings: Vec<Binding>,
    pub line: u32,
    #[serde(skip_serializing_if = "is_false")]
    pub guessed: bool,
    /// The reader asked for the whole path as an item, one of several prefixes
    /// of a path nothing says the modules of: it names something only where
    /// one segment is left past the modules. A Java on-demand import's
    /// `p.Name` is one too, so it lands only on the file it names exactly.
    /// `Request.item` in `read.ts`.
    #[serde(skip_serializing_if = "is_false")]
    pub item: bool,
    /// The item's binding is a name the file's scope holds, as an import's
    /// is: a type a Java body uses through a package imported on demand. An
    /// item without it is a reference at the request alone. `Request.binds`
    /// in `read.ts`.
    #[serde(skip_serializing_if = "is_false")]
    pub binds: bool,
    /// An item that names what a longer path passes through, as `crate::map`
    /// in `crate::map::reach()` does: a name before `::` is a module or a type,
    /// never a function. `use a::*` asks for `a` the same way, though it is no
    /// item. `Request.prefix` in `read.ts`.
    #[serde(skip_serializing_if = "is_false")]
    pub prefix: bool,
}

#[derive(Clone, Debug, Default, Serialize)]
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
    /// The line it is written on, as [`crate::span_text`] keeps it.
    #[serde(rename = "lineText", skip_serializing_if = "Option::is_none")]
    pub line_text: Option<std::sync::Arc<str>>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Read {
    pub requests: Vec<Request>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exports: Option<Vec<Export>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unknown: Option<String>,
    /// Every top-level declaration, exported or not. Absent when there are
    /// none, which `harvested` tells from a file never read for them.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub symbols: Vec<crate::harvest::SourceSymbol>,
    /// The declarations were read, including when there were none; false for
    /// a file the reader could not parse, whose declarations are unknown.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub harvested: bool,
    /// Every line that uses a name the file declares at its top level.
    #[serde(rename = "ownUses", skip_serializing_if = "Vec::is_empty")]
    pub own_uses: Vec<crate::help_own_uses::OwnUse>,
    /// Every use of a member through a value whose type its line writes, for
    /// a language whose reader records them: Java's ([`jvm_uses.rs`](./jvm_uses.rs)).
    #[serde(rename = "memberUses", skip_serializing_if = "Vec::is_empty")]
    pub member_uses: Vec<crate::help_member_uses::MemberUse>,
    /// Every member a top-level type declares, for a language whose reader
    /// records them: Java's ([`jvm_members.rs`](./jvm_members.rs)).
    #[serde(rename = "memberDeclarations", skip_serializing_if = "Vec::is_empty")]
    pub member_declarations: Vec<crate::member_declarations::MemberDeclaration>,
    /// Bytes and lines, counted off the tree by [`size.rs`](./size.rs); absent
    /// for a file the grammar could not parse at all.
    // TODO: no region count, because no recorder cuts a Python, Rust, Swift or
    // JVM file into regions; `blocks` is the instrument's to count once one does.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<crate::source_size::Size>,
}

impl Read {
    /// A file this build could open and not read. Requests unknown, not absent.
    pub fn unreadable(reason: String) -> Self {
        Self {
            requests: Vec::new(),
            exports: None,
            unknown: Some(reason),
            symbols: Vec::new(),
            harvested: false,
            own_uses: Vec::new(),
            member_uses: Vec::new(),
            member_declarations: Vec::new(),
            size: None,
        }
    }
}

fn is_false(value: &bool) -> bool {
    !*value
}

/// Requests keyed by their written value, in the order they were first written.
#[derive(Default)]
pub struct Requests {
    at: HashMap<String, usize>,
    held: Vec<Request>,
}

impl Requests {
    /// Record one request, merging into the one already written under this value.
    pub fn want(
        &mut self,
        value: &str,
        kind: Kind,
        line: u32,
        guessed: bool,
        bindings: Vec<Binding>,
    ) {
        if let Some(index) = self.at.get(value) {
            let held = &mut self.held[*index];
            held.bindings.extend(bindings);
            // A value written once and derived once is written: whichever
            // reading gives it the stronger claim wins, in both directions.
            if !guessed {
                held.guessed = false;
            }
            if held.kind == Kind::Type && kind != Kind::Type {
                held.kind = kind;
            }
            if line < held.line {
                held.line = line;
            }
            return;
        }

        self.at.insert(value.to_string(), self.held.len());
        self.held.push(Request {
            value: value.to_string(),
            kind,
            bindings,
            line,
            guessed,
            item: false,
            binds: false,
            prefix: false,
        });
    }

    pub fn into_vec(self) -> Vec<Request> {
        self.held
    }
}

/// Exports keyed by the name they publish, in the order they were first published.
#[derive(Default)]
pub struct Exports {
    at: HashMap<String, usize>,
    held: Vec<Export>,
}

impl Exports {
    /// Publish a name, replacing whatever was published under it before.
    pub fn set(&mut self, name: &str, export: Export) {
        if let Some(index) = self.at.get(name) {
            self.held[*index] = export;
            return;
        }
        self.at.insert(name.to_string(), self.held.len());
        self.held.push(export);
    }

    pub fn get(&self, name: &str) -> Option<&Export> {
        self.at.get(name).map(|index| &self.held[*index])
    }

    pub fn into_vec(self) -> Vec<Export> {
        self.held
    }
}
