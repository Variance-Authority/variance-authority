//! Which declaration a module's export of a name resolves to: ECMAScript's
//! export resolution, walked over whichever reading of the modules a caller
//! holds.
//!
//! A file's own export list decides first: a top-level declaration it binds the
//! name to, or an import it exports again, which the walk follows. Then a named
//! `export … from` of the name decides, whatever it reaches. Only then are the
//! file's stars read: no star passes `default`, a star that does not export the
//! name is passed over, and two stars that reach different declarations leave
//! the name ambiguous, which resolves to nothing. What the reading cannot say —
//! a request to no file of the checkout, a file it holds no export list of, a
//! namespace — leaves the name undecided rather than letting another star
//! answer for it.
//!
//! The source index's parses answer where a passed-on name is declared
//! (`help_origin.rs`), the journeys' parses answer which function a call
//! through a barrel lands in (`journeys_graph.rs`), and a Rust crate's parses
//! answer whether a file passes on a name it also gives a module
//! (`rust_reexports.rs`); each implements [`Modules`] over its own reading.

// compass: variance-authority.reach.relations

use std::collections::HashSet;
use std::hash::Hash;

/// A reading of the checkout's modules the walk runs over.
pub(crate) trait Modules {
    /// How the reading names a file.
    type File: Clone + Eq + Hash;
    /// What the reading says a declaration is.
    type Declaration: PartialEq;
    /// What the reading says of the line that hands a name on.
    type Line;

    /// What `file` exports under `name`, as [`Exports`] says.
    fn exports(&self, file: &Self::File, name: &str) -> Exports<Self::File, Self::Declaration, Self::Line>;
}

/// What one file exports under one name.
pub(crate) enum Exports<F, D, L> {
    /// Its own export list binds the name.
    Own(Bound<F, D, L>),
    /// Its own export list does not hold the name; what it passes it on from.
    Passes(Passes<F, L>),
    /// The reading holds no export list of the file.
    Unread,
}

/// How a file's own export list binds a name.
pub(crate) enum Bound<F, D, L> {
    /// A declaration of the file.
    Declared(D),
    /// An import the file exports again: the file its request resolved to,
    /// `None` for no file of the checkout, and the name it has there.
    Imported(Option<F>, String, L),
    /// A namespace import, with its line, or a binding the reading holds
    /// neither a declaration nor an import of.
    Unbound(Option<L>),
}

/// What one file passes a name on from.
pub(crate) struct Passes<F, L> {
    /// Its named `export … from` of the name: the file the request resolved to
    /// and the name it has there, or `None` when that is nothing the walk can
    /// follow, a namespace (`export * as`) or a request to no file of the checkout.
    pub named: Option<(Option<(F, String)>, L)>,
    /// The file each `export *` resolved to, `None` for one that resolved to
    /// no file of the checkout.
    pub stars: Vec<(Option<F>, L)>,
}

/// Where a walk ends. Undecided is kept apart from nothing because it carries
/// upward: a star that cannot say what it exports under the name makes the
/// file passing it on undecided too, where a star that does not export the
/// name is passed over. Ambiguous is kept apart from undecided because the
/// reading did decide: the module exports no such name, where undecided says
/// the reading cannot tell what it exports.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Reached<D> {
    Declaration(D),
    /// Two stars reach different declarations, here or further down the walk.
    Ambiguous,
    /// The walk reaches what the reading cannot say or a binding that is no
    /// declaration.
    Undecided,
    /// The file does not export the name, or the walk already passed through it.
    Nothing,
}

impl<D> Reached<D> {
    pub(crate) fn declaration(self) -> Option<D> {
        match self {
            Reached::Declaration(found) => Some(found),
            Reached::Ambiguous | Reached::Undecided | Reached::Nothing => None,
        }
    }
}

/// One file that handed a name on.
pub(crate) struct Passing<F, L> {
    pub file: F,
    /// The name it exports it as.
    pub name: String,
    /// The line it hands it on by, the first of two stars that reach one declaration. `None` for a binding the
    /// reading holds nothing of.
    pub by: Option<L>,
}

/// The declaration the export `name` of `file` resolves to.
pub(crate) fn resolve_export<M: Modules>(modules: &M, file: &M::File, name: &str) -> Reached<M::Declaration> {
    resolve_through(modules, file, name).0
}

