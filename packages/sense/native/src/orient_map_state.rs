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

use crate::orient_map_closure::{closures, Closure, Nodes};
use crate::orient_map_read::{Named, Read};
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
    /// Derived: the tests' side, where shipped code starts, what catalogs show.
    pub(crate) test: Vec<bool>,
    pub(crate) roots: Vec<usize>,
    pub(crate) catalogued: Vec<usize>,
    pub(crate) closures: Vec<Closure>,
}

impl Graph {
    /// Walk the tests' side and the catalogs again, then the closures.
    pub(crate) fn walk(&mut self) {
        let (test, roots) = crate::orient_map_read::tests(&self.owner, &self.out, &self.named, &self.entries);
        let paths: Vec<&str> = self.paths.iter().map(String::as_str).collect();
        let catalogued = crate::orient_map_catalogued::catalogued(&paths, &self.out, &self.named, &test);
        self.catalogued = catalogued.iter().filter_map(|path| paths.binary_search_by(|probe| crate::order::code_unit(probe, path)).ok()).collect();
        (self.test, self.roots) = (test, roots);
        self.close();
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
            undeclared: graph.entries.iter().map(Vec::is_empty).collect(),
        }
    }
}

fn state_path(index: &str) -> String {
    format!("{index}.map.state")
}

/// The state kept beside the index at `index`, when it is the one stamped `stamp`.
pub(crate) fn read(index: &str, stamp: &str) -> Option<State> {
    let bytes = std::fs::read(state_path(index)).ok()?;
    let mut from = Reader { bytes: &bytes, at: 0 };
    (from.text()? == stamp).then_some(())?;
    decode(&mut from)
}

pub(crate) fn write(index: &str, stamp: &str, state: &State) -> Result<(), String> {
    let mut to = Writer(Vec::new());
    to.text(stamp);
    encode(&mut to, state);
    crate::journey_output::replace(&state_path(index), &to.0)
}

struct Writer(Vec<u8>);

impl Writer {
    fn number(&mut self, value: u32) {
        self.0.extend_from_slice(&value.to_le_bytes());
    }
    fn wide(&mut self, value: u64) {
        self.0.extend_from_slice(&value.to_le_bytes());
    }
    fn text(&mut self, value: &str) {
        self.number(value.len() as u32);
        self.0.extend_from_slice(value.as_bytes());
    }
    fn texts(&mut self, values: &[String]) {
        self.number(values.len() as u32);
        values.iter().for_each(|value| self.text(value));
    }
    fn numbers(&mut self, values: impl ExactSizeIterator<Item = u32>) {
        self.number(values.len() as u32);
        values.for_each(|value| self.number(value));
    }
    fn lists(&mut self, lists: &[Vec<usize>]) {
        self.number(lists.len() as u32);
        lists.iter().for_each(|list| self.numbers(list.iter().map(|&at| at as u32)));
    }
}

struct Reader<'b> {
    bytes: &'b [u8],
    at: usize,
}

impl Reader<'_> {
    fn take(&mut self, length: usize) -> Option<&[u8]> {
        let taken = self.bytes.get(self.at..self.at.checked_add(length)?)?;
        self.at += length;
        Some(taken)
    }
    fn number(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn wide(&mut self) -> Option<u64> {
        Some(u64::from_le_bytes(self.take(8)?.try_into().ok()?))
    }
    fn text(&mut self) -> Option<String> {
        let length = self.number()? as usize;
        String::from_utf8(self.take(length)?.to_vec()).ok()
    }
    fn texts(&mut self) -> Option<Vec<String>> {
        (0..self.number()?).map(|_| self.text()).collect()
    }
    fn numbers(&mut self) -> Option<Vec<u32>> {
        (0..self.number()?).map(|_| self.number()).collect()
    }
    fn lists(&mut self) -> Option<Vec<Vec<usize>>> {
        (0..self.number()?).map(|_| Some(self.numbers()?.into_iter().map(|at| at as usize).collect())).collect()
    }
}

/// `u32::MAX` stands for a file with no stored size.
const UNSIZED: u32 = u32::MAX;

