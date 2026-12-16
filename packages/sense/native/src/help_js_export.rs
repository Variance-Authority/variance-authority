//! What an answer about a Rust item says when napi or wasm-bindgen exports it
//! to JavaScript: the name it has there, and that its callers there are not
//! counted. JavaScript calls it through a built addon or module, which no
//! import read here reaches.

// compass: variance-authority.reach.relations

use crate::compact::Layer;
use crate::help_origin::Parsed;
use crate::help_unpublished::Unpublished;

/// How the declaration `held` exports is exported to JavaScript, as `through`
/// what and under which `name`; none when no binding exports it.
pub(crate) struct ToJavaScript<'a> {
    through: &'a str,
    name: &'a str,
}

impl<'a> ToJavaScript<'a> {
    pub(crate) fn of(layers: &'a [Layer<'a>], held: &Unpublished<'_>) -> Option<Self> {
        let parsed = Parsed::of(layers, &held.key.at)?;
        let (through, name) = parsed.js_export(parsed.declares(&held.key.named, Some(held.line))?)?;
        Some(Self { through, name })
    }

    /// The words that follow the item's name: `exported to JavaScript through napi as …`.
    pub(crate) fn words(&self) -> String {
        format!("exported to JavaScript through {} as `{}`", self.through, self.name)
    }

    /// The line an answer about `item` adds.
    pub(crate) fn note(&self, item: &str) -> String {
        format!("`{item}` is {}, and its JavaScript callers are not counted.", self.words())
    }
}

/// Who imports an item nothing read here imports: no Rust file, for one
/// JavaScript may call.
pub(crate) fn no_importer(to_javascript: Option<&ToJavaScript<'_>>) -> &'static str {
    if to_javascript.is_some() { "no Rust file in this workspace imports it" } else { "nothing in this workspace imports it" }
}
