//! `rustCoverage`: which regions of the Rust reader's cut each test's counters
//! entered.
//!
//! A binary built with `-C instrument-coverage` carries rustc's coverage map, and
//! each run of it writes a `.profraw` of counters. Both are read here, in the
//! process, with no `llvm-cov`: a counted region is charged to the innermost
//! region `rust_cut` declares around its start, and a file is named by the id a
//! module journal carries, `path@digest`, so sense's fold cuts it again exactly
//! as it cuts a JavaScript module.
//!
//! The coverage map is read once for every profile, and only the functions of
//! the checkout's files are kept from it: a test binary is mostly its
//! dependencies, and a test runs few of the functions left. A profile is then
//! read only for the functions it counted.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use llvm_profparser::coverage::coverage_mapping::read_object_file;
use llvm_profparser::coverage::{Counter, CounterType, ExprKind, Expression};
use llvm_profparser::instrumentation_profile::parse;
use napi::bindgen_prelude::Uint32Array;
use napi_derive::napi;
use rayon::prelude::*;
use variance_sense_instrument::native::{Block, Cut, Kind, Utf16};

/// One file a test entered: its module id and the ordinals of the regions entered.
#[napi(object)]
pub struct RustEntered {
    pub id: String,
    pub ordinals: Uint32Array,
}

#[napi(object)]
pub struct RustCoverage {
    /// Counter-backed regions per test, or `None` when its profiles cannot be read.
    pub entered: Vec<Option<Vec<RustEntered>>>,
    /// Regions kept for file selection because compiling an executable can depend on them.
    pub inputs: Vec<RustEntered>,
}

/// The runtime regions each test entered, and compilation inputs for its test file.
///
/// A test's profiles are its own process's first, then those of the processes
/// it started, whose counts add to its own. `binaries` are the instrumented
/// executables the profiles were written by. A
/// file outside `root` is left out, since it is not the checkout's; one the cut
/// cannot parse is entered at its root alone, as a module the reader cannot parse
/// is, so an edit to it selects every test that entered it. A test with a
/// profile missing, empty or cut short, its own or a started process's, answers
/// `None`: that process left before its profile was written, so what the test
/// entered is not known.
///
/// `compiled` are the Rust files the tests' target was compiled from, its own
/// crate's and those of the workspace crates it links. `launched` carries inputs
/// of binaries a test may start. Where a readable run exists, the file's selection
/// also takes the roots of these inputs, including launched inputs if one ran.
/// Inputs with no mapped function are charged whole, as with a compile-time `const`.
#[napi(js_name = "rustCoverage", catch_unwind)]
pub fn rust_coverage(
    binaries: Vec<String>,
    profiles: Vec<Vec<String>>,
    root: String,
    compiled: Vec<String>,
    launched: Vec<String>,
) -> napi::Result<RustCoverage> {
    let counted: Vec<Option<Counts>> = profiles.par_iter().map(|profiles| Counts::read_all(profiles)).collect();
    let Some(version) = counted.iter().flatten().map(|counts| counts.version).next() else {
        return Ok(RustCoverage { entered: counted.iter().map(|_| None).collect(), inputs: Vec::new() });
    };
    let map = Map::read(&binaries, version, Path::new(&root), &compiled, &launched)?;
    let started = counted.iter().zip(&profiles).any(|(counts, profiles)| counts.is_some() && profiles.len() > 1);
    let entered = counted.par_iter().map(|counts| counts.as_ref().map(|counts| map.entered(counts))).collect();
    Ok(RustCoverage { entered, inputs: map.inputs(started) })
}

/// One profile's counters, by the function they count: its name hash and its hash.
struct Counts {
    version: u64,
    functions: HashMap<(u64, u64), Vec<u64>>,
}

impl Counts {
    /// A test's counts: its own profile's, with those of the processes it started
    /// added. None when any of them was not written whole.
    fn read_all(profiles: &[String]) -> Option<Counts> {
        let (own, started) = profiles.split_first()?;
        let mut counts = Counts::read(own)?;
        for other in started {
            for (key, values) in Counts::read(other)?.functions {
                counts.add(key, &values);
            }
        }
        Some(counts)
    }

    fn add(&mut self, key: (u64, u64), counts: &[u64]) {
        // A function counted twice, as a merge would, counts once with both.
        let summed = self.functions.entry(key).or_insert_with(|| vec![0; counts.len()]);
        if summed.len() == counts.len() {
            summed.iter_mut().zip(counts).for_each(|(sum, count)| *sum = sum.saturating_add(*count));
        }
    }

