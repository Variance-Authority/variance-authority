//! The rows of `--amplifiers`: each caller to callee edge read across stories, its marks
//! (`story_amplifiers_marks.rs`) and the stories that show it worst. One activation is what the growing mark reads, and
//! each story's calls and visits a run are one point of the quadratic and unproven readings.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_amplifiers::Edge;
use crate::story_amplifiers_marks::{growing, quadratic, sized, unproven};

/// One story's edges, by the story's index among those read.
pub(crate) struct Read<E = Edge> {
    pub story: usize,
    /// The story's test family: one test at each of its parameters, by an index the reader gives it.
    pub family: usize,
    /// Whether the story lost some of what its test ran, so its counts are short and it is no evidence.
    pub partial: bool,
    pub edges: Vec<E>,
}

/// A caller whose calls into one callee multiply the work its runs do, read across stories.
#[derive(Clone, Debug)]
pub(crate) struct Amplifier<F> {
    pub caller: Option<F>,
    pub callee: F,
    /// The function the calls may have come through instead, where the tape cannot say: see [`Edge::through`].
    pub through: Option<F>,
    pub stories: usize,
    /// The callee's visits beyond one call in each run of the caller that called it, summed over the stories.
    pub beyond: f64,
    /// The fewest and most calls in each run of the caller that called, and visits per call, a story made.
    pub calls_per_entry: (f64, f64),
    pub visits_per_call: (f64, f64),
    /// Whether one test family's activations of the caller, at three call counts or more, make the square. Never the
    /// runner's: its calls are the test's own loop, over inputs the test built.
    pub quadratic: bool,
    /// How many whole stories hold one activation whose calls cost more the later they come.
    pub growing: usize,
    /// The first of those stories, most calls first, at most `WORST`.
    pub growing_in: Vec<usize>,
    /// The stories with the most visits per run of the caller, most first.
    pub worst: Vec<Worst>,
    /// Where the row is unproven, the stories to scale, most calls first, one per family and at most `SCALE`: only
    /// activations of different tests rise together. Empty for every other row.
    pub scale: Vec<usize>,
}

/// One story an amplifier shows at its worst.
#[derive(Clone, Debug)]
pub(crate) struct Worst {
    pub story: usize,
    pub calls_per_entry: f64,
    pub visits_per_call: f64,
}

/// How many stories a row names as its worst.
const WORST: usize = 3;
/// How many stories, each of its own family, an unproven row names to scale.
const SCALE: usize = 2;

