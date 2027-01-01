//! What a fold of the code map leaves for the next update to start from: the
//! counted files as a graph of integers, each package's table, and what the
//! manifests said, kept beside the map in a binary file of its own.
//!
//! The steps over files that cross packages — which files are the tests' side,
//! which a catalog shows, how much each package pulls in at runtime — are
//! walks over this graph, so an update runs them over integers rather than
//! reading every file of the index again. Each package's table
//! (`orient_map_tables.rs`) is summed into what the steps over the package
//! graph read. The file is stamped with the manifest it was written for, and
//! the map's head names that stamp, so a file a stopped run left is not read.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use crate::bytes_codec::{In, Out};
use crate::orient_map_closure::{closures, Closure, Nodes};
use crate::orient_map_read::{Named, Read};
use crate::entrypoints::Entrypoint;
use crate::orient_map_roles::{Origin, Role, Root, Roles};
use crate::orient_map_tables::{sums, Table};
use crate::package_owners::Package;

/// The counted files and what each loads and imports.
#[derive(Clone)]
pub(crate) struct Graph {
    /// Every counted file, in code-unit order.
    pub(crate) paths: Vec<String>,
    pub(crate) owner: Vec<u32>,
    pub(crate) lines: Vec<Option<u32>>,
    pub(crate) parsed: Vec<bool>,
    /// A test, its fixtures or the harness's config, by its path.
    pub(crate) named: Vec<bool>,
    /// The counted files each imports, through any request, itself left out.
    pub(crate) out: Vec<Vec<usize>>,
    /// The nodes each loads at runtime (`loads` in `orient_map_read.rs`).
    pub(crate) loads: Vec<Vec<u32>>,
    /// The targets a walk reaches with no counted file, by key; node
    /// `paths.len() + n` is `leaves[n]`.
    pub(crate) leaves: Vec<String>,
    /// Each package's entries as its manifest offers them, by position.
    pub(crate) entries: Vec<Vec<usize>>,
    /// Whether each package offers code that leads to no file here, by position.
    pub(crate) unfollowed: Vec<bool>,
    /// The roots the root config's `entrypoints` declares (`orient_map_roles.rs`).
    pub(crate) entrypoints: Vec<Entrypoint>,
    /// Derived: each file's role, the tests' side, where shipped code starts, what catalogs show.
    pub(crate) roles: Roles,
    pub(crate) test: Vec<bool>,
    pub(crate) roots: Vec<usize>,
    pub(crate) catalogued: Vec<usize>,
    pub(crate) closures: Vec<Closure>,
}

impl Graph {
    /// The position of a counted file by path.
    pub(crate) fn file_index(&self, path: &str) -> Option<usize> {
        crate::order::index_of(&self.paths, path)
    }

    /// Walk the roles and the catalogs again, then the closures. The tests'
    /// side is a test and its support; where a package's closure starts is
    /// its manifest's entries, else what `entrypoints` declares in it and,
    /// outside the directories it names, the files its own code never imports.
    pub(crate) fn walk(&mut self) {
        let (roles, closure_roots) = crate::orient_map_roles::roles(&self.paths, &self.owner, &self.out, &self.named, &self.entries, &self.entrypoints);
        // Shipped is read off the roles once: what is not on the tests' side,
        // loose ends included (`orient_map_shipped.rs` says why).
        let test: Vec<bool> = roles.role.iter().map(|role| matches!(role, Role::Test | Role::Support)).collect();
        let roots: Vec<usize> = closure_roots.into_iter().flatten().collect();
        self.roles = roles;
        let paths: Vec<&str> = self.paths.iter().map(String::as_str).collect();
        let catalogued = crate::orient_map_catalogued::catalogued(&paths, &self.out, &self.named, &test);
        self.catalogued = catalogued.iter().filter_map(|path| self.file_index(path)).collect();
        (self.test, self.roots) = (test, roots);
        self.close();
    }

