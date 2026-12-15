//! The types a Java or Kotlin declaration names after `extends`, `implements`
//! or Kotlin's `:`, each found in the file that declares it.
//!
//! A class injected under its interface is never imported, and a call through
//! the interface reaches it by dispatch. No import shows that, so the answers
//! that read imports say so in a note. The note adds no edge.

// compass: variance-authority.reach.relations

use std::collections::BTreeSet;

use napi_derive::napi;

use crate::chain_lookup::{importers, record};
use crate::compact::Layer;
use crate::help_origin::Parsed;
use crate::help_publish::opened_chain;
use crate::help_publish::OpenedIndex;
use crate::help_surface::{Surface, Value};

/// A supertype a declaration names, and where it is declared.
pub(crate) struct Supertype<'a> {
    /// The declaration that names it.
    pub declaration: &'a str,
    pub name: &'a str,
    /// The file that declares it, and the line it does so on.
    pub file: &'a str,
    pub line: u32,
}

/// Each supertype the declarations of `file` name, or `declaration` alone
/// names when it is given, that a file of this index declares. A name resolves
/// through what the file's record reaches: the file an import binding it lands
/// on, and else the one file reached that declares it, through the file's
/// package or a wildcard. A qualified name is not read.
pub(crate) fn supertypes<'a>(layers: &'a [Layer<'a>], file: &str, declaration: Option<&str>) -> Vec<Supertype<'a>> {
    let Some(parsed) = Parsed::of(layers, file) else { return Vec::new() };
    let imports: Vec<_> = parsed.import_requests().collect();
    let edges = record(layers, file).and_then(|(_, (layer, row))| layers[layer].records.edges_of(&layers[layer].stored, row));
    let reached: BTreeSet<&str> = parsed.targets().chain(edges.into_iter().flatten().map(|(to, _)| to)).filter(|target| *target != file).collect();
    let mut found = Vec::new();
    for (owner, name) in parsed.supertypes() {
        if declaration.is_some_and(|asked| asked != owner) || name.contains('.') {
            continue;
        }
        let declares = |target: &'a str| {
            let read = Parsed::of(layers, target)?;
            Some((target, read.declaration(target, read.declares(name, None)?).line))
        };
        let bound = imports
            .iter()
            .filter(|request| request.bindings.iter().any(|&(_, local)| local == name))
            .filter_map(|request| request.target)
            .find_map(declares);
        let only = || {
            let mut hits = reached.iter().filter_map(|&target| declares(target));
            let first = hits.next()?;
            hits.next().is_none().then_some(first)
        };
        if let Some((at, line)) = bound.or_else(only) {
            found.push(Supertype { declaration: owner, name, file: at, line });
        }
    }
    found
}

/// The files importing `supertype` that may call `file` through it: neither
/// `file` nor the supertype's own, and none that names it as a supertype too.
fn callers<'a>(layers: &'a [Layer<'a>], supertype: &Supertype<'a>, file: &str) -> BTreeSet<&'a str> {
    let sibling = |at: &str| {
        let names = Parsed::of(layers, at).is_some_and(|parsed| parsed.supertypes().any(|(_, name)| name == supertype.name));
        names && supertypes(layers, at, None).iter().any(|other| other.file == supertype.file && other.name == supertype.name)
    };
    importers(layers, supertype.file).into_iter().map(|(at, _)| at).filter(|at| *at != file && *at != supertype.file && !sibling(at)).collect()
}

/// The note `uses` adds beside `name`, declared in `file`, when nothing
/// imports it: each supertype it names that a caller imports.
pub(crate) fn uses_notes(layers: &[Layer<'_>], file: &str, name: &str, surface: Surface<'_>) -> Vec<String> {
    supertypes(layers, file, Some(name))
        .into_iter()
        .filter_map(|supertype| {
            let (count, verb) = counted(callers(layers, &supertype, file).len(), "imports", "import")?;
            let ask = surface.question("uses", &[("name", Value::Text(supertype.name))]);
            Some(format!(
                "`{name}` names `{}` as its supertype, declared at {}:{}, which {count} {verb}: a call through `{}` may reach `{name}` by dispatch, which no import shows. {ask} lists those.",
                supertype.name, supertype.file, supertype.line, supertype.name,
            ))
        })
        .collect()
}

/// The notes `discover` adds when it walks to `file`: each supertype a
/// declaration there names that a caller imports, as the files reaching it may
/// reach `file` too.
pub(crate) fn discover_notes(layers: &[Layer<'_>], file: &str, surface: Surface<'_>) -> Vec<String> {
    supertypes(layers, file, None)
        .into_iter()
        .filter_map(|supertype| {
            let (count, verb) = counted(callers(layers, &supertype, file).len(), "imports", "import")?;
            let (owner, name, at) = (supertype.declaration, supertype.name, supertype.file);
            let ask = surface.question("discover", &[("to", Value::List(&[at]))]);
            Some(format!(
                "`{owner}` in {file} names `{name}` as its supertype, declared at {at}:{}, which {count} {verb}: a call through `{name}` may reach `{owner}` by dispatch, which no import shows. {ask} lists the files that may reach {file} through it.",
                supertype.line,
            ))
        })
        .collect()
}

/// [`discover_notes`] of `file` over the chain at `index`, its question spelled
/// for `shell`, the words that ask from a shell, or for the wire without them;
/// `None` when there is no index.
///
/// bound: the supertypes the declarations of one file name
#[napi(catch_unwind)]
pub fn dispatch_notes_of(index: &OpenedIndex, file: String, shell: Option<String>) -> napi::Result<Option<Vec<String>>> {
    opened_chain(index, |layers| discover_notes(layers, &file, Surface(shell.as_deref())))
}

/// `count` other files and the verb that agrees with them; `None` for none.
fn counted(count: usize, one: &'static str, many: &'static str) -> Option<(String, &'static str)> {
    match count {
        0 => None,
        1 => Some(("1 other file".to_owned(), one)),
        _ => Some((format!("{count} other files"), many)),
    }
}
