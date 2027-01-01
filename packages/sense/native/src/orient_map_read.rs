//! The reading the code map is folded from: which packages there are, which
//! files are source and which are the tests' side, how many files of one
//! package import another, and what each package is taken for.
//!
//! Everything comes from owners the checkout already has. The source index
//! owns what each file requests and what each request resolved to; git owns
//! what is tracked and, through `linguist-generated` and `linguist-vendored`,
//! what is output rather than source; the manifests own what a package is
//! called and what it declares it takes. Nothing here guesses a target the
//! index did not resolve, except a bare specifier naming a package of this
//! checkout, which is that package whatever file it lands on.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;
use regex::Regex;

use crate::chain_lookup::fold;
use crate::compact::Layer;
use crate::orient_map_closure::Closure;
use crate::orient_map_state::{Graph, State};
use crate::orient_map_tables::{bare, package_of, table, Context};
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::{parent, Package};
use crate::orient_map_inputs::{start, Start};
use crate::entrypoints::Entrypoint;

/// One package: a manifest with a name. A second manifest declaring a name
/// already taken keeps its place, not its name: `name (directory)`.
pub(crate) struct Named {
    pub name: String,
    pub directory: String,
}

pub(crate) struct Read {
    /// Every package, in code-unit order of name; the root's included.
    pub packages: Vec<Named>,
    /// Package names some manifest declares under `dependencies`,
    /// `peerDependencies` or `optionalDependencies`, and under `devDependencies`.
    pub depends: HashSet<String>,
    pub develops: HashSet<String>,
    /// Importer, provider, and how many source files of the importer take
    /// something from the provider; in code-unit order of both names.
    pub edges: Vec<(u32, u32, u32)>,
    /// Source files each package holds: counted, and not the tests' side.
    pub source: Vec<u32>,
    /// Test files importing into each package, once per file.
    pub tested: Vec<u32>,
    /// The names each package is taken for most, at most four, commonest first.
    pub head: Vec<Vec<String>>,
    /// Counted files whose requests could not be read against their parse:
    /// their edges are on the map, from the targets the index resolved, but
    /// not the names they take, and a request the index left unresolved is
    /// not answered by the bare specifier it was written as.
    pub unread: u32,
    /// Files the folded chain holds a record for.
    pub records: u32,
    /// Each package's runtime closure (`orient_map_closure.rs`).
    pub closures: Vec<Closure>,
    /// Every counted file that is not the tests' side, in code-unit order.
    pub shipped: Vec<String>,
    /// The tests' side files a catalog shows (`orient_map_catalogued.rs`), in
    /// code-unit order.
    pub catalogued: Vec<String>,
    /// Packages whose manifest offers no counted file of their own, so their
    /// shipped code starts at the files its own code never imports (`tests`).
    pub undeclared: Vec<bool>,
}

/// The folders test tools own by name: what they hold is the tests' side
/// whatever it is called, as Jest runs every script under `__tests__`.
macro_rules! tool_folders {
    () => {
        r"__tests?__|__mocks__|__fixtures?__|__jest__|__stories__|\.storybook"
    };
}
const TEST_TOOL_FOLDER: &str = concat!(r"(?i)(^|/)(", tool_folders!(), ")/");

/// What a path says of a file: a test, its fixtures, or the harness's config.
const TEST_BY_PATH: &str = concat!(r"(?i)\.(test|spec|stories|story|examples)\.[cm]?[jt]sx?$|(^|/)(", tool_folders!(), r"|fixtures|test|tests|test_helpers?|e2e|test-cases|[^/]*\.test)/|(^|/)[^/]*\.config\.[cm]?[jt]s$|(^|/)(vitest|jest|karma|playwright)[._-][^/]*$|(^|/)(setup[._-]?tests?|tests?[._-]?setup)\.[cm]?[jt]sx?$");
/// A `storybook/` directory inside a package holds its stories' decorators and
/// mocks, as Kibana's plugins keep them; read against the path inside the
/// package, so a package that is itself named `storybook` is not its own
/// stories' helper.
const STORIES_INSIDE: &str = r"(?i)(^|/)storybook/";
// TODO: a setup file is the runner's to name (`setupFiles`); the path is the
// fallback until the runner's configuration is read here, and nothing imports
// a setup file, so without it the file would read as a shipped entry.