    /// Number the leaves again as first met in file order, keeping only those
    /// a file still loads: what a fold of the same files numbers.
    pub(crate) fn renumber(&mut self) {
        let counted = self.paths.len() as u32;
        let mut numbered: HashMap<u32, u32> = HashMap::new();
        let mut keys: Vec<String> = Vec::new();
        for loads in &mut self.loads {
            for node in loads.iter_mut().filter(|node| **node >= counted) {
                let next = keys.len() as u32;
                let at = *numbered.entry(*node).or_insert(next);
                if at == next {
                    keys.push(std::mem::take(&mut self.leaves[(*node - counted) as usize]));
                }
                *node = counted + at;
            }
        }
        self.leaves = keys;
    }

    /// Size each package's runtime closure again.
    pub(crate) fn close(&mut self) {
        let mut marked = vec![false; self.paths.len()];
        for &at in &self.roots {
            marked[at] = true;
        }
        let nodes = Nodes { lines: self.lines.clone(), owner: self.owner.clone(), roots: marked, outgoing: self.loads.clone(), leaves: self.leaves.len() as u32 };
        self.closures = closures(&nodes, self.entries.len());
    }

    /// Whether each package's manifest offers none of its files (`Read::undeclared`).
    pub(crate) fn undeclared(&self) -> Vec<bool> {
        self.entries.iter().map(Vec::is_empty).collect()
    }
}

/// Everything an update reads of the last fold.
pub(crate) struct State {
    /// Files the folded chain holds a record for.
    pub(crate) records: u32,
    /// Every package, in code-unit order of the name it is shown by.
    pub(crate) shown: Vec<Named>,
    /// What each package's manifest says, in the same order.
    pub(crate) manifests: Vec<Package>,
    pub(crate) graph: Graph,
    pub(crate) tables: Vec<Table>,
    /// Files that would be counted but that git marks output, in code-unit
    /// order: a manifest's entries are resolved over them, then dropped.
    pub(crate) made: Vec<String>,
}

impl State {
    /// The reading the map is folded from, summed from the tables.
    pub(crate) fn read(&self) -> Read {
        let sums = sums(&self.tables);
        let graph = &self.graph;
        Read {
            packages: self.shown.iter().map(|named| Named { name: named.name.clone(), directory: named.directory.clone() }).collect(),
            depends: self.manifests.iter().flat_map(|package| package.depends.iter().cloned()).collect(),
            develops: self.manifests.iter().flat_map(|package| package.develops.iter().cloned()).collect(),
            edges: sums.edges,
            source: sums.source,
            tested: sums.tested,
            head: sums.head,
            unread: sums.unread,
            records: self.records,
            closures: graph.closures.clone(),
            shipped: graph.paths.iter().zip(&graph.test).filter(|(_, &test)| !test).map(|(path, _)| path.clone()).collect(),
            catalogued: graph.catalogued.iter().map(|&at| graph.paths[at].clone()).collect(),
            undeclared: graph.undeclared(),
        }
    }
}

pub(crate) fn state_path(index: &str) -> String {
    format!("{index}.map.state")
}

/// The state kept beside the index at `index`, when it is the one stamped `stamp`.
pub(crate) fn read(index: &str, stamp: &str) -> Option<State> {
    let bytes = std::fs::read(state_path(index)).ok()?;
    let mut from = In::new(&bytes);
    (from.str()? == stamp).then_some(())?;
    decode(&mut from)
}

/// The state the map's head names beside the index at `index`, and whether it
/// answers for that index as it stands now; `None` when no head names one.
pub(crate) fn kept(index: &str) -> Option<(bool, State)> {
    let bytes = std::fs::read(state_path(index)).ok()?;
    let mut from = In::new(&bytes);
    let current = standing(index, from.str()?)?;
    Some((current, decode(&mut from)?))
}

/// Whether the state stamped `stamp` answers for the index at `index` as it
/// stands now; `None` when the map's head names no such state.
fn standing(index: &str, stamp: &str) -> Option<bool> {
    use crate::orient_map_head::{answering, Payload};
    let answers = answering(index, Payload::State, stamp);
    (answers != stamp).then_some(())?;
    Some(Some(answers) == crate::orient_map::manifest_digest(index))
}

