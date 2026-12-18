//! A route read a part at a time: every stop numbered as a step in the order the case reached it, read as an overview
//! naming each file and the declarations in it with the steps it was there, as the windows of the route through one
//! file, or as the steps around one step. The step number is the whole of the connection between the parts: the stop
//! before a step is where the case came from, not a caller.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::FxHashMap;

use crate::story_fold::Step;
use crate::story_route::{Route, Stop};

/// One line of a numbered route: a stop with its step, or the head of a loop.
#[derive(Clone, Debug)]
pub(crate) struct Line<'a> {
    /// Absent on the head of a loop, which is not a stop.
    pub step: Option<u64>,
    /// How many loops this line is inside.
    pub depth: usize,
    /// Whether the runner ran it outside the case, just before it.
    pub before: bool,
    pub stop: Option<&'a Stop>,
    /// On the head of a loop, how many times it went round in all.
    pub times: Option<u64>,
    /// On the head of a loop, the first and last step inside it.
    pub span: Option<(u64, u64)>,
    /// Indices of the heads of the loops this line is inside, outermost first.
    pub heads: Rc<[usize]>,
}

/// A line of a part of a route: a line, or the steps a window leaves out, with how many of the loops it shows they sit inside.
#[derive(Clone, Debug)]
pub(crate) enum Item<'a> {
    Line(Line<'a>),
    Gap { gap: (u64, u64), depth: usize },
}

impl<'a> Item<'a> {
    pub fn line(&self) -> Option<&Line<'a>> {
        match self {
            Item::Line(line) => Some(line),
            Item::Gap { .. } => None,
        }
    }
}

/// Every stop numbered, the steps before the case first.
pub(crate) fn numbered(route: &Route) -> Vec<Line<'_>> {
    fn walk<'a>(steps: &'a [Step<Stop>], before: bool, heads: &Rc<[usize]>, lines: &mut Vec<Line<'a>>, step: &mut u64) {
        for each in steps {
            match each {
                Step::Repeat(body, times) => {
                    let head = lines.len();
                    let first = *step + 1;
                    lines.push(Line { step: None, depth: heads.len(), before, stop: None, times: Some(*times), span: None, heads: heads.clone() });
                    let inner: Rc<[usize]> = heads.iter().copied().chain([head]).collect();
                    walk(body, before, &inner, lines, step);
                    lines[head].span = Some((first, *step));
                }
                Step::Token(stop) => {
                    *step += 1;
                    lines.push(Line { step: Some(*step), depth: heads.len(), before, stop: Some(stop), times: None, span: None, heads: heads.clone() });
                }
            }
        }
    }
    let mut lines = Vec::new();
    let mut step = 0;
    let none: Rc<[usize]> = Rc::from([]);
    walk(&route.before, true, &none, &mut lines, &mut step);
    walk(&route.route, false, &none, &mut lines, &mut step);
    lines
}

/// A declaration and the steps the case was there, with how many times the repeat each step is inside went round.
pub(crate) struct Visit {
    pub name: Rc<str>,
    pub kind: Rc<str>,
    pub lines: Option<(u32, u32)>,
    pub steps: Vec<u64>,
    pub passes: Vec<u64>,
}

/// A file on the route, the step that loaded it, and the declarations visited in it.
pub(crate) struct FileVisits {
    pub file: Rc<str>,
    pub loaded_at: Option<u64>,
    pub declarations: Vec<Visit>,
}