/// What a path alone says of a file or a package: the tests' side by its path.
pub(crate) struct ByPath {
    by_path: Regex,
    stories_inside: Regex,
    tool_folder: Regex,
}

impl ByPath {
    pub(crate) fn new() -> Self {
        ByPath { by_path: Regex::new(TEST_BY_PATH).expect("the pattern is fixed"), stories_inside: Regex::new(STORIES_INSIDE).expect("the pattern is fixed"), tool_folder: Regex::new(TEST_TOOL_FOLDER).expect("the pattern is fixed") }
    }

    /// Whether the file at `path`, in the package at `directory`, is a test,
    /// its fixtures or the harness's config by its path.
    pub(crate) fn named(&self, path: &str, directory: &str) -> bool {
        let inside = if directory.is_empty() { Some(path) } else { path.strip_prefix(directory).and_then(|rest| rest.strip_prefix('/')) };
        self.by_path.is_match(path) || inside.is_some_and(|inside| self.stories_inside.is_match(inside))
    }

    /// Whether the file at `path` is the tests' side even where `entrypoints`
    /// declares it: its own name says so, or a folder a test tool owns does. A
    /// folder merely called `test` or `e2e` may be a page's address.
    pub(crate) fn surely(&self, path: &str) -> bool {
        let name = path.rsplit_once('/').map_or(path, |(_, name)| name);
        self.by_path.is_match(name) || self.tool_folder.is_match(path)
    }

    /// Whether the package at `directory` is a fixture: its manifest says what
    /// it offers the test that loads it, not what ships.
    pub(crate) fn fixture(&self, directory: &str) -> bool {
        !directory.is_empty() && self.by_path.is_match(&format!("{directory}/"))
    }
}

/// Each package's entries, as positions among `kept.len()` files, moved to
/// positions among the files `kept` keeps; and a fixture package's cleared.
pub(crate) fn kept_entries(mut entries: Vec<Vec<usize>>, kept: &[bool], shown: &[Named], by_path: &ByPath) -> Vec<Vec<usize>> {
    let mut positions = vec![None; kept.len()];
    for (next, (at, _)) in kept.iter().enumerate().filter(|(_, keep)| **keep).enumerate() {
        positions[at] = Some(next);
    }
    for (package, entry) in shown.iter().zip(entries.iter_mut()) {
        entry.retain_mut(|at| positions[*at].map(|next| *at = next).is_some());
        if by_path.fixture(&package.directory) {
            entry.clear();
        }
    }
    entries
}

/// One request of one counted file.
pub(crate) struct Request<'a> {
    pub(crate) to: Option<&'a str>,
    pub(crate) kind: &'a str,
    /// Whether the index stored the edge to `to` as an asset, a stylesheet's
    /// (`kind_for` in `specifier.rs`): code reaches it and does not take it.
    pub(crate) asset: bool,
    /// An `export … from`, `export type` included: it passes names on and takes none.
    pub(crate) republishes: bool,
    pub(crate) value: Option<&'a str>,
    /// The names it takes, by the rule in `names`.
    pub(crate) names: Vec<&'a str>,
}

pub(crate) struct File<'a> {
    pub(crate) path: &'a str,
    pub(crate) owner: u32,
    pub(crate) requests: Vec<Request<'a>>,
    /// Whether the requests were read against the file's parse.
    pub(crate) parsed: bool,
    /// Effective lines, as the parse stored them; absent when it stored none.
    pub(crate) lines: Option<u32>,
}