    /// None for a profile that was not written whole: one that carries no header
    /// has no version, and one whose runtime could not write its counters as
    /// they counted holds none, though every process of the workspace runs its
    /// entry.
    fn read(profile: &str) -> Option<Counts> {
        let parsed = parse(profile).ok()?;
        let version = parsed.version()?;
        let mut read = Counts { version, functions: HashMap::new() };
        for record in parsed.records() {
            let (Some(name), Some(hash)) = (record.name_hash, record.hash) else { continue };
            let counts = record.counts();
            if counts.iter().all(|count| *count == 0) {
                continue;
            }
            read.add((name, hash), counts);
        }
        (!read.functions.is_empty()).then_some(read)
    }
}

/// The coverage map of the binaries, narrowed to the functions of the checkout's files.
struct Map {
    files: Vec<File>,
    functions: Vec<Function>,
    /// What every test is charged for the files its target was compiled from: a file and its ordinals.
    compiled: Vec<(usize, Vec<u32>)>,
    /// What a test that started a process is charged for the files the binaries were compiled from.
    launched: Vec<(usize, Vec<u32>)>,
}

/// One function of the checkout, by the hashes a profile counts it under.
struct Function {
    key: (u64, u64),
    expressions: Vec<Expression>,
    /// Each region in one of the checkout's files: its counter, its file and where it starts.
    regions: Vec<(Counter, usize, usize, usize)>,
}

impl Map {
    fn read(binaries: &[String], version: u64, root: &Path, compiled: &[String], launched: &[String]) -> napi::Result<Map> {
        let mut files: Vec<File> = Vec::new();
        let mut at: HashMap<PathBuf, Option<usize>> = HashMap::new();
        let mut functions = Vec::new();
        for binary in binaries {
            let info = read_object_file(Path::new(binary), version)
                .map_err(|error| napi::Error::from_reason(format!("{binary}: {error}")))?;
            let mut paths: HashMap<u64, Vec<Option<usize>>> = HashMap::new();
            for function in &info.cov_fun {
                let ours = paths.entry(function.header.filenames_ref).or_insert_with(|| {
                    info.get_files_from_id(function.header.filenames_ref)
                        .into_iter()
                        .map(|path| {
                            *at.entry(path).or_insert_with_key(|path| {
                                File::read(path, root).map(|file| {
                                    files.push(file);
                                    files.len() - 1
                                })
                            })
                        })
                        .collect()
                });
                let regions: Vec<_> = function
                    .regions
                    .iter()
                    .filter_map(|region| {
                        let file = (*ours.get(region.file_id)?)?;
                        Some((region.count, file, region.loc.line_start, region.loc.column_start))
                    })
                    .collect();
                if regions.is_empty() {
                    continue;
                }
                functions.push(Function {
                    key: (function.header.name_hash, function.header.fn_hash),
                    expressions: function.expressions.clone(),
                    regions,
                });
            }
        }
        Ok(Map::charged(&mut files, &mut at, functions, root, compiled, launched))
    }

    /// The map, with what each test is charged for the files its target and the binaries were compiled from.
    fn charged(
        files: &mut Vec<File>,
        at: &mut HashMap<PathBuf, Option<usize>>,
        functions: Vec<Function>,
        root: &Path,
        compiled: &[String],
        launched: &[String],
    ) -> Map {
        let mapped: std::collections::HashSet<usize> =
            functions.iter().flat_map(|function| function.regions.iter().map(|region| region.1)).collect();
        let mut charge = |paths: &[String]| -> Vec<(usize, Vec<u32>)> {
            paths
                .iter()
                .filter_map(|path| {
                    let file = (*at.entry(PathBuf::from(path)).or_insert_with_key(|path| {
                        File::read(path, root).map(|file| {
                            files.push(file);
                            files.len() - 1
                        })
                    }))?;
                    // A file no counted function lies in runs only as a crate compiles: all of it is charged.
                    let ordinals = if mapped.contains(&file) { vec![0] } else { (0..files[file].blocks()).collect() };
                    Some((file, ordinals))
                })
                .collect()
        };
        let compiled = charge(compiled);
        let launched = charge(launched);
        Map { files: std::mem::take(files), functions, compiled, launched }
    }

    fn inputs(&self, started: bool) -> Vec<RustEntered> {
        let mut ordinals: Vec<Vec<u32>> = vec![Vec::new(); self.files.len()];
        for (file, charged) in self.compiled.iter().chain(if started { &self.launched[..] } else { &[] }) {
            ordinals[*file].extend(charged);
        }
        self.pack(ordinals)
    }