/// Every file in the order the case first reached it, each declaration in the order it was first visited.
pub(crate) fn overview(lines: &[Item]) -> Vec<FileVisits> {
    let mut files: Vec<FileVisits> = Vec::new();
    let mut file_at: FxHashMap<Rc<str>, usize> = FxHashMap::default();
    let mut declaration_at: Vec<FxHashMap<(Rc<str>, Option<(u32, u32)>), usize>> = Vec::new();
    let mut file_of = |file: &Rc<str>, files: &mut Vec<FileVisits>, declaration_at: &mut Vec<_>| -> usize {
        *file_at.entry(file.clone()).or_insert_with(|| {
            files.push(FileVisits { file: file.clone(), loaded_at: None, declarations: Vec::new() });
            declaration_at.push(FxHashMap::default());
            files.len() - 1
        })
    };
    for line in lines.iter().filter_map(Item::line) {
        let (Some(stop), Some(step)) = (line.stop, line.step) else { continue };
        match stop {
            Stop::Loaded { loaded, .. } => {
                for file in loaded {
                    let at = file_of(file, &mut files, &mut declaration_at);
                    files[at].loaded_at.get_or_insert(step);
                }
            }
            Stop::Place { place, .. } => {
                let at = file_of(&place.file, &mut files, &mut declaration_at);
                let passes = line.heads.last().map_or(1, |head| lines[*head].line().and_then(|head| head.times).unwrap_or(1));
                let key = (place.name.clone(), place.lines);
                match declaration_at[at].get(&key) {
                    Some(known) => {
                        let visit = &mut files[at].declarations[*known];
                        visit.steps.push(step);
                        visit.passes.push(passes);
                    }
                    None => {
                        declaration_at[at].insert(key, files[at].declarations.len());
                        files[at].declarations.push(Visit { name: place.name.clone(), kind: place.kind.clone(), lines: place.lines, steps: vec![step], passes: vec![passes] });
                    }
                }
            }
        }
    }
    files
}

/// The lines within `reach` steps of any step `pick` chooses, with the loops they sit in and the gaps between. Each
/// line's `heads` index what is returned.
pub(crate) fn window<'a>(lines: &[Line<'a>], pick: &dyn Fn(&Line) -> bool, reach: usize) -> Vec<Item<'a>> {
    let stops: Vec<usize> = lines.iter().enumerate().filter(|(_, line)| line.step.is_some()).map(|(index, _)| index).collect();
    let mut kept = vec![false; lines.len()];
    for (at, index) in stops.iter().enumerate() {
        if !pick(&lines[*index]) {
            continue;
        }
        for near in at.saturating_sub(reach)..=(at + reach).min(stops.len().saturating_sub(1)) {
            let line = stops[near];
            kept[line] = true;
            for head in lines[line].heads.iter() {
                kept[*head] = true;
            }
        }
    }
    let kept: Vec<usize> = kept.iter().enumerate().filter(|(_, kept)| **kept).map(|(index, _)| index).collect();
    let spans: Vec<(u64, u64)> = kept.iter().filter_map(|index| lines[*index].span).collect();
    let mut shown: Vec<Item<'a>> = Vec::new();
    // Left out steps are split where a loop the window shows begins or ends, so no gap reads as half inside one.
    let leave_out = |from: u64, to: u64, shown: &mut Vec<Item<'a>>| {
        let mut cuts: Vec<u64> = spans.iter().flat_map(|(first, last)| [first - 1, *last]).filter(|cut| *cut >= from && *cut < to).collect();
        cuts.sort_unstable();
        cuts.dedup();
        cuts.push(to);
        let mut start = from;
        for cut in cuts {
            if start <= cut {
                let depth = spans.iter().filter(|(first, last)| *first <= start && cut <= *last).count();
                shown.push(Item::Gap { gap: (start, cut), depth });
            }
            start = cut + 1;
        }
    };
    // A head is always kept with the lines inside it, so each line's heads are renumbered into what is shown.
    let mut moved: FxHashMap<usize, usize> = FxHashMap::default();
    let mut last = 0;
    for index in kept {
        let line = &lines[index];
        // A loop's head stands where its first pass begins, so the steps left out before that pass are left out before the head.
        let next = line.step.unwrap_or_else(|| lines[stops[stops.partition_point(|stop| *stop <= index)]].step.unwrap());
        if next > last + 1 {
            leave_out(last + 1, next - 1, &mut shown);
        }
        last = last.max(line.step.unwrap_or(next - 1));
        moved.insert(index, shown.len());
        shown.push(Item::Line(Line { heads: line.heads.iter().map(|head| moved[head]).collect(), ..line.clone() }));
    }
    let end = stops.len() as u64;
    if !shown.is_empty() && last < end {
        leave_out(last + 1, end, &mut shown);
    }
    shown
}

/// Whether a stop is at a declaration in a file `inside` keeps, or loaded one.
pub(crate) fn through(line: &Line, inside: &dyn Fn(&str) -> bool) -> bool {
    match line.stop {
        None => false,
        Some(Stop::Loaded { loaded, .. }) => loaded.iter().any(|file| inside(file)),
        Some(Stop::Place { place, .. }) => inside(&place.file),
    }
}