/// The packages the state beside the index at `index` holds, when the map's
/// head names that state and answers for the index there now: what a question
/// takes a file's package from. They open the state, so only the bytes up to
/// their end are read, not the graph after them.
pub(crate) fn packages(index: &str) -> Option<Vec<Package>> {
    use std::io::Read as _;
    let mut file = std::fs::File::open(state_path(index)).ok()?;
    let (mut bytes, mut wanted, mut checked) = (Vec::new(), 1u64 << 16, false);
    loop {
        let asked = wanted - bytes.len() as u64;
        let ended = ((&mut file).take(asked).read_to_end(&mut bytes).ok()? as u64) < asked;
        let mut from = In::new(&bytes);
        let Some(written) = from.str() else { if ended { return None } wanted *= 4; continue };
        if !checked {
            standing(index, written)?.then_some(())?;
            checked = true;
        }
        if let Some((_, packages)) = from.u32().and_then(|_| opening(&mut from)) {
            return Some(packages);
        }
        if ended {
            return None;
        }
        wanted *= 4;
    }
}

/// The packages that open a state, after its record count: each as shown and as its manifest declares it.
fn opening(from: &mut In) -> Option<(Vec<Named>, Vec<Package>)> {
    let packages = from.list(|from| {
        let (name, directory, declared) = (from.string()?, from.string()?, from.string()?);
        let (depends, develops, offers) = (read_texts(from)?, read_texts(from)?, read_texts(from)?);
        Some((Named { name, directory: directory.clone() }, Package { directory, name: declared, depends, develops, offers }))
    })?;
    Some(packages.into_iter().unzip())
}

pub(crate) fn write(index: &str, stamp: &str, state: &State) -> Result<(), String> {
    let mut to = Out::default();
    to.str(stamp);
    encode(&mut to, state);
    crate::journey_output::replace(&state_path(index), &to.bytes)
}

fn texts(to: &mut Out, values: &[String]) {
    to.list(values, |to, value| to.str(value));
}

fn numbers(to: &mut Out, values: &[u32]) {
    to.list(values, |to, &value| to.u32(value));
}

fn positions(to: &mut Out, values: &[usize]) {
    to.list(values, |to, &at| to.u32(at as u32));
}

fn read_texts(from: &mut In) -> Option<Vec<String>> {
    from.list(In::string)
}

fn read_numbers(from: &mut In) -> Option<Vec<u32>> {
    from.list(In::u32)
}

fn read_positions(from: &mut In) -> Option<Vec<usize>> {
    from.list(|from| from.u32().map(|at| at as usize))
}

/// `u32::MAX` stands for a file with no stored size.
const UNSIZED: u32 = u32::MAX;