    fn entered(&self, counts: &Counts) -> Vec<RustEntered> {
        let mut ordinals: Vec<Vec<u32>> = vec![Vec::new(); self.files.len()];
        for function in &self.functions {
            let Some(counters) = counts.functions.get(&function.key) else { continue };
            let mut values = vec![None; function.expressions.len()];
            for (counter, file, line, column) in &function.regions {
                if value(*counter, counters, &function.expressions, &mut values) > 0 {
                    // rustc counts only function bodies, so a file entered had its root run too, as a module's load runs it.
                    ordinals[*file].push(0);
                    ordinals[*file].extend(self.files[*file].charged(*line, *column));
                }
            }
        }
        self.pack(ordinals)
    }

    fn pack(&self, ordinals: Vec<Vec<u32>>) -> Vec<RustEntered> {
        let mut entered: Vec<RustEntered> = ordinals
            .into_iter()
            .enumerate()
            .filter(|(_, ordinals)| !ordinals.is_empty())
            .map(|(file, mut ordinals)| {
                ordinals.sort_unstable();
                ordinals.dedup();
                RustEntered { id: self.files[file].id.clone(), ordinals: Uint32Array::new(ordinals) }
            })
            .collect();
        entered.sort_by(|left, right| left.id.cmp(&right.id));
        entered
    }
}

/// A counter's count: a counter of the profile's, or an expression over others,
/// worked out once per function with a stack rather than by recursion, since an
/// expression may stand on a long chain of others.
fn value(counter: Counter, counters: &[u64], expressions: &[Expression], values: &mut [Option<i64>]) -> i64 {
    let direct = |counter: Counter, values: &[Option<i64>]| match counter.kind {
        CounterType::Zero => Some(0),
        CounterType::ProfileInstrumentation => Some(counters.get(counter.id as usize).map_or(0, |count| *count as i64)),
        CounterType::Expression(_) => values.get(counter.id as usize).copied().unwrap_or(Some(0)),
    };
    if let Some(known) = direct(counter, values) {
        return known;
    }
    let mut pending = vec![counter.id as usize];
    while let Some(&at) = pending.last() {
        let expression = expressions[at];
        match (direct(expression.lhs, values), direct(expression.rhs, values)) {
            (Some(lhs), Some(rhs)) => {
                values[at] = Some(match expression.kind {
                    ExprKind::Add => lhs.saturating_add(rhs),
                    ExprKind::Subtract => lhs.saturating_sub(rhs),
                });
                pending.pop();
            }
            (lhs, rhs) => {
                // An expression is never its own operand, so this ends.
                if lhs.is_none() {
                    pending.push(expression.lhs.id as usize);
                }
                if rhs.is_none() {
                    pending.push(expression.rhs.id as usize);
                }
            }
        }
    }
    values[counter.id as usize].unwrap_or(0)
}

/// A Rust file of the checkout, cut once for every profile that entered it.
pub(crate) struct File {
    id: String,
    /// None for a file the cut cannot parse, whose root alone is charged.
    cut: Option<Cut>,
    /// Each `for`'s pattern, in the units the cut's blocks are in, and its body's block.
    bindings: Vec<crate::rust_cut::Binding>,
    /// The blocks that are closures, in order.
    closures: Vec<u32>,
    /// Where each line starts, in bytes.
    lines: Vec<usize>,
    utf16: Option<Utf16>,
}

impl File {
    pub(crate) fn read(path: &Path, root: &Path) -> Option<File> {
        let relative = path.strip_prefix(root).ok()?;
        let source = std::fs::read_to_string(path).ok()?;
        let (cut, mut bindings, closures) =
            crate::rust_cut::bound(&source).map_or((None, Vec::new(), Vec::new()), |shaped| (Some(shaped.cut), shaped.bindings, shaped.closures));
        let id = variance_sense_instrument::module_id(&relative.to_string_lossy().replace('\\', "/"), &source);
        let lines = std::iter::once(0).chain(source.match_indices('\n').map(|(at, _)| at + 1)).collect();
        let utf16 = (!source.is_ascii()).then(|| Utf16::new(&source));
        if let Some(table) = &utf16 {
            bindings.iter_mut().for_each(|binding| (binding.start, binding.end) = (table.at(binding.start), table.at(binding.end)));
        }
        Some(File { id, cut, bindings, closures, lines, utf16 })
    }

    /// The module id a journal and a story name it by, `path@digest`.
    pub(crate) fn id(&self) -> &str {
        &self.id
    }

    /// Its regions, or none where the cut refused it.
    pub(crate) fn cut(&self) -> Option<&Cut> {
        self.cut.as_ref()
    }