/// Every file's requests, packages and uses, read from the folded chain.
/// `listed` is what git tracks; without it the files are the ones the index
/// holds, and the manifests the ones beside them. `made` answers which files
/// are generated or vendored, asked only once every file's requests are read:
/// git takes as long to answer as the reading takes, so the two overlap.
/// `tsconfig` is the config the scan that built the index resolved under, so
/// a manifest's entry lands where that scan would have put it.
pub(crate) fn read(
    root: &str,
    layers: &[Layer],
    listed: Option<&[String]>,
    notes: &crate::orient_map_inputs::Notes,
    made: impl FnOnce() -> HashSet<String>,
    entrypoints: &[Entrypoint],
) -> Read {
    let beside_them;
    let paths = match listed {
        Some(paths) => paths,
        None => { beside_them = beside(root, fold(layers).keys().copied()); &beside_them }
    };
    finish(layers, start(root, layers, paths, notes), made, entrypoints).0
}

/// The expensive request and closure reading starts only after the independent
/// package-entry inputs have been checked by the publisher. Returns the
/// reading and the state an update starts from (`orient_map_state.rs`).
pub(crate) fn finish<'a>(layers: &'a [Layer<'a>], start: Start<'a>, made: impl FnOnce() -> HashSet<String>, entrypoints: &[Entrypoint]) -> (Read, State) {
    let Start { owners, mut crossings, entries, unfollowed, records, shown, by_name, .. } = start;
    let by_path = ByPath::new();
    let (manifests, shown) = crate::orient_map_inputs::numbered(owners.packages, &shown, &by_name);

    join_parses(layers, &mut crossings);
    let mut files: Vec<File> = crossings.par_iter().map(|crossing| requests(layers, crossing)).collect();
    let made = made();
    // Entries use the unfiltered table's positions: they are moved to the
    // counted files' before roots or counts consume them. A file git marks
    // output is kept by path, since an update resolves entries over it too.
    let kept: Vec<bool> = files.iter().map(|file| !made.contains(file.path)).collect();
    let made: Vec<String> = files.iter().zip(&kept).filter(|(_, keep)| !**keep).map(|(file, _)| file.path.to_owned()).collect();
    let entries = kept_entries(entries, &kept, &shown, &by_path);
    let mut at = 0;
    files.retain(|_| { at += 1; kept[at - 1] });

    let named_by_path: Vec<bool> = files.par_iter().map(|file| by_path.named(file.path, &shown[file.owner as usize].directory)).collect();
    let paths: Vec<String> = files.iter().map(|file| file.path.to_owned()).collect();
    let (out, leaves, loads) = {
        let context = context(&paths, &[], &[], &manifests);
        let out: Vec<Vec<usize>> = files.par_iter().enumerate().map(|(at, file)| out_of(file, at, &context)).collect();
        let mut leaves = Leaves::default();
        let loads: Vec<Vec<u32>> = files.iter().map(|file| loads_of(file, &context, &mut leaves)).collect();
        (out, leaves, loads)
    };
    let mut graph = Graph {
        paths,
        owner: files.iter().map(|file| file.owner).collect(),
        lines: files.iter().map(|file| file.lines).collect(),
        parsed: files.iter().map(|file| file.parsed).collect(),
        named: named_by_path,
        out,
        loads,
        leaves: leaves.keys,
        entries,
        unfollowed,
        entrypoints: entrypoints.to_vec(),
        roles: Default::default(),
        test: Vec::new(),
        roots: Vec::new(),
        catalogued: Vec::new(),
        closures: Vec::new(),
    };
    graph.walk();
    let tables = {
        let context = context(&graph.paths, &graph.owner, &graph.test, &manifests);
        let mut by_owner: Vec<Vec<usize>> = vec![Vec::new(); shown.len()];
        for (at, file) in files.iter().enumerate() {
            by_owner[file.owner as usize].push(at);
        }
        by_owner.par_iter().enumerate().map(|(a, own)| table(a as u32, own.iter().map(|&at| (at, &files[at])), &context)).collect()
    };
    let state = State { records, shown, manifests, graph, tables, made };
    (state.read(), state)
}

