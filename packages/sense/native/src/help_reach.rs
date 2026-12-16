//! Who can name a declaration its file does not publish. One decision, which
//! `ask symbol` words as a sentence and `ask uses` as a clause.

// compass: variance-authority.report.agent-surface

use crate::help_declared::DeclaredName;
use crate::help_js_export::ToJavaScript;

/// Who can name the declaration.
pub(crate) enum Who {
    /// The function it is written in: how a line names it first, and again.
    Holder { named: String, again: String },
    File,
    Module,
    Package,
    /// Any module, by name: what is told keeps it out of `import *` only.
    ByName(&'static str),
    Unrecorded,
}

/// Who can name it, and the rest of the world where JavaScript may too.
pub(crate) struct Reach<'a> {
    pub who: Who,
    pub to_javascript: Option<ToJavaScript<'a>>,
}

impl<'a> Reach<'a> {
    pub(crate) fn of(layers: &'a [crate::compact::Layer<'a>], held: &DeclaredName) -> Self {
        let who = match (held.holder_line, held.reach.as_deref()) {
            (Some(line), _) => match &held.holder {
                Some(name) => Who::Holder { named: format!("`{name}`"), again: format!("`{name}`") },
                None => Who::Holder { named: format!("the function written at {}:{line}", held.at), again: "that function".into() },
            },
            (None, Some("file")) => Who::File,
            (None, Some("module")) => Who::Module,
            (None, Some("package")) => Who::Package,
            (None, Some("underscore")) => Who::ByName("a leading underscore"),
            (None, Some("all")) => Who::ByName("`__all__`"),
            (None, _) => Who::Unrecorded,
        };
        Self { who, to_javascript: ToJavaScript::of_kept(layers, held) }
    }

    /// What bounds a rule of Rust's, after its verb, where JavaScript reaches the item past it.
    pub(crate) fn within(&self) -> &'static str {
        if self.to_javascript.is_some() { " in Rust" } else { "" }
    }
}
