//! The grade of a function, and the median of every scope above it.
//!
//! A function is graded by how much of it the record says a case entered: `F` when none did, `E` when one entered
//! it, `D` when half its regions are entered and `C` when every one is. The doubled and tripled letters and `B`
//! and `A` read what the kept `proves` verdicts say and are not read here yet. A module is the median of its
//! functions, a folder of its modules and folders, and a project of its folders: a grade is an order, so the
//! median is taken by rank, and between two middle grades the lower one counts. Every scope carries the count of
//! functions at each grade beside its median, so a scope with half its functions at `F` does not hide behind it.

use std::collections::{BTreeMap, HashMap, HashSet};

use napi_derive::napi;

use crate::order::code_unit;
use crate::package_owners::parent;

#[path = "journey_grade_policy.rs"]
pub(crate) mod policy;
use policy::{Colour, FilePolicy, Policy};

/// The grades, lowest first: the position in this list is a grade's rank.
pub const GRADES: [&str; 12] = ["F", "E", "D", "C", "CC", "CCC", "B", "BB", "BBB", "A", "AA", "AAA"];

/// What `scopeFunctions` is asked of the folder tree: the grade a scope is below, and how many scopes to list.
pub struct Levels<'a> {
    pub target: Option<usize>,
    pub limit: usize,
    /// The folders to count by themselves.
    pub counted: Option<&'a [String]>,
}

/// The functions at each grade under one folder.
#[napi(object)]
pub struct ScopeCounts {
    /// The folder, as asked.
    pub path: String,
    /// In the order of the ladder from `F` to `AAA`; zero at every grade where the folder is recorded and no file of it is in a grade.
    pub counts: Vec<u32>,
}

/// One scope: a module, a folder, a package or the project, with the median of the level below it.
#[napi(object)]
pub struct ScopeGrade {
    /// The module's file, or the folder as the checkout spells it; `.` is the project.
    pub path: String,
    /// `module`, `folder`, `package` or `project`.
    pub level: String,
    pub median: String,
    /// The functions at each grade, in the order of the ladder from `F` to `AAA`.
    pub counts: Vec<u32>,
    pub colour: Option<String>,
    pub colour_from: Option<String>,
    pub provisional: Option<bool>,
}

/// The grade of what was asked, and the scopes under it that an answer lists.
#[napi(object)]
pub struct ScopeGrades {
    /// Absent when the requested scopes hold no eligible grade.
    pub median: Option<String>,
    pub counts: Vec<u32>,
    /// Under a target, the scopes below it, worst first; otherwise the asked scope and the level directly below it.
    /// bound: the `limit` the caller asked for
    pub scopes: Vec<ScopeGrade>,
    /// Each folder of `counted` that holds a recorded source file, in the order asked; absent where none was asked.
    /// bound: the folders the caller named
    pub counted: Option<Vec<ScopeCounts>>,
    /// How many scopes are below the target; zero where none was asked.
    pub below: u32,
    pub roles_read: Option<bool>,
    pub fix_history_complete: Option<bool>,
    /// How many recorded files of the area are in no grade because git ignores them; absent when none is.
    pub ignored: Option<u32>,
    /// `false` when git did not say of every recorded file whether it ignores it; absent otherwise.
    pub ignored_read: Option<bool>,
    pub provisional: Option<bool>,
}

/// One region of a function the record knows.
pub struct Inner {
    pub start: u32,
    pub end: u32,
    pub entered: bool,
}

/// The rank a record alone gives a function: `entered` is whether its own region was, `inner` the other regions it holds.
pub fn reach_rank(entered: bool, inner: &HashMap<u64, Inner>) -> usize {
    if !entered {
        return 0;
    }
    let total = inner.len() + 1;
    let seen = inner.values().filter(|one| one.entered).count() + 1;
    if seen == total {
        3
    } else if seen * 2 >= total {
        2
    } else {
        1
    }
}

/// The one requirement a function at `rank` still misses, as a word the caller words.
pub fn next_of(rank: usize) -> &'static str {
    match rank {
        0 => "enter",
        1 => "half",
        2 => "every",
        _ => "breaks",
    }
}

/// The rank of a grade named as the ladder spells it.
pub fn rank_of(grade: &str) -> Result<usize, String> {
    GRADES.iter().position(|one| *one == grade).ok_or_else(|| format!("`{grade}` is not a grade: {}", GRADES.join(", ")))
}

/// The median by rank: the lower of the two middle ones when there are two.
fn median(ranks: &mut [usize]) -> usize {
    ranks.sort_unstable();
    ranks[(ranks.len() - 1) / 2]
}

/// The project's path on the scope boundary, where its directory is empty.
fn scope_path(path: &str) -> &str {
    if path.is_empty() { "." } else { path }
}

fn within(path: &str, scopes: &[String]) -> bool {
    scopes.iter().any(|scope| {
        let scope = scope.trim_end_matches('/');
        scope == "." || path == scope || (path.starts_with(scope) && path.as_bytes().get(scope.len()) == Some(&b'/'))
    })
}

struct Node {
    median: usize,
    counts: [u32; 12],
    /// The medians of the scopes directly below it.
    below: Vec<usize>,
    module: bool,
    provisional: bool,
    has_below_target: bool,
}

