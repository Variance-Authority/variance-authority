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
}

impl<'a> ToJavaScript<'a> {
    pub(crate) fn of(layers: &'a [Layer<'a>], held: &[&Unpublished<'_>]) -> Option<Self> {
        let (mut exports, mut callable) = (Vec::new(), true);
        for held in held {
            let Some((export, function)) = exported(layers, &held.key.at, &held.key.named, held.line) else { continue };
            callable &= function;
            if !exports.contains(&export) { exports.push(export) }
        }
        (!exports.is_empty()).then_some(Self { exports, callable })
    }

    /// The same for a declaration Rust does not export, which a binding may
    /// still export; none for one inside a function or of a member.
    pub(crate) fn of_kept(layers: &'a [Layer<'a>], held: &DeclaredName) -> Option<Self> {
        if held.holder_line.is_some() || held.on.is_some() { return None }
        let (export, callable) = exported(layers, &held.at, &held.name, held.line)?;
        Some(Self { exports: vec![export], callable })
    }

    /// What a line about the item says of it, after `is`, where its callers are not looked for.
    pub(crate) fn words(&self) -> String {
        format!("{}, and its JavaScript callers are not counted", self.named())
    }

    fn named(&self) -> String {
        let named: Vec<_> = self.exports.iter().map(|(through, name)| format!("through {through} as `{name}`")).collect();
        format!("exported to JavaScript {}", named.join(" and "))
    }

    /// The names whose uses `uses` looks for in `home`, the package of the
    /// item: a function's that napi exports, and none for an item no named
    /// package holds or a name inside a namespace, `native.start`.
    pub(crate) fn sought(&self, home: &str) -> Option<Vec<&'a str>> {
        let sought = self.callable && !home.is_empty() && self.exports.iter().all(|(through, name)| *through == "napi" && !name.contains('.'));
        sought.then(|| self.exports.iter().map(|(_, name)| *name).collect())
    }

    /// [`Self::words`] in an answer that lists the uses [`Self::sought`] in `home`.
    pub(crate) fn words_in(&self, home: &str) -> String {
        if self.sought(home).is_some() { self.named() } else { self.words() }
    }

    /// The line an answer about `item` adds.
    pub(crate) fn note(&self, item: &str) -> String {
        format!("`{item}` is {}.", self.words())
    }

    /// [`Self::note`] in an answer that lists the uses [`Self::sought`] in `home`.
    pub(crate) fn note_in(&self, item: &str, home: &str) -> String {
        format!("`{item}` is {}.", self.words_in(home))
    }

    /// The same as a clause on a line that has named the item; empty when nothing exports it.
    pub(crate) fn clause(held: Option<&Self>) -> String {
        held.map_or_else(String::new, |export| format!("; it is {}", export.words()))
    }

    /// [`Self::clause`] in an answer that lists the uses [`Self::sought`] in `home`.
    pub(crate) fn clause_in(held: Option<&Self>, home: &str) -> String {
        held.map_or_else(String::new, |export| format!("; it is {}", export.words_in(home)))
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
