//! How much of a route to show, picked from how much there is: one part of a route drawn at up to five levels, each
//! finer than the one before — the packages it went through, the files, the declarations in each file, the steps with
//! other packages passed through, and every step. The reading is the finest level whose whole answer is under
//! [`BUDGET`] characters. At the level of steps, consecutive steps inside a package that is neither the test's own nor
//! one opened are one line naming the package, its steps and the declarations they were at.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::story_places::Place;
use crate::story_route::Stop;
use crate::story_view::{overview, FileVisits, Item};

/// Characters an answer stays under, or its part is drawn one level coarser.
pub(crate) const BUDGET: usize = 5000;

/// Consecutive steps inside a package the reading passes through.
pub(crate) struct Through {
    pub through: Rc<str>,
    pub steps: (u64, u64),
    /// The declarations the steps were at, in the order first reached.
    pub names: Vec<String>,
    pub depth: usize,
    pub before: bool,
}

/// A line of the steps level: a line, a gap, or steps passed through.
pub(crate) enum Passing<'a> {
    Item(Item<'a>),
    Through(Through),
}

/// A package on the route and the steps the case was in it.
#[derive(Clone)]
pub(crate) struct PackageVisits {
    pub package: Rc<str>,
    pub own: bool,
    pub files: usize,
    pub steps: Vec<u64>,
}

/// A file on the route, the step that loaded it, and the steps the case was in it; files come grouped by package.
#[derive(Clone)]
pub(crate) struct FileSteps {
    pub file: Rc<str>,
    pub package: Option<Rc<str>>,
    pub loaded_at: Option<u64>,
    pub steps: Vec<u64>,
}

/// One part of a route drawn at one level.
pub(crate) enum Drawing<'a> {
    Packages(Vec<PackageVisits>),
    Files(Vec<FileSteps>),
    Declarations(Vec<FileVisits>),
    Steps(Vec<Passing<'a>>, Vec<Rc<str>>),
    Every(Vec<Item<'a>>),
}

impl Drawing<'_> {
    pub fn level(&self) -> &'static str {
        match self {
            Drawing::Packages(_) => "packages",
            Drawing::Files(_) => "files",
            Drawing::Declarations(_) => "declarations",
            Drawing::Steps(..) => "steps",
            Drawing::Every(_) => "every step",
        }
    }
}

/// The package a file is in, where it is in one.
pub(crate) type PackageOf<'p> = dyn Fn(&str) -> Option<Rc<str>> + 'p;

/// Every level the part `lines` can be drawn at, coarsest first; packages only when the part is in more than one, and
/// steps with others passed through only when there is something to pass through.
pub(crate) fn drawings<'a>(lines: Vec<Item<'a>>, package_of: &PackageOf, open: &FxHashSet<Rc<str>>) -> Vec<Drawing<'a>> {
    let files = by_file(&lines, package_of);
    let packages = by_package(&files, open);
    let passing = pass_through(&lines, package_of, open);
    let mut passed: Vec<Rc<str>> = Vec::new();
    for line in &passing {
        if let Passing::Through(through) = line {
            if !passed.contains(&through.through) {
                passed.push(through.through.clone());
            }
        }
    }
    let mut out = Vec::new();
    if packages.len() > 1 {
        out.push(Drawing::Packages(packages));
    }
    out.push(Drawing::Files(files));
    out.push(Drawing::Declarations(overview(&lines)));
    if !passed.is_empty() {
        out.push(Drawing::Steps(passing, passed));
    }
    out.push(Drawing::Every(lines));
    out
}

/// The finest drawing whose answer, `sizes` long, is under the budget, or the coarsest when none is; the finest when
/// `whole` asks for every step.
pub(crate) fn pick(sizes: &[usize], whole: bool) -> usize {
    if whole {
        return sizes.len() - 1;
    }
    (0..sizes.len()).rev().find(|at| sizes[*at] < BUDGET).unwrap_or(0)
}

fn by_file(lines: &[Item], package_of: &PackageOf) -> Vec<FileSteps> {
    let mut files: Vec<(Rc<str>, Option<u64>, Vec<u64>)> = Vec::new();
    let mut at: FxHashMap<Rc<str>, usize> = FxHashMap::default();
    let mut file_of = |file: &Rc<str>, files: &mut Vec<(Rc<str>, Option<u64>, Vec<u64>)>| -> usize {
        *at.entry(file.clone()).or_insert_with(|| {
            files.push((file.clone(), None, Vec::new()));
            files.len() - 1
        })
    };
    for line in lines.iter().filter_map(Item::line) {
        let (Some(stop), Some(step)) = (line.stop, line.step) else { continue };
        match stop {
            Stop::Loaded { loaded, .. } => {
                for file in loaded {
                    let at = file_of(file, &mut files);
                    files[at].1.get_or_insert(step);
                }
            }
            Stop::Place { place, .. } => {
                let at = file_of(&place.file, &mut files);
                files[at].2.push(step);
            }
        }
    }
    let drawn: Vec<FileSteps> = files.into_iter().map(|(file, loaded_at, steps)| FileSteps { package: package_of(&file), file, loaded_at, steps }).collect();
    // Grouped by package, packages in the order first reached, files in each the same.
    let mut order: Vec<Option<Rc<str>>> = Vec::new();
    for file in &drawn {
        if !order.contains(&file.package) {
            order.push(file.package.clone());
        }
    }
    let mut keyed: Vec<(usize, usize, FileSteps)> = drawn.into_iter().enumerate().map(|(at, file)| (order.iter().position(|one| *one == file.package).unwrap(), at, file)).collect();
    keyed.sort_by_key(|(group, at, _)| (*group, *at));
    keyed.into_iter().map(|(_, _, file)| file).collect()
}