/// The grade of the scopes `files` build, each file with the ranks of its functions.
pub(crate) fn grade_scopes(
    files: &HashMap<String, Vec<usize>>,
    scopes: &[String],
    levels: &Levels<'_>,
    policy: &Policy<'_>,
    rules: &HashMap<&str, FilePolicy>,
) -> ScopeGrades {
    let mut nodes: BTreeMap<String, Node> = BTreeMap::new();
    for (file, ranks) in files {
        if ranks.is_empty() {
            continue;
        }
        let mut counts = [0u32; 12];
        for &rank in ranks {
            counts[rank] += 1;
        }
        let at = median(&mut ranks.clone());
        let rule = &rules[file.as_str()];
        let provisional = rule.provisional;
        let has_below_target = !rule.flexible && levels.target.is_some_and(|target| counts[..target].iter().any(|&count| count > 0));
        nodes.insert(file.clone(), Node { median: at, counts, below: Vec::new(), module: true, provisional, has_below_target });
        // Every folder up to the project holds the file, whose counts it adds.
        let mut folder = parent(file);
        loop {
            let node = nodes.entry(folder.to_owned()).or_insert_with(|| Node { median: 0, counts: [0; 12], below: Vec::new(), module: false, provisional: false, has_below_target: false });
            node.provisional |= provisional;
            for (total, add) in node.counts.iter_mut().zip(counts) {
                *total += add;
            }
            if folder.is_empty() {
                break;
            }
            folder = parent(folder);
        }
    }
    // Deepest first, so each folder is read after everything under it.
    let mut order: Vec<String> = nodes.keys().cloned().collect();
    order.sort_unstable_by(|a, b| depth(b).cmp(&depth(a)).then_with(|| code_unit(a, b)));
    for path in &order {
        let node = nodes.get_mut(path).unwrap();
        if !node.module {
            node.median = median(&mut std::mem::take(&mut node.below));
        }
        let (at, has_below_target) = (node.median, node.has_below_target);
        if !path.is_empty() {
            let up = nodes.get_mut(parent(path)).unwrap();
            up.below.push(at);
            up.has_below_target |= has_below_target;
        }
    }
    // What was asked: the one scope, or the median of the several.
    let asked: Vec<&String> = nodes.keys().filter(|path| scopes.iter().any(|scope| scope.trim_end_matches('/') == scope_path(path))).collect();
    // A folder asked with its parent is already in the parent's answer.
    let asked: Vec<&String> = asked.iter().copied().filter(|path| {
        !asked.iter().any(|up| up != path && (up.is_empty() || within(path, std::slice::from_ref(up))))
    }).collect();
    let (root_median, root_counts) = {
        let mut ranks: Vec<usize> = asked.iter().map(|path| nodes[*path].median).collect();
        let mut counts = [0u32; 12];
        for path in &asked {
            for (total, add) in counts.iter_mut().zip(nodes[*path].counts) {
                *total += add;
            }
        }
        ((!ranks.is_empty()).then(|| median(&mut ranks)), counts)
    };
    let mut listed: Vec<_> = nodes.iter().filter_map(|(path, node)| {
        let shown = scope_path(path);
        let (level, colour) = policy.scope(path, node.module, rules);
        let include = match levels.target {
            Some(target) => node.median < target && node.has_below_target && within(shown, scopes) && !colour.is_some_and(|one| one.value == Colour::Flexible),
            None => asked.contains(&path) || (within(shown, scopes) && asked.iter().any(|one| parent(path) == one.as_str())),
        };
        include.then_some((shown, node, colour, level))
    }).collect();
    listed.sort_unstable_by(|a, b| {
        let priority = |one: Option<Colour>| one.map_or(2, |colour| colour as u8);
        let order = match (levels.target, a.2, b.2) {
            (Some(_), None, None) | (None, _, _) => a.1.median.cmp(&b.1.median),
            _ => priority(a.2.map(|one| one.value)).cmp(&priority(b.2.map(|one| one.value))),
        };
        order.then_with(|| code_unit(a.0, b.0))
    });
    let below = if levels.target.is_some() { listed.len() as u32 } else { 0 };
    ScopeGrades {
        median: root_median.map(|rank| GRADES[rank].to_owned()),
        counts: root_counts.to_vec(),
        scopes: listed.into_iter().take(levels.limit).map(|(path, node, colour, level)| ScopeGrade {
            path: path.to_owned(),
            level: level.to_owned(),
            median: GRADES[node.median].to_owned(),
            counts: node.counts.to_vec(),
            colour: colour.map(|one| one.value.word().to_owned()),
            colour_from: colour.map(|one| one.from().to_owned()),
            provisional: node.provisional.then_some(true),
        }).collect(),
        counted: levels.counted.map(|asked| {
            let recorded: HashSet<&str> = rules.keys().flat_map(|file| std::iter::successors(Some(parent(file)), |one| (!one.is_empty()).then(|| parent(one)))).collect();
            asked.iter().filter_map(|path| {
                let folder = path.trim_end_matches('/');
                let folder = if folder == "." { "" } else { folder };
                let counts = nodes.get(folder).map(|node| node.counts).or_else(|| recorded.contains(folder).then_some([0; 12]))?;
                Some(ScopeCounts { path: path.clone(), counts: counts.to_vec() })
            }).collect()
        }),
        below,
        roles_read: policy.roles_read(),
        fix_history_complete: policy.history_complete(),
        ignored: policy.ignored(),
        ignored_read: policy.ignored_read(),
        provisional: asked.iter().any(|path| nodes[*path].provisional).then_some(true),
    }
}

fn depth(path: &str) -> usize {
    if path.is_empty() { 0 } else { path.matches('/').count() + 1 }
}

/// One source region of a module as one record reads it, for the walk that gives each to the function around it.
pub struct Cell {
    pub start: u32,
    pub end: u32,
    pub key: u64,
    pub entered: bool,
    /// `Some` for a function region, with the function it is when one was framed.
    pub function: Option<Option<usize>>,
    pub module: bool,
}

pub fn keyed(kind: &str, name: &str, path: &str, nth: u32) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (kind, name, path, nth).hash(&mut hasher);
    hasher.finish()
}
