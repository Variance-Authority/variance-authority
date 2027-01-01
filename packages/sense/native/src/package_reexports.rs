//! What a file's `export … from` statements pass on, read from its parse's
//! exports once per file and grouped by the module each comes from, so each
//! statement reads only its own.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use crate::compact::Layer;

/// One name an `export … from` passes on: `imported` is `*` for a star, and
/// `exported` is absent for a bare `export *`. `type_only` for `export type`
/// and `export { type … }`, which a walk over runtime edges does not follow
/// and every other walk does.
pub(crate) struct Passed<'a> {
    pub imported: &'a str,
    pub exported: Option<&'a str>,
    pub type_only: bool,
    /// The line it is written on.
    pub line: u32,
}

/// What the republishing requests of the parse at `row` pass on, read from its
/// exports, not the requests' bindings, for the reason `uses.ts` gives. The
/// exports are grouped once by the module they come from, so each request reads
/// only its own. `None` when the parse never recorded its export list, which
/// reads as the whole module.
pub(crate) fn republished<'a>(layer: &'a Layer<'a>, row: usize) -> Option<Republished<'a>> {
    let parses = &layer.parses;
    if parses.exports_present[row] != 1 {
        return None;
    }
    #[cfg(test)]
    read::add(parses.requests.range(row).len() + parses.exports.range(row).len());
    let mut from: HashMap<u32, Vec<usize>> = HashMap::new();
    for export in parses.exports.range(row) {
        from.entry(parses.export_from.at(export)).or_default().push(export);
    }
    // Each module's first republishing kind, and whether another kind names it too.
    let mut kinds: HashMap<u32, (u32, bool)> = HashMap::new();
    for request in parses.requests.range(row).filter(|&request| parses.request_republishes[request] == 1) {
        let kind = parses.request_kind.at(request);
        let (first, mixed) = kinds.entry(parses.request_value.at(request)).or_insert((kind, false));
        *mixed |= *first != kind;
    }
    Some(Republished { layer, from, kinds })
}

/// A parse's exports by the module each comes from, and its republishing
/// requests' kinds by the module each names: [`republished`]'s answer.
pub(crate) struct Republished<'a> {
    layer: &'a Layer<'a>,
    from: HashMap<u32, Vec<usize>>,
    kinds: HashMap<u32, (u32, bool)>,
}

impl<'a> Republished<'a> {
    /// What the request `request` passes on.
    pub(crate) fn passed_on(&self, request: usize) -> Vec<Passed<'a>> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        self.exports(request)
            .map(|export| Passed {
                imported: text.optional(parses.export_imported.at(export)).unwrap_or("*"),
                exported: text.optional(parses.export_exported.at(export)),
                type_only: parses.export_type[export] == 1,
                line: parses.export_line.at(export),
            })
            .collect()
    }

    /// The exports carried by the request `request`, including stars that bind no name, in the order the parse
    /// wrote them.
    pub(crate) fn exports(&self, request: usize) -> impl Iterator<Item = usize> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let value = parses.request_value.at(request);
        let kind = parses.request_kind.at(request);
        let erased = text.text(kind) == "type";
        // A type and a value request of one module split its exports between them.
        let split = self.kinds.get(&value).is_some_and(|&(first, mixed)| mixed || first != kind);
        // A named export belongs to the group whose binding gives it that name.
        // Bare stars bind no name, and their type flag is the statement keyword.
        let names = split.then(|| parses.request_bindings.range(request).map(|binding| parses.binding_local.at(binding)).collect::<HashSet<_>>());
        let exports = self.from.get(&value).map_or(&[][..], Vec::as_slice);
        #[cfg(test)]
        read::add(exports.len());
        exports.iter().copied().filter(move |&export| {
            names.as_ref().is_none_or(|names| {
                let name = parses.export_exported.at(export);
                match text.optional(name) {
                    Some(_) => names.contains(&name),
                    None => (parses.export_type[export] == 1) == erased,
                }
            })
        })
    }
}

/// The rows of a file's requests and exports read to answer what its requests pass on, counted on this thread.
#[cfg(test)]
pub(crate) mod read {
    thread_local!(static READ: std::cell::Cell<usize> = const { std::cell::Cell::new(0) });

    pub(crate) fn add(count: usize) {
        READ.with(|read| read.set(read.get() + count));
    }

    pub(crate) fn take() -> usize {
        READ.with(|read| read.replace(0))
    }
}