    /// The 1-based line a region's start, in UTF-16 code units, is on.
    pub(crate) fn line_of(&self, at: u32) -> usize {
        self.lines.partition_point(|start| self.utf16.as_ref().map_or(*start as u32, |table| table.at(*start as u32)) <= at)
    }

    /// A closure's number among the closures written in the function or closure around it, and how many closures
    /// deep it is; none for a block that is no closure.
    pub(crate) fn numbered(&self, ordinal: u32) -> Option<(usize, usize)> {
        let blocks = &self.cut.as_ref()?.blocks;
        // The function or closure a block is written in, through the loops between.
        let around = |at: u32| written_in(blocks, blocks.get(at as usize)?.owner?).map(|(function, _)| function);
        self.closures.binary_search(&ordinal).ok()?;
        let parent = around(ordinal);
        let number = self.closures.iter().take_while(|it| **it < ordinal).filter(|it| around(**it) == parent).count();
        let mut depth = 1;
        let mut at = parent;
        while let Some(outer) = at.filter(|it| self.closures.binary_search(it).is_ok()) {
            depth += 1;
            at = around(outer);
        }
        Some((number, depth))
    }

    /// How many blocks the cut declares, the root among them.
    pub(crate) fn blocks(&self) -> u32 {
        self.cut.as_ref().map_or(1, |cut| cut.blocks.len().max(1) as u32)
    }

    /// The innermost block around a region that starts at a 1-based line and byte column, where a `for`'s pattern
    /// is its body's: the item is bound once a round.
    pub(crate) fn charged(&self, line: usize, column: usize) -> Option<u32> {
        let byte = *self.lines.get(line.checked_sub(1)?)? + column.saturating_sub(1);
        let at = self.utf16.as_ref().map_or(byte as u32, |table| table.at(byte as u32));
        // A pattern holds no loop, so the one around a point is the only one.
        if let Some(binding) = self.bindings.iter().find(|binding| binding.start <= at && at < binding.end) {
            return Some(binding.body);
        }
        // Blocks are in pre-order, so the last one around a point is the innermost.
        self.cut.as_ref()?.blocks.iter().rposition(|block| block.start <= at && at < block.end).map(|ordinal| ordinal as u32)
    }
}


