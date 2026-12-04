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
use crate::resolve::Resolvers;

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

/// What a path says of a file: a test, its fixtures, or the harness's config.
const TEST_BY_PATH: &str = r"(?i)\.(test|spec|stories|story|examples)\.[cm]?[jt]sx?$|(^|/)(__tests?__|__mocks__|__fixtures?__|__jest__|__stories__|\.storybook|fixtures|test|tests|test_helpers?|e2e|test-cases|[^/]*\.test)/|(^|/)[^/]*\.config\.[cm]?[jt]s$|(^|/)(vitest|jest|karma|playwright)[._-][^/]*$|(^|/)(setup[._-]?tests?|tests?[._-]?setup)\.[cm]?[jt]sx?$";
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
}

impl ByPath {
    pub(crate) fn new() -> Self {
        ByPath { by_path: Regex::new(TEST_BY_PATH).expect("the pattern is fixed"), stories_inside: Regex::new(STORIES_INSIDE).expect("the pattern is fixed") }
    }

    /// Whether the file at `path`, in the package at `directory`, is a test,
    /// its fixtures or the harness's config by its path.
    pub(crate) fn named(&self, path: &str, directory: &str) -> bool {
        let inside = if directory.is_empty() { Some(path) } else { path.strip_prefix(directory).and_then(|rest| rest.strip_prefix('/')) };
        self.by_path.is_match(path) || inside.is_some_and(|inside| self.stories_inside.is_match(inside))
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
    resolvers: &Resolvers,
    made: impl FnOnce() -> HashSet<String>,
) -> Read {
    let beside_them;
    let paths = match listed {
        Some(paths) => paths,
        None => { beside_them = beside(root, fold(layers).keys().copied()); &beside_them }
    };
    finish(layers, start(root, layers, paths, resolvers), made).0
}

/// The expensive request and closure reading starts only after the independent
/// package-entry inputs have been checked by the publisher. Returns the
/// reading and the state an update starts from (`orient_map_state.rs`).
pub(crate) fn finish<'a>(layers: &'a [Layer<'a>], start: Start<'a>, made: impl FnOnce() -> HashSet<String>) -> (Read, State) {
    let Start { owners, mut crossings, entries, records, shown, by_name, .. } = start;
    let by_path = ByPath::new();
    let mut taken: Vec<Option<Package>> = owners.packages.into_iter().map(Some).collect();
    let manifests: Vec<Package> = by_name.iter().map(|&owner| taken[owner as usize].take().expect("each package once")).collect();
    let shown: Vec<Named> = by_name
        .iter()
        .zip(&manifests)
        .map(|(&owner, package)| Named { name: shown[owner as usize].clone(), directory: package.directory.clone() })
        .collect();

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
/// while only the counted files and the packages are asked.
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

/// What `file` loads at runtime, as the closure walks it. A target that is not
/// a counted file, a relative request the index left unresolved, and a bare
/// one naming a package of this checkout that it left unresolved are each a
/// node the walk reaches and cannot size. A bare request naming anything else
/// is an installed package, and a path under `node_modules` is one too:
/// neither is a file of the checkout.
pub(crate) fn loads_of(file: &File, context: &Context, leaves: &mut Leaves) -> Vec<u32> {
    let counted = context.paths.len();
    let installed = |path: &str| path.starts_with("node_modules/") || path.contains("/node_modules/");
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

/// Which files are the tests' side, and where each package's shipped code
/// starts. The tests' side is a test by its path (`named`), and whatever a test
/// reaches that nothing shipped does; shipped is what the entries reach through
/// any request, a type's included, because the split is about who wrote the
/// file for whom. A package's entries are the files its manifest offers
/// (`declared`, by package, `orient_map_entries.rs`), and they ship with all
/// they reach whatever a path says of them: the manifest owns what a package
/// ships, and `jest.ts` offered as `./jest` is a runner's adapter, not a test.
/// Where it offers none that resolves, they are the files of it that no
/// shipped file of its own imports and that are not tests by their path —
/// another package taking a file is that file being used as an entry, and a
/// test importing one is it under test: the owner gave no answer, so one is
/// computed, `Read::undeclared` says so, and its walk stops at a test. The
/// entries are returned too, because a closure starts at them and follows only
/// what a runtime loads.
// TODO: this walks the index's targets alone, so a file a test reaches only
// through a specifier the index left unresolved can land on the wrong side;
// which files a test loaded is the recording's to say, and it is not read here.
pub(crate) fn tests(owner: &[u32], outgoing: &[Vec<usize>], named: &[bool], declared: &[Vec<usize>]) -> (Vec<bool>, Vec<usize>) {
    let files = owner.len();
    let mut imported = vec![false; files];
    for (from, to) in outgoing.iter().enumerate().filter(|&(from, _)| !named[from]) {
        for &to in to.iter().filter(|&&to| owner[to] == owner[from]) {
            imported[to] = true;
        }
    }
    let walk = |starts: Vec<usize>, stop: &dyn Fn(usize) -> bool| {
        let mut seen = vec![false; files];
        for &start in &starts {
            seen[start] = true;
        }
        let mut queue = starts;
        while let Some(at) = queue.pop() {
            for &to in &outgoing[at] {
                if !seen[to] && !stop(to) {
                    seen[to] = true;
                    queue.push(to);
                }
            }
        }
        seen
    };
    let offered: Vec<usize> = declared.iter().flatten().copied().collect();
    let unimported: Vec<usize> =
        (0..files).filter(|&at| !named[at] && !imported[at] && declared[owner[at] as usize].is_empty()).collect();
    // What the manifest offers ships with everything it loads, whatever a
    // path says; a computed entry's walk stops at a test, since no owner said
    // the test ships.
    let from_offered = walk(offered.clone(), &|_| false);
    let from_unimported = walk(unimported.clone(), &|at| named[at] || from_offered[at]);
    let shipped: Vec<bool> = from_offered.iter().zip(&from_unimported).map(|(&a, &b)| a || b).collect();
    let reached = walk((0..files).filter(|&at| named[at] && !shipped[at]).collect(), &|at| shipped[at]);
    ((0..files).map(|at| !shipped[at] && (named[at] || reached[at])).collect(), offered.into_iter().chain(unimported).collect())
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
    let file = |requests, parsed, lines| File { path: crossing.file, owner: crossing.owner, requests, parsed, lines };
    let unparsed = |targets: Vec<Option<&'a str>>| {
        file(targets.into_iter().map(|to| Request { to, kind: "", republishes: false, value: None, names: Vec::new() }).collect(), false, None)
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
            Request { to, kind, republishes, value: Some(text.text(parses.request_value.at(request))), names }
        })
        .collect();
    file(requests, true, parses.code_lines(parse_row))
}

/// The files the index holds, and every `package.json` in a directory above
/// one of them, in code-unit order: what git would have listed of them. A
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
    let manifests: Vec<String> = directories
        .par_iter()
        .map(|directory| if directory.is_empty() { "package.json".to_owned() } else { format!("{directory}/package.json") })
        .filter(|manifest| std::path::Path::new(root).join(manifest).is_file() || left_out.holds(manifest))
        .collect();
    paths.extend(manifests);
    paths.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    paths.dedup();
    paths
}