/// [`resolve_export`], with each file that handed the name on, innermost first. Two stars that reach one declaration
/// both stand there. None when the walk reached neither a declaration nor an undecided end, or could have ended at
/// more than one file.
pub(crate) fn resolve_through<M: Modules>(modules: &M, file: &M::File, name: &str) -> (Reached<M::Declaration>, Vec<Passing<M::File, M::Line>>) {
    let mut route = Route::new();
    let reached = step(modules, file.clone(), name.to_owned(), &mut route);
    if route.forked || matches!(reached, Reached::Nothing | Reached::Ambiguous) {
        route.through.clear();
    }
    (reached, route.through)
}

/// [`resolve_export`], with every file asked and the name it was asked for,
/// whatever the walk ends in: what the answer stands on.
pub(crate) fn resolve_asking<M: Modules>(modules: &M, file: &M::File, name: &str) -> (Reached<M::Declaration>, HashSet<(M::File, String)>) {
    let mut route = Route::new();
    let reached = step(modules, file.clone(), name.to_owned(), &mut route);
    (reached, route.passed)
}

/// What a walk carries from file to file.
struct Route<F, L> {
    /// Each file it passed through, under the name it asked it for.
    passed: HashSet<(F, String)>,
    through: Vec<Passing<F, L>>,
    /// Whether an undecided name may come from more than one star.
    forked: bool,
}

impl<F, L> Route<F, L> {
    fn new() -> Route<F, L> {
        Route { passed: HashSet::new(), through: Vec::new(), forked: false }
    }
}

/// Where a request a file passes `name` on from leads: undecided when it
/// resolved to no file of the checkout.
fn follow<M: Modules>(modules: &M, to: Option<M::File>, name: String, route: &mut Route<M::File, M::Line>) -> Reached<M::Declaration> {
    match to {
        Some(to) => step(modules, to, name, route),
        None => Reached::Undecided,
    }
}

/// What `file` exports under `name`; nothing when the walk already passed
/// through `file` under that name.
fn step<M: Modules>(modules: &M, file: M::File, name: String, route: &mut Route<M::File, M::Line>) -> Reached<M::Declaration> {
    if !route.passed.insert((file.clone(), name.clone())) {
        return Reached::Nothing;
    }
    let (reached, by) = match modules.exports(&file, &name) {
        Exports::Own(Bound::Declared(found)) => return Reached::Declaration(found),
        Exports::Unread => return Reached::Undecided,
        Exports::Own(Bound::Unbound(line)) => (Reached::Undecided, line),
        Exports::Own(Bound::Imported(to, imported, line)) => (follow(modules, to, imported, route), Some(line)),
        Exports::Passes(passes) => walk(modules, passes, &name, route),
    };
    if matches!(reached, Reached::Declaration(_) | Reached::Undecided) {
        route.through.push(Passing { file, name, by });
    }
    reached
}

/// What a file passes `name` on from: its named `export … from` of the name
/// decides whatever it reaches, and its stars are read only when there is none.
fn walk<M: Modules>(modules: &M, passes: Passes<M::File, M::Line>, name: &str, route: &mut Route<M::File, M::Line>) -> (Reached<M::Declaration>, Option<M::Line>) {
    if let Some((hop, line)) = passes.named {
        let reached = match hop {
            Some((to, imported)) => step(modules, to, imported, route),
            None => Reached::Undecided,
        };
        return (reached, Some(line));
    }
    if name == "default" {
        return (Reached::Nothing, None);
    }
    // A star the reading cannot follow leaves the name undecided only once every
    // star is read: two that reach different declarations are ambiguous
    // wherever it stands among them.
    let mut reached: Option<M::Declaration> = None;
    let mut undecided = 0;
    let mut by = None;
    for (star, line) in passes.stars {
        match follow(modules, star, name.to_owned(), route) {
            Reached::Nothing => continue,
            Reached::Undecided => undecided += 1,
            Reached::Ambiguous => return (Reached::Ambiguous, None),
            Reached::Declaration(found) => {
                if reached.as_ref().is_some_and(|first| *first != found) {
                    return (Reached::Ambiguous, None);
                }
                reached = Some(found);
            }
        }
        by.get_or_insert(line);
    }
    route.forked |= undecided > 1 || (undecided == 1 && reached.is_some());
    let reached = match reached {
        _ if undecided > 0 => Reached::Undecided,
        Some(found) => Reached::Declaration(found),
        None => Reached::Nothing,
    };
    (reached, by)
}