fn by_package(files: &[FileSteps], open: &FxHashSet<Rc<str>>) -> Vec<PackageVisits> {
    let mut packages: Vec<(Rc<str>, usize, FxHashSet<u64>)> = Vec::new();
    for file in files {
        let Some(home) = &file.package else { continue };
        let at = match packages.iter().position(|(name, ..)| name == home) {
            Some(at) => at,
            None => {
                packages.push((home.clone(), 0, FxHashSet::default()));
                packages.len() - 1
            }
        };
        packages[at].1 += 1;
        packages[at].2.extend(file.steps.iter().copied());
        packages[at].2.extend(file.loaded_at);
    }
    packages
        .into_iter()
        .map(|(name, count, steps)| {
            let mut steps: Vec<u64> = steps.into_iter().collect();
            steps.sort_unstable();
            PackageVisits { own: open.contains(&name), package: name, files: count, steps }
        })
        .collect()
}

/// The lines with each run of steps inside a package nobody opened drawn as one line.
fn pass_through<'a>(lines: &[Item<'a>], package_of: &PackageOf, open: &FxHashSet<Rc<str>>) -> Vec<Passing<'a>> {
    let owners = owners_of(lines, package_of);
    let mut out = Vec::new();
    let mut at = 0;
    while at < lines.len() {
        let (Item::Line(first), Some(owner)) = (&lines[at], &owners[at]) else {
            out.push(Passing::Item(lines[at].clone()));
            at += 1;
            continue;
        };
        if open.contains(owner) {
            out.push(Passing::Item(lines[at].clone()));
            at += 1;
            continue;
        }
        let mut steps: Vec<u64> = Vec::new();
        let mut names: Vec<String> = Vec::new();
        let mut named: FxHashSet<String> = FxHashSet::default();
        let mut end = at;
        while end < lines.len() {
            let Item::Line(next) = &lines[end] else { break };
            if owners[end].as_ref() != Some(owner) || next.before != first.before || next.heads.last() != first.heads.last() {
                break;
            }
            // A loop is taken whole: its head, and every line inside it.
            let mut last = end + 1;
            if next.step.is_none() {
                while last < lines.len() && inside(&lines[last], end) {
                    last += 1;
                }
            }
            for line in lines[end..last].iter().filter_map(Item::line) {
                steps.extend(line.step);
                if let Some(Stop::Place { place, .. }) = line.stop {
                    let name = name_of(place);
                    if named.insert(name.clone()) {
                        names.push(name);
                    }
                }
            }
            end = last;
        }
        if steps.len() == 1 && first.step.is_some() {
            out.push(Passing::Item(lines[at].clone()));
        } else {
            out.push(Passing::Through(Through { through: owner.clone(), steps: (steps[0], *steps.last().unwrap()), names, depth: first.depth, before: first.before }));
        }
        at = end;
    }
    out
}

/// The package each line is in: a step's own, and a loop's when every step inside it is in one.
fn owners_of(lines: &[Item], package_of: &PackageOf) -> Vec<Option<Rc<str>>> {
    let mut owners: Vec<Option<Rc<str>>> = lines
        .iter()
        .map(|line| match line.line().and_then(|line| line.stop) {
            None => None,
            Some(Stop::Place { place, .. }) => package_of(&place.file),
            Some(Stop::Loaded { loaded, .. }) => {
                let mut homes: Vec<Option<Rc<str>>> = Vec::new();
                for file in loaded {
                    let home = package_of(file);
                    if !homes.contains(&home) {
                        homes.push(home);
                    }
                }
                if homes.len() == 1 { homes.pop().unwrap() } else { None }
            }
        })
        .collect();
    // Inner loops first, so an outer loop reads its inner heads' answers.
    for head in (0..lines.len()).rev() {
        let Item::Line(line) = &lines[head] else { continue };
        if line.step.is_some() {
            continue;
        }
        let mut owner: Option<Rc<str>> = None;
        let mut one = true;
        let mut body = head + 1;
        while body < lines.len() && inside(&lines[body], head) {
            let next = lines[body].line().unwrap();
            if next.heads.last() == Some(&head) {
                if owners[body].is_none() || (owner.is_some() && owners[body] != owner) {
                    one = false;
                }
                if owner.is_none() {
                    owner = owners[body].clone();
                }
            }
            body += 1;
        }
        // A loop cut short by a gap is not known to be in one package.
        owners[head] = if one && (body == lines.len() || lines[body].line().is_some()) { owner } else { None };
    }
    owners
}

fn inside(line: &Item, head: usize) -> bool {
    line.line().is_some_and(|line| line.heads.contains(&head))
}

fn name_of(place: &Place) -> String {
    if place.name.is_empty() {
        format!("{} (top level)", &place.file[place.file.rfind('/').map_or(0, |slash| slash + 1)..])
    } else {
        place.name.to_string()
    }
}