/// The function or closure block `at` is code of, itself when it is one, and the innermost loop between them: the
/// cut's owners chain a block to those it is written in, so this walks as deep as the block is, not across the file.
pub(crate) fn written_in(blocks: &[Block], mut at: u32) -> Option<(u32, Option<u32>)> {
    let mut body = None;
    loop {
        match blocks.get(at as usize)?.kind {
            Kind::Function => return Some((at, body)),
            Kind::Loop if body.is_none() => body = Some(at),
            _ => {}
        }
        at = blocks[at as usize].owner?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // The profile runtime creates the file as the process starts, so one that left early leaves it empty.
    #[test]
    fn a_profile_missing_or_empty_is_not_known() {
        let empty = std::env::temp_dir().join(format!("variance-empty-{}.profraw", std::process::id()));
        std::fs::write(&empty, b"").expect("the file is written");
        let profiles = vec![vec!["/nonexistent/aborted.profraw".into()], vec![empty.to_string_lossy().into_owned()]];
        let entered = rust_coverage(Vec::new(), profiles, "/".into(), Vec::new(), Vec::new());
        std::fs::remove_file(&empty).ok();
        let entered = entered.expect("an unreadable profile is no error");
        assert_eq!(entered.entered.len(), 2);
        assert!(entered.entered.iter().all(Option::is_none));
        assert!(entered.inputs.is_empty());
    }

    // A process of the workspace runs its entry at least, so a profile that counted nothing was not counted:
    // its runtime could not write its counters as they counted.
    #[test]
    fn a_profile_that_counted_nothing_is_not_known() {
        assert!(Counts::read(concat!(env!("CARGO_MANIFEST_DIR"), "/src/counted-nothing.profraw")).is_none());
    }

    // A `const` runs as the crate compiles and counts nothing, so a test is charged the files its target was compiled from:
    // a counted file at its root, one no counted function lies in whole, and a started binary's only when a process started.
    #[test]
    fn a_compiled_file_is_charged_though_no_counter_entered_it() {
        let root = std::env::temp_dir().join(format!("variance-rust-compiled-{}", std::process::id()));
        std::fs::create_dir_all(&root).expect("a scratch directory");
        let counted = "const fn limit() -> u32 { 3 }\nconst LIMIT: u32 = limit();\nfn runs() -> u32 { LIMIT }\n";
        let uncounted = "fn never() {}\nfn either() {}\n";
        let binary = "fn main() {}\n";
        for (name, source) in [("counted.rs", counted), ("uncounted.rs", uncounted), ("main.rs", binary)] {
            std::fs::write(root.join(name), source).expect("the file is written");
        }
        let path = |name: &str| root.join(name).to_string_lossy().into_owned();
        let mut files = vec![File::read(&root.join("counted.rs"), &root).expect("a file under the root")];
        let mut at = HashMap::from([(root.join("counted.rs"), Some(0))]);
        let functions = vec![Function { key: (1, 2), expressions: Vec::new(), regions: vec![(Counter::instrumentation(0), 0, 3, 1)] }];
        let map = Map::charged(&mut files, &mut at, functions, &root, &[path("counted.rs"), path("uncounted.rs")], &[path("main.rs")]);
        std::fs::remove_dir_all(&root).ok();
        let none = Counts { version: 0, functions: HashMap::new() };
        assert!(map.entered(&none).is_empty());
        let inputs = |started| -> Vec<(String, Vec<u32>)> {
            map.inputs(started).into_iter().map(|file| (file.id, file.ordinals.to_vec())).collect()
        };
        let id = |name: &str, source: &str| variance_sense_instrument::module_id(name, source);
        assert_eq!(inputs(false), vec![(id("counted.rs", counted), vec![0]), (id("uncounted.rs", uncounted), vec![0, 1, 2])]);
        assert!(inputs(true).contains(&(id("main.rs", binary), vec![0, 1])));
    }

    // As a JavaScript module the reader cannot parse: an edit to it selects every test that entered it.
    #[test]
    fn a_file_the_cut_refuses_is_entered_at_its_root() {
        let root = std::env::temp_dir().join(format!("variance-rust-coverage-{}", std::process::id()));
        std::fs::create_dir_all(&root).expect("a scratch directory");
        let source = "fn broken( {\n";
        std::fs::write(root.join("broken.rs"), source).expect("the file is written");
        let file = File::read(&root.join("broken.rs"), &root);
        std::fs::remove_dir_all(&root).ok();
        let file = file.expect("a file under the root is kept though the cut refuses it");
        let map = Map {
            files: vec![file],
            functions: vec![Function { key: (1, 2), expressions: Vec::new(), regions: vec![(Counter::instrumentation(0), 0, 1, 1)] }],
            compiled: Vec::new(),
            launched: Vec::new(),
        };
        let counts = Counts { version: 0, functions: HashMap::from([((1, 2), vec![1])]) };
        let entered = map.entered(&counts);
        assert_eq!(entered.len(), 1);
        assert_eq!(entered[0].id, variance_sense_instrument::module_id("broken.rs", source));
        assert_eq!(entered[0].ordinals.to_vec(), vec![0]);
    }

    // Spec 0077: a counter is charged to the innermost region around it, and a closure and a loop's body are regions,
    // so an edit inside a closure the test never called keeps that test out.
    #[test]
    fn a_counter_is_charged_to_the_loop_body_or_closure_it_is_in() {
        let root = std::env::temp_dir().join(format!("variance-rust-charge-{}", std::process::id()));
        std::fs::create_dir_all(&root).expect("a scratch directory");
        let source = "fn sum(items: &[u32]) -> u32 {\n    let mut total = 0;\n    for item in items {\n        total += item;\n    }\n    let twice = |x: u32| x * 2;\n    twice(total)\n}\n";
        std::fs::write(root.join("sum.rs"), source).expect("the file is written");
        let file = File::read(&root.join("sum.rs"), &root);
        std::fs::remove_dir_all(&root).ok();
        let map = Map {
            files: vec![file.expect("a file under the root")],
            functions: vec![Function {
                key: (1, 2),
                expressions: Vec::new(),
                regions: vec![(Counter::instrumentation(0), 0, 1, 1), (Counter::instrumentation(1), 0, 4, 9), (Counter::instrumentation(2), 0, 6, 26)],
            }],
            compiled: Vec::new(),
            launched: Vec::new(),
        };
        let ordinals = |counters: Vec<u64>| map.entered(&Counts { version: 0, functions: HashMap::from([((1, 2), counters)]) })[0].ordinals.to_vec();
        // The module, `sum`, `sum/for#0/body`, then `sum/twice`.
        assert_eq!(ordinals(vec![1, 2, 0]), vec![0, 1, 2]);
        assert_eq!(ordinals(vec![1, 2, 1]), vec![0, 1, 2, 3]);
    }
}
