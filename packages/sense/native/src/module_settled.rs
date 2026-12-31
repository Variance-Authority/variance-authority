//! A change's verdict once what the module loads is known.
//!
//! The text (`module_verdict.rs`) names the sources a change starts or stops
//! naming something from; whether loading one does anything is its package's
//! to declare (`side_effects.rs`), and which files loading it loads is the file
//! graph's. Each caller holds its own graph, so it brings the two lookups of
//! [`Graph`] and nothing else: how far to follow them and which of those
//! loads the change is charged for is
//! decided here.

// compass: variance-authority.reach

use std::collections::HashSet;

use napi::bindgen_prelude::Function;
use napi_derive::napi;

use crate::left_out::module_functions_differ;
use crate::module_verdict::{verdict, Verdict};
use crate::order::code_unit;
use crate::side_effects::declared_effects;

/// What a change did to a module's load, as the selector reads it.
#[napi(object)]
pub struct ModuleVerdict {
    /// `none`, `bodies`, `values` or `load`.
    pub kind: String,
    /// Bindings whose value moved: their readers answer for the change.
    pub names: Vec<String>,
    /// Exports that moved or disappeared: their importers' readers answer.
    pub exports: Vec<String>,
    /// Exports the new text no longer has.
    pub gone: Vec<String>,
    /// Sources an import or a re-export names something of on one side only.
    pub imported: Vec<String>,
    /// Exports an importer sees behave differently, bodies included; nothing
    /// when every export may.
    pub moved: Option<Vec<String>>,
    /// Files declared to do something as they load that this module starts or
    /// stops loading. Any makes the verdict `load`.
    pub effects: Vec<String>,
}

impl ModuleVerdict {
    fn load() -> Self {
        let none = Vec::new;
        ModuleVerdict { kind: "load".to_owned(), names: none(), exports: none(), gone: none(), imported: none(), moved: None, effects: none() }
    }
}

/// What a caller's file graph holds. Files are repository-relative, or absolute
/// where they are outside the checkout.
pub(crate) trait Graph {
    type Error;
    /// Where each source `file` names lands, an empty string where it lands nowhere.
    fn lands(&self, file: &str, sources: Vec<String>) -> Result<Vec<String>, Self::Error>;
    /// What `files` load by their own imports, nothing for a file the graph does not hold.
    fn imports(&self, files: Vec<String>) -> Result<Vec<String>, Self::Error>;
}

/// [`Graph`] as JavaScript holds it.
#[napi(object, object_to_js = false)]
pub struct ModuleGraph<'a> {
    pub lands: Function<'a, napi::bindgen_prelude::FnArgs<(String, Vec<String>)>, Vec<String>>,
    pub imports: Function<'a, Vec<String>, Vec<String>>,
}

impl Graph for ModuleGraph<'_> {
    type Error = napi::Error;
    fn lands(&self, file: &str, sources: Vec<String>) -> napi::Result<Vec<String>> {
        self.lands.call((file.to_owned(), sources).into())
    }
    fn imports(&self, files: Vec<String>) -> napi::Result<Vec<String>> {
        self.imports.call(files)
    }
}

/// The verdict on one file's change, or nothing when either text does not
/// parse: [`settled`] by the caller's graph.
#[napi(catch_unwind)]
pub fn module_verdict(
    file: String,
    before: String,
    after: String,
    root: Option<String>,
    graph: Option<ModuleGraph<'_>>,
) -> napi::Result<Option<ModuleVerdict>> {
    settled(root.as_deref(), graph.as_ref(), &file, &before, &after)
}

/// The verdict on `file`'s change. A file declared to do something as it loads
/// that the change starts or stops loading makes it a load, which every
/// importer sees. Without a `graph` only `file`'s own package is asked, and without
/// a `root` none is: what nobody was asked about is assumed to declare what it
/// exports and do nothing else as it loads.
pub(crate) fn settled<G: Graph>(root: Option<&str>, graph: Option<&G>, file: &str, before: &str, after: &str) -> Result<Option<ModuleVerdict>, G::Error> {
    let Some(verdict) = classified(file, before, after) else { return Ok(None) };
    let (Some(root), "values" | "bodies") = (root, verdict.kind.as_str()) else { return Ok(Some(verdict)) };
    let effects = effects(root, graph, file, &verdict.imported)?;
    Ok(Some(if effects.is_empty() { verdict } else { ModuleVerdict { effects, ..ModuleVerdict::load() } }))
}

/// Of `file` and what the sources in `imported` load, the files whose package
/// declares that loading them does something.
///
/// An added import or named re-export loads its target and everything the
/// target loads, so a declared module behind an undeclared one is as much a
/// load of the importer as one imported directly, the rule a bundler keeps it
/// by. A declared module the file's other imports already load ran before the
/// change and runs after it, and charges nothing.
fn effects<G: Graph>(root: &str, graph: Option<&G>, file: &str, imported: &[String]) -> Result<Vec<String>, G::Error> {
    let mut asked = vec![file.to_owned()];
    if let (Some(graph), false) = (graph, imported.is_empty()) {
        let mut targets = graph.lands(file, imported.to_vec())?;
        targets.retain(|target| !target.is_empty());
        let mut kept = graph.imports(vec![file.to_owned()])?;
        kept.retain(|one| !targets.contains(one));
        let already = loaded_from(graph, kept)?;
        let mut loaded: Vec<_> = loaded_from(graph, targets)?.into_iter().filter(|one| one != file && !already.contains(one)).collect();
        loaded.sort_unstable_by(|a, b| code_unit(a, b));
        asked.append(&mut loaded);
    }
    Ok(declared_effects(root.to_owned(), asked))
}

/// `files` and everything they load, asked of the graph a level at a time.
fn loaded_from<G: Graph>(graph: &G, files: Vec<String>) -> Result<HashSet<String>, G::Error> {
    let (mut loaded, mut level) = (HashSet::new(), files);
    loop {
        level.retain(|file| loaded.insert(file.clone()));
        if level.is_empty() {
            return Ok(loaded);
        }
        level = graph.imports(level)?;
    }
}

fn classified(file: &str, before: &str, after: &str) -> Option<ModuleVerdict> {
    let (kind, names, exports, gone, imported, moved) = match verdict(file, before, after)? {
        Verdict::None => ("none", Vec::new(), Vec::new(), Vec::new(), Vec::new(), Some(Vec::new())),
        Verdict::Load => return Some(ModuleVerdict::load()),
        Verdict::Values { .. } if module_functions_differ(file, before, after) => return Some(ModuleVerdict::load()),
        Verdict::Values { names, exports, gone, imported, moved } => {
            let kind = if names.is_empty() && exports.is_empty() { "bodies" } else { "values" };
            (kind, names, exports, gone, imported, moved)
        }
    };
    Some(ModuleVerdict { kind: kind.to_string(), names, exports, gone, imported, moved, effects: Vec::new() })
}