/// What a file's rows are read against: `owner` and `test` may be empty
/// while no file's package is asked.
pub(crate) fn context<'c>(paths: &'c [String], owner: &'c [u32], test: &'c [bool], manifests: &'c [Package]) -> Context<'c> {
    let directories = manifests.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    // The shallowest manifest declaring a name answers a bare specifier of it.
    let named = crate::package_owners::shallowest_first(manifests).into_iter().rev().map(|at| (manifests[at as usize].name.as_str(), at)).collect();
    Context { paths, owner, test, directories, named }
}

/// The counted files `file`, at `at`, imports through any request.
pub(crate) fn out_of(file: &File, at: usize, context: &Context) -> Vec<usize> {
    file.requests.iter().filter_map(|request| context.counted(request.to?)).filter(|&to| to != at).collect()
}

/// The targets a closure reaches with no counted file, numbered as first met.
#[derive(Default)]
pub(crate) struct Leaves {
    pub(crate) keys: Vec<String>,
    numbered: HashMap<String, u32>,
}

impl Leaves {
    pub(crate) fn of(keys: Vec<String>) -> Self {
        let numbered = keys.iter().enumerate().map(|(at, key)| (key.clone(), at as u32)).collect();
        Leaves { keys, numbered }
    }

    fn leaf(&mut self, key: String, counted: usize) -> u32 {
        let next = self.keys.len() as u32;
        let at = *self.numbered.entry(key.clone()).or_insert(next);
        if at == next {
            self.keys.push(key);
        }
        counted as u32 + at
    }
}

/// Whether `path` is a file of an installed package, not of the checkout.
pub(crate) fn installed(path: &str) -> bool {
    path.starts_with("node_modules/") || path.contains("/node_modules/")
}

/// What `file` loads at runtime, as the closure walks it. A target that is not
/// a counted file, a relative request the index left unresolved, and a bare
/// one naming a package of this checkout that it left unresolved are each a
/// node the walk reaches and cannot size. A bare request naming anything else
/// is an installed package, and a path under `node_modules` is one too:
/// neither is a file of the checkout.
pub(crate) fn loads_of(file: &File, context: &Context, leaves: &mut Leaves) -> Vec<u32> {
    let counted = context.paths.len();
    let mut to: Vec<u32> = Vec::new();
    for request in file.requests.iter().filter(|request| request.kind != "type") {
        let node = match (request.to, request.value) {
            (Some(path), _) if installed(path) => continue,
            (Some(path), _) => context.counted(path).map_or_else(|| leaves.leaf(path.to_owned(), counted), |at| at as u32),
            (None, Some(value)) if !bare(value) => leaves.leaf(format!("{}\0{value}", file.path), counted),
            (None, Some(value)) if context.named.contains_key(package_of(value)) => leaves.leaf(format!("\0{}", package_of(value)), counted),
            _ => continue,
        };
        to.push(node);
    }
    to
}