fn encode(to: &mut Writer, state: &State) {
    to.number(state.records);
    to.number(state.shown.len() as u32);
    for (named, package) in state.shown.iter().zip(&state.manifests) {
        to.text(&named.name);
        to.text(&package.directory);
        to.text(&package.name);
        to.texts(&package.depends);
        to.texts(&package.develops);
        to.texts(&package.offers);
    }
    let graph = &state.graph;
    to.texts(&graph.paths);
    to.numbers(graph.owner.iter().copied());
    to.numbers(graph.lines.iter().map(|lines| lines.unwrap_or(UNSIZED)));
    to.numbers(graph.parsed.iter().zip(&graph.named).zip(&graph.test).map(|((&parsed, &named), &test)| u32::from(parsed) | u32::from(named) << 1 | u32::from(test) << 2));
    to.lists(&graph.out);
    to.number(graph.loads.len() as u32);
    graph.loads.iter().for_each(|loads| to.numbers(loads.iter().copied()));
    to.texts(&graph.leaves);
    to.lists(&graph.entries);
    to.numbers(graph.roots.iter().map(|&at| at as u32));
    to.numbers(graph.catalogued.iter().map(|&at| at as u32));
    for closure in &graph.closures {
        to.wide(closure.lines);
        to.wide(closure.own);
        to.number(closure.files);
        to.number(closure.unsized_files);
    }
    for table in &state.tables {
        to.number(table.source);
        to.number(table.unread);
        to.numbers(table.edges.iter().flat_map(|&(b, files)| [b, files]).collect::<Vec<_>>().into_iter());
        to.numbers(table.tested.iter().flat_map(|&(b, files)| [b, files]).collect::<Vec<_>>().into_iter());
        to.number(table.uses.len() as u32);
        for (b, name, files) in &table.uses {
            to.number(*b);
            to.text(name);
            to.number(*files);
        }
    }
}

fn decode(from: &mut Reader) -> Option<State> {
    let records = from.number()?;
    let n = from.number()? as usize;
    let (mut shown, mut manifests) = (Vec::with_capacity(n), Vec::with_capacity(n));
    for _ in 0..n {
        let name = from.text()?;
        let directory = from.text()?;
        let declared = from.text()?;
        let (depends, develops, offers) = (from.texts()?, from.texts()?, from.texts()?);
        shown.push(Named { name, directory: directory.clone() });
        manifests.push(Package { directory, name: declared, depends, develops, offers });
    }
    let paths = from.texts()?;
    let owner = from.numbers()?;
    let lines = from.numbers()?.into_iter().map(|lines| (lines != UNSIZED).then_some(lines)).collect();
    let flags = from.numbers()?;
    let out = from.lists()?;
    let loads = (0..from.number()?).map(|_| from.numbers()).collect::<Option<Vec<_>>>()?;
    let leaves = from.texts()?;
    let entries = from.lists()?;
    let roots = from.numbers()?.into_iter().map(|at| at as usize).collect();
    let catalogued = from.numbers()?.into_iter().map(|at| at as usize).collect();
    let closures = (0..n)
        .map(|_| Some(Closure { lines: from.wide()?, own: from.wide()?, files: from.number()?, unsized_files: from.number()? }))
        .collect::<Option<Vec<_>>>()?;
    let pairs = |list: Vec<u32>| list.as_chunks::<2>().0.iter().map(|&[a, b]| (a, b)).collect();
    let tables = (0..n)
        .map(|_| {
            let (source, unread) = (from.number()?, from.number()?);
            let (edges, tested) = (pairs(from.numbers()?), pairs(from.numbers()?));
            let uses = (0..from.number()?).map(|_| Some((from.number()?, from.text()?, from.number()?))).collect::<Option<Vec<_>>>()?;
            Some(Table { source, unread, edges, tested, uses })
        })
        .collect::<Option<Vec<_>>>()?;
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
        roots,
        catalogued,
        closures,
    };
    (from.at == from.bytes.len()).then_some(State { records, shown, manifests, graph, tables })
}
