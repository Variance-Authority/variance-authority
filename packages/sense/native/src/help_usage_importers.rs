//! Who imports one name out of a set of files, told apart by the file asked:
//! the answer `importers` composes from the walk in `help_importers.rs`.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use napi_derive::napi;

use super::importers_walk::{importers_from, Taken};
use super::NameUse;
use crate::compact::Layer;
use crate::help_in_file::{in_file, InFile};
use crate::help_members::members_exported;

/// Who imports each name asked out of the file asked with it, told apart by
/// the group asked, and what the files asked hold of it.
#[napi(object)]
pub struct Importers {
    /// Each group asked, in the order asked, with what a question about it
    /// alone would list.
    pub groups: Vec<Group>,
    /// Every line of one of the files asked about that uses the name asked of
    /// it, declared at its top level, by file in code units, then by line.
    pub in_file: Vec<InFile>,
}

/// One file asked about, and the name it exports what is asked under.
#[napi(object)]
pub struct Asked {
    pub file: String,
    pub name: String,
}

/// What one group asked about answers alone.
#[napi(object)]
pub struct Group {
    /// Every use of its names, ordered by the importing file in code units, then by line.
    pub uses: Vec<NameUse>,
    /// Every file that passes one of its names on with `export … from`, under
    /// the name it exports, in code-unit order; none of the group's own files.
    pub through: Vec<String>,
    /// Every namespace a file passes one of its names on inside, by file in
    /// code units, then by name: `export * as shout` passes `greet` as `shout.greet`.
    pub namespaces: Vec<Namespace>,
}

/// How a source file holds a name for certain, as a value: the name its import
/// binds, or where it reads the name off a module it holds.
pub(crate) struct Holding {
    pub at: String,
    /// The specifier as written.
    pub key: String,
    pub by: HeldBy,
}

pub(crate) enum HeldBy {
    Local(String),
    /// The names read off the module, the last the name itself, the line, and the line the module is asked for on.
    Member { path: Vec<String>, line: u32, through: u32 },
}

impl Holding {
    fn of(one: &Taken) -> Vec<Self> {
        let Taken { taken: used, local, ways, .. } = one;
        if used.kind != "source" || used.r#type || used.whole || used.through_default { return Vec::new() }
        let held = |by| Self { at: used.at.clone(), key: used.key.clone(), by };
        if used.through.is_none() { return vec![held(HeldBy::Local(local.clone()))] }
        ways.iter().map(|(path, through)| held(HeldBy::Member { path: path.clone(), line: used.line, through: *through })).collect()
    }
}

/// A namespace one file passes a name on inside: the name it exports the
/// namespace as, and the names read off it to reach the name, nearest first,
/// the last the name itself.
#[napi(object)]
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Namespace {
    pub at: String,
    pub name: String,
    pub members: Vec<String>,
}

/// Every import, by any file on the chain, of a name asked out of the file
/// asked with it: the bindings and member reads that take it through a request
/// the index resolved to that file. A relative import is read like one between
/// packages, which `usage` does not record. Each use's `key` is the specifier
/// as written, and its `name` the name it takes, which a re-export can rename.
///
/// What an `export … from` passes on is `passed_on`'s answer, the one the
/// package graph reads: that is no use, and the file that writes it is
/// followed instead under the name it exports, so an import through a barrel
/// is listed and the barrel is not. A bare `export *` passes a name on only
/// where ECMAScript's export resolution says it does (`star_passes`): never
/// `default`, never past the file's own export or named `export … from` of the
/// name, and never when another star reaches a different declaration. The
/// question is about source, so a type-only re-export passes its names on too,
/// and every use that came through one is a type use, whatever its importer
/// wrote. Each file is followed once per name, and once more when a value path
/// reaches a name a type-only one reached first, so a cycle of re-exports ends.
///
/// A file asked about that declares the name uses it by scope, not by import,
/// and the scan read those lines with its parse: they are `in_file`.
///
/// Each group asked is one origin, followed as one question: a file passing on
/// the names of two of its members is followed once. Each group's answer is
/// what it would answer alone, so the declarations of one name, each asked as
/// its own group, are told apart in one walk, a default export among them.
pub(crate) fn importers(owners: &crate::package_owners::Ownership, layers: &[Layer], asked: &[Vec<Asked>]) -> Importers {
    importers_holding(owners, layers, asked).0
}