/// The edges of `reads` whose callers call again and again: marked rows first, then unproven ones, then the most
/// visits beyond one call in a run of the caller.
pub(crate) fn amplifiers<F: Copy + Eq + std::hash::Hash + Ord>(reads: &[Read<Edge<F>>]) -> Vec<Amplifier<F>> {
    type Crossed<'a, F> = Vec<(usize, usize, bool, &'a Edge<F>)>;
    let mut by_edge: FxHashMap<(Option<F>, F), Crossed<F>> = FxHashMap::default();
    for read in reads {
        for edge in &read.edges {
            by_edge.entry((edge.caller, edge.callee)).or_default().push((read.story, read.family, read.partial, edge));
        }
    }
    let mut rows: Vec<Amplifier<F>> = by_edge
        .into_iter()
        .filter_map(|((caller, callee), crossed)| {
            // Per run of the caller that called along the edge: a run that called nothing says nothing of how often it calls.
            let runs = |edge: &Edge<F>| edge.calling as f64;
            // The calls of the run that did the most work along the edge, and the visits each of them made: both of one run,
            // since runs of different kinds averaged together make a run nobody had, whose two figures rise on their own.
            // A recursion's many runs that call once or twice do not hide the one that makes every call. A row prints
            // this and its marks read it. A story that kept no run has only its means.
            let ratio = |edge: &Edge<F>| match edge.runs.iter().map(|run| (run.iter().sum::<u64>(), run.len())).max() {
                Some((visits, calls)) => (calls as f64, visits as f64 / calls as f64),
                None => (edge.calls as f64 / runs(edge), edge.visits as f64 / edge.calls.max(1) as f64),
            };
            let beyond: f64 = crossed.iter().map(|(_, _, _, edge)| (edge.calls as f64 - runs(edge)).max(0.0) * edge.visits as f64 / edge.calls.max(1) as f64).sum();
            if beyond <= 0.0 {
                return None;
            }
            let ratios: Vec<(f64, f64)> = crossed.iter().map(|(_, _, _, edge)| ratio(edge)).collect();
            let range = |of: fn(&(f64, f64)) -> f64| ratios.iter().map(of).fold((f64::INFINITY, 0f64), |(low, high), value| (low.min(value), high.max(value)));
            let whole: Vec<&(usize, usize, bool, &Edge<F>)> = crossed.iter().filter(|(_, _, partial, _)| !partial).collect();
            // Each story is one point: the calls and visits along the edge in the run of the caller that did the most.
            // A test's parameter is the size it controls; the activations within one story differ by their data.
            let mut points: Vec<(usize, usize, (f64, f64))> = whole
                .iter()
                .filter(|(_, _, _, edge)| !edge.runs.is_empty())
                .map(|(story, family, _, edge)| {
                    let (calls, visits_per_call) = ratio(edge);
                    (*story, *family, (calls, calls * visits_per_call))
                })
                .collect();
            points.sort_by_key(|(_, family, _)| *family);
            let families: Vec<Vec<(f64, f64)>> = points.chunk_by(|one, other| one.1 == other.1).map(|family| family.iter().map(|(_, _, point)| *point).collect()).collect();
            let quadratic = caller.is_some() && families.iter().any(|family| quadratic(family));
            let mut grew: Vec<(usize, u64)> =
                whole.iter().filter(|(_, _, _, edge)| edge.runs.iter().any(|run| growing(run))).map(|(story, _, _, edge)| (*story, edge.calls)).collect();
            grew.sort_by(|one, other| other.1.cmp(&one.1).then(one.0.cmp(&other.0)));
            // A family at enough sizes has answered for itself, so pooled tests only lead where no family could.
            let answered = families.iter().any(|family| sized(family));
            let all: Vec<(f64, f64)> = points.iter().map(|(_, _, point)| *point).collect();
            let mut scale: Vec<usize> = Vec::new();
            if caller.is_some() && !quadratic && grew.is_empty() && !answered && unproven(&all) {
                // The story of each family with the most calls a run, most first.
                points.sort_by(|one, other| other.2 .0.total_cmp(&one.2 .0).then(one.0.cmp(&other.0)));
                let mut taken: Vec<usize> = Vec::new();
                for (story, family, _) in points {
                    if scale.len() < SCALE && !taken.contains(&family) {
                        scale.push(story);
                        taken.push(family);
                    }
                }
            }
            let mut worst: Vec<Worst> = crossed
                .iter()
                .map(|(story, _, _, edge)| {
                    let (calls_per_entry, visits_per_call) = ratio(edge);
                    Worst { story: *story, calls_per_entry, visits_per_call }
                })
                .collect();
            worst.sort_by(|one, other| (other.calls_per_entry * other.visits_per_call).total_cmp(&(one.calls_per_entry * one.visits_per_call)).then(one.story.cmp(&other.story)));
            worst.truncate(WORST);
            let mut through: FxHashMap<F, u64> = FxHashMap::default();
            for (function, count) in crossed.iter().filter_map(|(_, _, _, edge)| edge.through) {
                *through.entry(function).or_default() += count;
            }
            Some(Amplifier {
                caller,
                callee,
                through: through.into_iter().max_by(|one, other| one.1.cmp(&other.1).then(other.0.cmp(&one.0))).map(|(function, _)| function),
                stories: crossed.len(),
                beyond,
                calls_per_entry: range(|pair| pair.0),
                visits_per_call: range(|pair| pair.1),
                quadratic,
                growing: grew.len(),
                growing_in: grew.iter().take(WORST).map(|(story, _)| *story).collect(),
                worst,
                scale,
            })
        })
        .collect();
    let rank = |row: &Amplifier<F>| if row.quadratic || row.growing > 0 { 0 } else if row.scale.is_empty() { 2 } else { 1 };
    rows.sort_by(|one, other| rank(one).cmp(&rank(other)).then(other.beyond.total_cmp(&one.beyond)).then_with(|| (one.caller, one.callee).cmp(&(other.caller, other.callee))));
    rows
}

/// `reads` with each function named by the first of those `identity` calls the same, and that first by its new name: one
/// function two records hold is one function.
pub(crate) fn merged<K: Copy, I: Eq + std::hash::Hash>(reads: Vec<Read<Edge<K>>>, identity: impl Fn(K) -> I) -> (Vec<Read<Edge<u32>>>, Vec<K>) {
    let mut named: FxHashMap<I, u32> = FxHashMap::default();
    let mut firsts: Vec<K> = Vec::new();
    let mut name = |function: K| {
        *named.entry(identity(function)).or_insert_with(|| {
            firsts.push(function);
            firsts.len() as u32 - 1
        })
    };
    let reads = reads
        .into_iter()
        .map(|read| Read {
            story: read.story,
            family: read.family,
            partial: read.partial,
            edges: read
                .edges
                .into_iter()
                .map(|edge| Edge {
                    caller: edge.caller.map(&mut name),
                    callee: name(edge.callee),
                    calling: edge.calling,
                    calls: edge.calls,
                    visits: edge.visits,
                    runs: edge.runs,
                    through: edge.through.map(|(function, count)| (name(function), count)),
                })
                .collect(),
        })
        .collect();
    (reads, firsts)
}

/// Whether a story is no evidence for a mark: its tape is not its test's whole work, or it ran a file at a text the
/// record holds no functions for, whose visits the walk cannot place and so leaves out of every call's cost.
pub(crate) fn marks_nothing(partial: bool, unresolved: &[String]) -> bool {
    partial || !unresolved.is_empty()
}

/// Each story's family, by the key its header gives, numbered in the order first met: a story with no key, whose
/// header names no line of its test body, or that could not be read, is a family alone.
pub(crate) fn families<K: Eq + std::hash::Hash>(keys: impl ExactSizeIterator<Item = Option<Option<K>>>) -> Vec<usize> {
    let alone = keys.len();
    let mut numbers: FxHashMap<K, usize> = FxHashMap::default();
    keys.enumerate()
        .map(|(story, key)| match key.flatten() {
            Some(key) => {
                let next = numbers.len();
                *numbers.entry(key).or_insert(next)
            }
            None => alone + story,
        })
        .collect()
}

#[cfg(test)]
#[path = "story_amplifier_rows_tests.rs"]
mod tests;