/// The file at `path` as the fold reads it, in package `owner`; `None` when
/// the chain holds no record of it.
pub(crate) fn file<'a>(layers: &'a [Layer<'a>], path: &str, owner: u32) -> Option<File<'a>> {
    let (spelled, at) = crate::chain_lookup::record(layers, path)?;
    let (stored, records) = (&layers[at.0].stored, &layers[at.0].records);
    let parse = stored.optional(records.digest.at(at.1)).and_then(|digest| crate::chain_lookup::parse(layers, digest, &crate::index::way(path)));
    Some(requests(layers, &Crossing { file: spelled, owner, others: Vec::new(), at, parse }))
}

/// One counted file's requests, each with its target and the names it takes:
/// a binding's imported name; a namespace's members read off it, or `*`; with
/// no binding, the members read off the request, or `*`.
pub(crate) fn requests<'a>(layers: &'a [Layer<'a>], crossing: &Crossing<'a>) -> File<'a> {
    let (record_layer, record_row) = crossing.at;
    let (stored, records) = (&layers[record_layer].stored, &layers[record_layer].records);
    let targets: Vec<Option<&str>> = if records.targets_present[record_row] == 1 {
        records.targets.range(record_row).map(|target| stored.optional(records.target_path.at(target))).collect()
    } else {
        Vec::new()
    };
    let assets: HashSet<&str> =
        records.edges_of(stored, record_row).into_iter().flatten().filter(|&(_, kind)| kind == "asset").map(|(to, _)| to).collect();
    let asset = |to: Option<&str>| to.is_some_and(|to| assets.contains(to));
    let file = |requests, parsed, lines| File { path: crossing.file, owner: crossing.owner, requests, parsed, lines };
    let unparsed = |targets: Vec<Option<&'a str>>| {
        file(targets.into_iter().map(|to| Request { to, kind: "", asset: asset(to), republishes: false, value: None, names: Vec::new() }).collect(), false, None)
    };
    let Some((parse_layer, parse_row)) = crossing.parse else { return unparsed(targets) };
    let (text, parses) = (&layers[parse_layer].stored, &layers[parse_layer].parses);
    let range = parses.requests.range(parse_row);
    if range.len() != targets.len() {
        return unparsed(targets);
    }
    let mut read: HashMap<usize, Vec<&str>> = HashMap::new();
    // A name off the module's `default` is that value's; the `default` read is the use.
    for member in parses.members.range(parse_row).filter(|&member| parses.member_through_default[member] == 0) {
        read.entry(parses.member_request.at(member) as usize).or_default().push(text.text(parses.member_name.at(member)));
    }
    let requests = range
        .zip(targets)
        .enumerate()
        .map(|(local, (request, to))| {
            let reads = read.get(&local).map(Vec::as_slice).unwrap_or(&[]);
            let bindings = parses.request_bindings.range(request);
            let mut names: Vec<&str> = Vec::new();
            if bindings.is_empty() {
                names.extend(if reads.is_empty() { &["*"][..] } else { reads });
            }
            for binding in bindings {
                match text.text(parses.binding_imported.at(binding)) {
                    "*" if !reads.is_empty() => names.extend(reads),
                    imported => names.push(imported),
                }
            }
            let kind = text.text(parses.request_kind.at(request));
            let republishes = parses.request_republishes[request] == 1;
            Request { to, kind, asset: asset(to), republishes, value: Some(text.text(parses.request_value.at(request))), names }
        })
        .collect();
    file(requests, true, parses.code_lines(parse_row))
}

/// The files the index holds, and every manifest in a directory above one of
/// them, in code-unit order: what git would have listed of them. A
/// manifest a sparse checkout leaves out of the disk is listed as a full
/// checkout lists it.
pub(crate) fn beside<'a>(root: &str, indexed: impl Iterator<Item = &'a str>) -> Vec<String> {
    let left_out = crate::git_store::LeftOutLazily::new(std::path::Path::new(root));
    let mut paths: Vec<String> = Vec::new();
    let mut directories: HashSet<&str> = HashSet::new();
    for path in indexed {
        paths.push(path.to_owned());
        let mut directory = parent(path);
        while directories.insert(directory) {
            if directory.is_empty() {
                break;
            }
            directory = parent(directory);
        }
    }
    #[cfg(test)]
    crate::package_owners::looked::add(root, directories.len());
    let manifests: Vec<String> = directories
        .par_iter()
        .flat_map_iter(|directory| crate::package_owners::manifests_in(directory))
        .filter(|manifest| std::path::Path::new(root).join(manifest).is_file() || left_out.holds(manifest))
        .collect();
    paths.extend(manifests);
    paths.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    paths.dedup();
    paths
}