/// [`importers`], and how each source file holds the names of each group.
pub(crate) fn importers_holding(owners: &crate::package_owners::Ownership, layers: &[Layer], asked: &[Vec<Asked>]) -> (Importers, Vec<Vec<Holding>>) {
    let mut origins: HashMap<String, HashMap<String, HashSet<usize>>> = HashMap::new();
    let mut by_name: HashMap<&str, Vec<String>> = HashMap::new();
    for (origin, group) in asked.iter().enumerate() {
        for one in group {
            origins.entry(one.file.clone()).or_default().entry(one.name.clone()).or_default().insert(origin);
            by_name.entry(one.name.as_str()).or_default().push(one.file.clone());
        }
    }
    let mut in_file: Vec<InFile> = by_name.into_iter().flat_map(|(name, files)| in_file(owners, layers, &files, name)).collect();
    in_file.sort_by(|a, b| crate::order::code_unit(&a.at, &b.at).then(a.line.cmp(&b.line)));
    let walked = importers_from(owners, layers, origins);
    let mut uses: Vec<Vec<NameUse>> = asked.iter().map(|_| Vec::new()).collect();
    let mut declared: HashMap<usize, HashSet<String>> = HashMap::new();
    let mut holdings: Vec<Vec<Holding>> = asked.iter().map(|_| Vec::new()).collect();
    for mut taken in walked.taken {
        holdings[taken.origin].extend(Holding::of(&taken));
        if !taken.implements.is_empty() {
            let members = declared.entry(taken.origin).or_insert_with(|| {
                asked[taken.origin].iter().flat_map(|one| members_exported(layers, &one.file, &one.name)).map(|member| member.name).collect()
            });
            let overrides = taken.implements.iter().filter(|(_, name)| members.contains(name)).map(|&(line, _)| line);
            if let Some(lines) = taken.taken.lines.as_mut() {
                lines.extend(overrides);
                lines.sort_unstable();
                lines.dedup();
            }
        }
        uses[taken.origin].push(taken.taken);
    }
    let mut through: Vec<Vec<String>> = asked.iter().map(|_| Vec::new()).collect();
    for (origin, passing) in walked.through {
        if !asked[origin].iter().any(|one| one.file == passing) { through[origin].push(passing); }
    }
    let mut namespaces: Vec<Vec<Namespace>> = asked.iter().map(|_| Vec::new()).collect();
    for (origin, inside) in walked.namespaces {
        namespaces[origin].push(inside);
    }
    let groups = uses
        .into_iter()
        .zip(through)
        .zip(namespaces)
        .map(|((mut uses, mut through), mut namespaces)| {
            uses.sort_by(|a, b| {
                crate::order::code_unit(&a.at, &b.at)
                    .then(a.line.cmp(&b.line))
                    .then_with(|| crate::order::code_unit(&a.name, &b.name))
                    .then_with(|| crate::order::code_unit(&a.key, &b.key))
                    // Two bindings of one name on one line differ by what they bind it to.
                    .then_with(|| crate::order::code_unit(a.local.as_deref().unwrap_or(""), b.local.as_deref().unwrap_or("")))
            });
            through.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
            namespaces.sort_unstable_by(|a, b| {
                crate::order::code_unit(&a.at, &b.at).then_with(|| crate::order::code_unit(&a.name, &b.name)).then_with(|| a.members.len().cmp(&b.members.len()))
            });
            Group { uses, through, namespaces }
        })
        .collect();
    (Importers { groups, in_file }, holdings)
}