fn encode(to: &mut Out, state: &State) {
    to.u32(state.records);
    let packages: Vec<(&Named, &Package)> = state.shown.iter().zip(&state.manifests).collect();
    to.list(&packages, |to, (named, package)| {
        to.str(&named.name);
        to.str(&package.directory);
        to.str(&package.name);
        texts(to, &package.depends);
        texts(to, &package.develops);
        texts(to, &package.offers);
    });
    let graph = &state.graph;
    texts(to, &graph.paths);
    numbers(to, &graph.owner);
    to.list(&graph.lines, |to, lines| to.u32(lines.unwrap_or(UNSIZED)));
    let role = |at: usize| graph.roles.role.get(at).map_or(0, |role| *role as u32);
    let flags: Vec<u32> = graph.parsed.iter().zip(&graph.named).zip(&graph.test).enumerate().map(|(at, ((&parsed, &named), &test))| u32::from(parsed) | u32::from(named) << 1 | u32::from(test) << 2 | role(at) << 3).collect();
    numbers(to, &flags);
    to.list(&graph.out, |to, out| positions(to, out));
    to.list(&graph.loads, |to, loads| numbers(to, loads));
    texts(to, &graph.leaves);
    to.list(&graph.entries, |to, entries| positions(to, entries));
    to.list(&graph.unfollowed, |to, &unfollowed| to.u8(u8::from(unfollowed)));
    positions(to, &graph.roots);
    positions(to, &graph.catalogued);
    to.list(&graph.entrypoints, |to, entrypoint| { to.str(&entrypoint.directory); texts(to, &entrypoint.patterns); });
    to.list(&graph.roles.roots, |to, root| {
        to.u32(root.from as u32);
        to.u32(root.package.unwrap_or(u32::MAX));
        to.str(&root.declared);
        to.u32(root.starts);
    });
    to.list(&graph.roles.reach, |to, reach| numbers(to, reach));
    to.list(&graph.closures, |to, closure| {
        to.u64(closure.lines);
        to.u64(closure.own);
        to.u32(closure.files);
        to.u32(closure.unsized_files);
    });
    to.list(&state.tables, |to, table| {
        to.u32(table.source);
        to.u32(table.unread);
        to.list(&table.edges, |to, &(b, files)| { to.u32(b); to.u32(files); });
        to.list(&table.tested, |to, &(b, files)| { to.u32(b); to.u32(files); });
        to.list(&table.uses, |to, (b, name, files)| { to.u32(*b); to.str(name); to.u32(*files); });
    });
    texts(to, &state.made);
}

fn decode(from: &mut In) -> Option<State> {
    let records = from.u32()?;
    let (shown, manifests) = opening(from)?;
    let paths = read_texts(from)?;
    let owner = read_numbers(from)?;
    let lines = from.list(|from| from.u32().map(|lines| (lines != UNSIZED).then_some(lines)))?;
    let flags = read_numbers(from)?;
    let out = from.list(read_positions)?;
    let loads = from.list(read_numbers)?;
    let leaves = read_texts(from)?;
    let entries = from.list(read_positions)?;
    let unfollowed = from.list(|from| from.u8().map(|unfollowed| unfollowed != 0))?;
    let roots = read_positions(from)?;
    let catalogued = read_positions(from)?;
    let entrypoints = from.list(|from| Some(Entrypoint { directory: from.string()?, patterns: read_texts(from)? }))?;
    let rooted = from.list(|from| {
        let (origin, package, declared, starts) = (from.u32()?, from.u32()?, from.string()?, from.u32()?);
        Some(Root { from: *Origin::ALL.get(origin as usize)?, package: (package != u32::MAX).then_some(package), declared, starts })
    })?;
    let reach = from.list(read_numbers)?;
    let role = flags.iter().map(|flag| Role::ALL.get((flag >> 3 & 3) as usize).copied()).collect::<Option<Vec<Role>>>()?;
    let roles = Roles { role, roots: rooted, reach };
    let closures = from.list(|from| Some(Closure { lines: from.u64()?, own: from.u64()?, files: from.u32()?, unsized_files: from.u32()? }))?;
    let pair = |from: &mut In| Some((from.u32()?, from.u32()?));
    let tables = from.list(|from| {
        let (source, unread) = (from.u32()?, from.u32()?);
        let (edges, tested) = (from.list(pair)?, from.list(pair)?);
        let uses = from.list(|from| Some((from.u32()?, from.string()?, from.u32()?)))?;
        Some(Table { source, unread, edges, tested, uses })
    })?;
    let made = read_texts(from)?;
    let graph = Graph {
        paths,
        owner,
        lines,
        parsed: flags.iter().map(|flag| flag & 1 != 0).collect(),
        named: flags.iter().map(|flag| flag & 2 != 0).collect(),
        test: flags.iter().map(|flag| flag & 4 != 0).collect(),
        out,
        loads,
        leaves,
        entries,
        unfollowed,
        entrypoints,
        roles,
        roots,
        catalogued,
        closures,
    };
    from.done().then_some(State { records, shown, manifests, graph, tables, made })
}
