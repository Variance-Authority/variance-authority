//! What an answer about a Rust item says when napi or wasm-bindgen exports it
//! to JavaScript: the name it has there, and, where no answer lists them, that
//! its callers there are not counted. JavaScript calls it through a built addon
//! or module, which no import read here reaches.

// compass: variance-authority.report.agent-surface

use crate::compact::Layer;
use crate::help_declared::DeclaredName;
use crate::help_origin::Parsed;
use crate::help_unpublished::Unpublished;

/// The exports to JavaScript of what one name declares, each `through` what
/// and under which name: one per declaration, and two where a `cfg` writes the
/// item twice under two names.
pub(crate) struct ToJavaScript<'a> {
    exports: Vec<(&'a str, &'a str)>,
    /// Whether each of them is a function. A struct or an enum may be only a
    /// type in JavaScript, as `napi(object)` makes it, and the index does not
    /// say which.
    callable: bool,
    /// The package whose uses of the names the answer lists; none when it says they are not counted.
    listed_in: Option<&'a str>,
}

impl<'a> ToJavaScript<'a> {
    pub(crate) fn of(layers: &'a [Layer<'a>], held: &[&Unpublished<'_>]) -> Option<Self> {
        let (mut exports, mut callable) = (Vec::new(), true);
        for held in held {
            let Some((export, function)) = exported(layers, &held.key.at, &held.key.named, held.line) else { continue };
            callable &= function;
            if !exports.contains(&export) { exports.push(export) }
        }
        (!exports.is_empty()).then_some(Self { exports, callable, listed_in: None })
    }

    /// The same for a declaration Rust does not export, which a binding may
    /// still export; none for one inside a function or of a member.
    pub(crate) fn of_kept(layers: &'a [Layer<'a>], held: &DeclaredName) -> Option<Self> {
        if held.holder_line.is_some() || held.on.is_some() { return None }
        let (export, callable) = exported(layers, &held.at, &held.name, held.line)?;
        Some(Self { exports: vec![export], callable, listed_in: None })
    }

    /// The same in an answer that lists its uses in `home`, the package of the
    /// item: a function's that napi exports, and none for an item no named
    /// package holds or a name inside a namespace, `native.start`.
    pub(crate) fn listing(self, home: &'a str) -> Self {
        let listed = self.callable && !home.is_empty() && self.exports.iter().all(|(through, name)| *through == "napi" && !name.contains('.'));
        Self { listed_in: listed.then_some(home), ..self }
    }

    /// Each name whose uses the answer lists, after the package to look in.
    pub(crate) fn sought(&self) -> impl Iterator<Item = (&'a str, &'a str)> + '_ {
        self.listed_in.into_iter().flat_map(|home| self.exports.iter().map(move |(_, name)| (home, *name)))
    }

    /// What a line about the item says of it, after `is`.
    pub(crate) fn words(&self) -> String {
        let named: Vec<_> = self.exports.iter().map(|(through, name)| format!("through {through} as `{name}`")).collect();
        let uncounted = if self.listed_in.is_some() { "" } else { ", and its JavaScript callers are not counted" };
        format!("exported to JavaScript {}{uncounted}", named.join(" and "))
    }

    /// The line an answer about `item` adds.
    pub(crate) fn note(&self, item: &str) -> String {
        format!("`{item}` is {}.", self.words())
    }

    /// The same as a clause on a line that has named the item; empty when nothing exports it.
    pub(crate) fn clause(held: Option<&Self>) -> String {
        held.map_or_else(String::new, |export| format!("; it is {}", export.words()))
    }
}

/// How a declaration is exported, through what and under which name, and whether it is a function.
fn exported<'a>(layers: &'a [Layer<'a>], at: &str, named: &str, line: u32) -> Option<((&'a str, &'a str), bool)> {
    let parsed = Parsed::of(layers, at)?;
    let symbol = parsed.declares(named, Some(line))?;
    Some((parsed.js_export(symbol)?, parsed.declaration(at, symbol).kind == "function"))
}

/// Who imports an item nothing read here imports: no Rust file, for one
/// JavaScript may call. `opens`: the words open a sentence.
pub(crate) fn no_importer(to_javascript: Option<&ToJavaScript<'_>>, opens: bool) -> &'static str {
    match (to_javascript.is_some(), opens) {
        (true, true) => "No Rust file in this workspace imports it",
        (true, false) => "no Rust file in this workspace imports it",
        (false, true) => "Nothing in this workspace imports it",
        (false, false) => "nothing in this workspace imports it",
    }
}

/// The same after `imported`, on the one line of a declaration beside the one answered first.
pub(crate) fn imported_nowhere(to_javascript: Option<&ToJavaScript<'_>>) -> &'static str {
    if to_javascript.is_some() { "by no Rust file" } else { "nowhere" }
}
