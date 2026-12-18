//! Who entered whom across stories, and which callers multiply the work.
//!
//! A story is a flat tape of region visits, and each function has an entry
//! region, so an entry visit is a call. The tape has no exits: a callee that
//! returned is seen to have returned only when its caller visits a region of
//! its own again, and a caller nothing instrumented (a test file, a runner)
//! visits nothing. So a frame is kept only while it is shown live: its
//! function's next visit is in its body, not another entry, or the function
//! entered is written inside it, a closure its activation made. An entry pops
//! every frame not shown live, and its caller is the first that is, or the
//! root. A call made as a caller's last act, to a function written elsewhere,
//! is so charged to the nearest frame shown live. A function entered from its
//! own top frame is the next call of whatever called it, as `forEach(g)` or a
//! loop of `g()` makes, unless the tape shows the outer call going on after:
//! before its caller visits again, the function falls back to a region of its
//! body that comes earlier and does not hold the one it left, which no call
//! that went straight through its body does. Only then is it a recursion, and
//! that visit ends the inner call. A recursion that leaves no such visit reads
//! as calls of the caller.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

/// A tape region's function, by its index in the story, and whether the region is its entry.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Place {
    pub function: u32,
    pub entry: bool,
    /// The region it is written in, by its index among the story's regions; `None` for a module's own.
    pub owner: Option<u32>,
}

/// What a function is, besides its regions.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Shape {
    /// Written in a call: `CALLBACK` in `story/story-regions.ts`.
    pub callback: bool,
    /// The function it is written inside, by its index in the story, where the story ran that one.
    pub enclosing: Option<u32>,
}

/// One caller to callee edge in one story: the caller's entries, the calls along the edge and the callee's visits, its callees' included.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Edge<F = u32> {
    /// `None` is the root: whatever entered a function with no frame below it.
    pub caller: Option<F>,
    pub callee: F,
    pub caller_entries: u64,
    pub calls: u64,
    pub visits: u64,
    /// Whether, within one activation of the caller in this story, each call along the edge costs more than the calls
    /// before it: call `i` walking `i` items. Calls from different activations are different inputs.
    pub growing: bool,
    /// Calls made after a visit no record holds, since their caller's last visit: what is not instrumented may have made
    /// them. They are counted, and this story's edge carries no evidence for either mark.
    pub uncertain: u64,
    /// Whether no call along the edge visited more regions than the callee has: every call did constant work, whatever
    /// arms it took, so this story's edge carries no evidence for either mark.
    pub bounded: bool,
}

/// The bit a visit made while its module evaluated carries: `EVALUATING` in `story-bytes.cts`.
const EVALUATING: i32 = i32::MIN;

struct Frame {
    /// Which entry of its function the frame is, counted across the story: the root is 0.
    activation: u32,
    function: u32,
    /// The edge the frame was called along, and the call's ordinal on it.
    edge: Option<(usize, usize)>,
    visits: u64,
    /// Whether a visit no record holds came since the frame's own last visit: what it calls next may not be its call.
    unsure: bool,
}

/// The enter graph of one story whose tape is `visits`, each naming a region of `places`, whose functions are `shapes`.
pub(crate) fn walk(visits: &[i32], places: &[Option<Place>], shapes: &[Shape]) -> Vec<Edge> {
    // Module evaluation is loading, not the case's work, and a region no record holds names no function: it only says
    // that something not instrumented ran before the next visit.
    let mut regions: Vec<u32> = Vec::new();
    let mut unheld = Vec::new();
    let mut since = false;
    for visit in visits.iter().filter(|visit| *visit & EVALUATING == 0).map(|visit| *visit as u32) {
        if places.get(visit as usize).is_some_and(Option::is_some) {
            regions.push(visit);
            unheld.push(std::mem::take(&mut since));
        } else {
            since = true;
        }
    }
    let tape: Vec<Place> = regions.iter().map(|region| places[*region as usize].unwrap()).collect();
    let functions = shapes.len();
    let inside = |function: u32, frame: u32| {
        let mut at = shapes[function as usize].enclosing;
        for _ in 0..functions {
            match at {
                Some(enclosing) if enclosing == frame => return true,
                Some(enclosing) => at = shapes[enclosing as usize].enclosing,
                None => return false,
            }
        }
        false
    };
    // Where each visit's function is visited next, and where each function was visited last.
    let mut next = vec![usize::MAX; tape.len()];
    let mut ahead = vec![usize::MAX; functions];
    for (at, place) in tape.iter().enumerate().rev() {
        next[at] = ahead[place.function as usize];
        ahead[place.function as usize] = at;
    }
    // Where a function goes on in a call already under way: back to an earlier body region that does not hold the
    // region it left. A loop going round comes back to a region that holds it, and a call that went straight through
    // its body only ever moves forward.
    let holds = |outer: u32, mut region: u32| {
        for _ in 0..places.len() {
            match places[region as usize].and_then(|place| place.owner) {
                Some(owner) if owner == outer => return true,
                Some(owner) => region = owner,
                None => return false,
            }
        }
        false
    };
    let mut left = vec![u32::MAX; functions];
    // The first visit at or after each one, of the same function, where a call under way goes on; the tape's end for none.
    let mut resumed = vec![tape.len(); tape.len()];
    let resumes: Vec<bool> = tape
        .iter()
        .zip(&regions)
        .map(|(place, region)| {
            let from = std::mem::replace(&mut left[place.function as usize], *region);
            !place.entry && from != u32::MAX && *region < from && !holds(*region, from)
        })
        .collect();
    for at in (0..tape.len()).rev() {
        if resumes[at] {
            resumed[at] = at;
        } else if next[at] != usize::MAX {
            resumed[at] = resumed[next[at]];
        }
    }
    let mut last = vec![usize::MAX; functions];
    let live = |function: u32, last: &[usize]| tape.get(next[last[function as usize]]).is_some_and(|place| !place.entry);
    let mut entries = vec![0u64; functions];
    let mut on_stack = vec![0u32; functions];
    let mut edges: Vec<Edge> = Vec::new();
    // Each edge's calls in call order, each with its caller's activation and its inclusive visits once the call is popped.
    let mut costs: Vec<Vec<(u32, u64)>> = Vec::new();
    let mut activations = 0u32;
    let mut edge_of: FxHashMap<(Option<u32>, u32), usize> = FxHashMap::default();
    let mut stack: Vec<Frame> = vec![Frame { activation: 0, function: u32::MAX, edge: None, visits: 0, unsure: false }];
    let pop = |stack: &mut Vec<Frame>, edges: &mut Vec<Edge>, costs: &mut [Vec<(u32, u64)>], on_stack: &mut [u32]| {
        let frame = stack.pop().unwrap();
        on_stack[frame.function as usize] -= 1;
        if let Some((edge, ordinal)) = frame.edge {
            edges[edge].visits += frame.visits;
            costs[edge][ordinal].1 = frame.visits;
        }
        let below = stack.last_mut().unwrap();
        below.visits += frame.visits;
        below.unsure |= frame.unsure;
    };
    for (at, place) in tape.iter().enumerate() {
        let function = place.function;
        stack.last_mut().unwrap().unsure |= unheld[at];
        let top = stack.last().unwrap().function;
        let recursion = place.entry && top == function && !shapes[function as usize].callback && {
            // A recursion only where the outer call goes on before the caller below it visits again.
            let below = stack[stack.len() - 2].function;
            let until = if below == u32::MAX { tape.len() } else { next.get(last[below as usize]).map_or(tape.len(), |at| (*at).min(tape.len())) };
            next[at] != usize::MAX && resumed[next[at]] < until
        };
        if resumes[at] && top == function && on_stack[function as usize] > 1 {
            // The outer call goes on: the inner one has ended.
            pop(&mut stack, &mut edges, &mut costs, &mut on_stack);
        }
        let returned = !place.entry && on_stack[function as usize] > 0;
        if returned {
            while stack.last().unwrap().function != function {
                pop(&mut stack, &mut edges, &mut costs, &mut on_stack);
            }
        } else if !recursion {
            while stack.len() > 1 && {
                let frame = stack.last().unwrap().function;
                frame == function || !(live(frame, &last) || place.entry && inside(function, frame))
            } {
                pop(&mut stack, &mut edges, &mut costs, &mut on_stack);
            }
        }
        if place.entry || !returned {
            // A body visit of a function on no frame is a resume: an await returning, or a call the tape missed. It is no call.
            let edge = place.entry.then(|| {
                let caller = stack.last().unwrap().function;
                let caller = (caller != u32::MAX).then_some(caller);
                *edge_of.entry((caller, function)).or_insert_with(|| {
                    edges.push(Edge { caller, callee: function, caller_entries: 0, calls: 0, visits: 0, growing: false, uncertain: 0, bounded: false });
                    costs.push(Vec::new());
                    edges.len() - 1
                })
            });
            let edge = edge.map(|edge| {
                // The runner is whatever nothing instrumented called, so only a function's frame can be unsure of a call.
                let caller = stack.last().unwrap();
                if caller.unsure && caller.function != u32::MAX {
                    edges[edge].uncertain += 1;
                }
                edges[edge].calls += 1;
                entries[function as usize] += 1;
                costs[edge].push((caller.activation, 0));
                (edge, costs[edge].len() - 1)
            });
            on_stack[function as usize] += 1;
            activations += 1;
            stack.push(Frame { activation: activations, function, edge, visits: 0, unsure: false });
        }
        let frame = stack.last_mut().unwrap();
        frame.visits += 1;
        frame.unsure = false;
        last[function as usize] = at;
    }
    while stack.len() > 1 {
        pop(&mut stack, &mut edges, &mut costs, &mut on_stack);
    }
    let mut sizes = vec![0u64; functions];
    for place in places.iter().flatten() {
        sizes[place.function as usize] += 1;
    }
    for (edge, costs) in edges.iter_mut().zip(&mut costs) {
        edge.caller_entries = edge.caller.map_or(1, |caller| entries[caller as usize]);
        edge.bounded = costs.iter().all(|(_, cost)| *cost <= sizes[edge.callee as usize]);
        // Each activation's calls in call order: a stable sort keeps the order within one.
        costs.sort_by_key(|(activation, _)| *activation);
        edge.growing = edge.uncertain == 0
            && !edge.bounded
            && costs.chunk_by(|one, other| one.0 == other.0).any(|calls| growing(&calls.iter().map(|(_, cost)| *cost).collect::<Vec<_>>()));
    }
    edges
}

/// One story's edges, by the story's index among those read.
pub(crate) struct Read<E = Edge> {
    pub story: usize,
    /// The story's test family: one test at each of its parameters, by an index the reader gives it.
    pub family: usize,
    /// Whether the story lost some of what its test ran, so its counts are short.
    pub partial: bool,
    pub edges: Vec<E>,
}

/// A caller whose calls into one callee multiply the work its entries do, read across stories.
#[derive(Clone, Debug)]
pub(crate) struct Amplifier<F> {
    pub caller: Option<F>,
    pub callee: F,
    pub stories: usize,
    /// The callee's visits beyond one call per caller entry, summed over the stories.
    pub beyond: f64,
    /// The fewest and most calls per caller entry, and visits per call, a story made.
    pub calls_per_entry: (f64, f64),
    pub visits_per_call: (f64, f64),
    /// Whether, across the whole stories of one test family that cross it, calls per entry and visits per call grow
    /// together. Stories of different tests bring different inputs, so their counts and costs may rise together by chance.
    pub quadratic: bool,
    /// How many whole stories found each call along the edge costing more than the calls before it.
    pub growing: usize,
    /// The first of those stories, most calls first, at most `WORST`.
    pub growing_in: Vec<usize>,
    /// The stories with the most visits per caller entry, most first.
    pub worst: Vec<Worst>,
}

/// One story an amplifier shows at its worst.
#[derive(Clone, Debug)]
pub(crate) struct Worst {
    pub story: usize,
    pub calls_per_entry: f64,
    pub visits_per_call: f64,
}

/// How many sizes a quadratic mark needs, each a count of calls per entry some story of the family made: two always line up.
const QUADRATIC_SIZES: usize = 3;
/// The least slope of log visits per call against log calls per entry: 1 is quadratic, 0 is linear, and this is half way in the exponent.
const QUADRATIC_SLOPE: f64 = 0.5;
/// How many calls along one edge in one story a growing mark needs: below eight, a rank correlation of 0.8 over the call order comes by chance about one time in a hundred or more.
const GROWING_CALLS: usize = 8;
/// The rank correlation a call's ordinal and its visits need, within one story, for a growing mark: the costs rise in nearly the order the calls were made.
const GROWING_RANKS: f64 = 0.8;
/// The least slope of log visits against log ordinal: 1 is call `i` walking `i` items, 0 is a constant cost, and this is half way in the exponent.
const GROWING_SLOPE: f64 = 0.5;
/// How many stories a row names as its worst.
const WORST: usize = 3;

/// The edges of `reads` whose callers call again and again, marked ones first, then the most visits beyond one call per entry.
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
            // A caller the story only resumed has no entry on the tape, and still ran once.
            let runs = |edge: &Edge<F>| edge.caller_entries.max(1) as f64;
            let ratio = |edge: &Edge<F>| (edge.calls as f64 / runs(edge), edge.visits as f64 / edge.calls.max(1) as f64);
            let beyond: f64 = crossed.iter().map(|(_, _, _, edge)| (edge.calls as f64 - runs(edge)).max(0.0) * ratio(edge).1).sum();
            if beyond <= 0.0 {
                return None;
            }
            let ratios: Vec<(f64, f64)> = crossed.iter().map(|(_, _, _, edge)| ratio(edge)).collect();
            let range = |of: fn(&(f64, f64)) -> f64| ratios.iter().map(of).fold((f64::INFINITY, 0f64), |(low, high), value| (low.min(value), high.max(value)));
            let mut whole: Vec<(usize, (f64, f64))> =
                crossed.iter().filter(|(_, _, partial, edge)| !partial && edge.uncertain == 0 && !edge.bounded).map(|(_, family, _, edge)| (*family, ratio(edge))).collect();
            whole.sort_by_key(|(family, _)| *family);
            let quadratic = whole.chunk_by(|one, other| one.0 == other.0).any(|family| quadratic(&family.iter().map(|(_, point)| *point).collect::<Vec<_>>()));
            let mut worst: Vec<Worst> = crossed
                .iter()
                .map(|(story, _, _, edge)| {
                    let (calls_per_entry, visits_per_call) = ratio(edge);
                    Worst { story: *story, calls_per_entry, visits_per_call }
                })
                .collect();
            worst.sort_by(|one, other| (other.calls_per_entry * other.visits_per_call).total_cmp(&(one.calls_per_entry * one.visits_per_call)).then(one.story.cmp(&other.story)));
            worst.truncate(WORST);
            let mut grew: Vec<(usize, u64)> = crossed.iter().filter(|(_, _, partial, edge)| !partial && edge.growing).map(|(story, _, _, edge)| (*story, edge.calls)).collect();
            grew.sort_by(|one, other| other.1.cmp(&one.1).then(one.0.cmp(&other.0)));
            Some(Amplifier {
                caller,
                callee,
                stories: crossed.len(),
                beyond,
                calls_per_entry: range(|pair| pair.0),
                visits_per_call: range(|pair| pair.1),
                quadratic,
                growing: grew.len(),
                growing_in: grew.iter().take(WORST).map(|(story, _)| *story).collect(),
                worst,
            })
        })
        .collect();
    let marked = |row: &Amplifier<F>| row.quadratic || row.growing > 0;
    rows.sort_by(|one, other| marked(other).cmp(&marked(one)).then_with(|| other.beyond.total_cmp(&one.beyond)).then_with(|| (one.caller, one.callee).cmp(&(other.caller, other.callee))));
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
                .map(|edge| Edge { caller: edge.caller.map(&mut name), callee: name(edge.callee), caller_entries: edge.caller_entries, calls: edge.calls, visits: edge.visits, growing: edge.growing, uncertain: edge.uncertain, bounded: edge.bounded })
                .collect(),
        })
        .collect();
    (reads, firsts)
}

/// Whether visits per call grow with calls per entry across `points`, one family's stories: each size of the family, a
/// count of calls per entry, costs more per call than every smaller one, and the growth is steep. One input driving
/// both rises at every step; ranks that agree on the whole leave room for stories whose costs came from elsewhere.
fn quadratic(points: &[(f64, f64)]) -> bool {
    let mut sizes: Vec<(f64, f64)> = points.to_vec();
    sizes.sort_by(|one, other| one.0.total_cmp(&other.0));
    let means: Vec<(f64, f64)> = sizes.chunk_by(|one, other| one.0 == other.0).map(|size| (size[0].0, size.iter().map(|point| point.1).sum::<f64>() / size.len() as f64)).collect();
    if means.len() < QUADRATIC_SIZES || means.windows(2).any(|pair| pair[1].1 <= pair[0].1) {
        return false;
    }
    let logs: Vec<(f64, f64)> = points.iter().map(|(calls, visits)| (calls.max(f64::MIN_POSITIVE).ln(), visits.max(f64::MIN_POSITIVE).ln())).collect();
    slope(&logs).is_some_and(|slope| slope >= QUADRATIC_SLOPE)
}

/// Whether the calls whose inclusive visits are `costs`, in call order, cost more the later they come: their ranks follow the order and the growth is steep.
fn growing(costs: &[u64]) -> bool {
    if costs.len() < GROWING_CALLS {
        return false;
    }
    let order: Vec<f64> = (1..=costs.len()).map(|ordinal| ordinal as f64).collect();
    let visits: Vec<f64> = costs.iter().map(|cost| *cost as f64).collect();
    let logs: Vec<(f64, f64)> = order.iter().zip(&visits).map(|(ordinal, visits)| (ordinal.ln(), visits.max(1.0).ln())).collect();
    pearson(&order, &ranked(&visits)).is_some_and(|ranks| ranks >= GROWING_RANKS) && slope(&logs).is_some_and(|slope| slope >= GROWING_SLOPE)
}

/// Each value's rank, ties sharing the mean of theirs.
fn ranked(values: &[f64]) -> Vec<f64> {
    let mut order: Vec<usize> = (0..values.len()).collect();
    order.sort_by(|one, other| values[*one].total_cmp(&values[*other]));
    let mut ranks = vec![0.0; values.len()];
    let mut from = 0;
    while from < order.len() {
        let mut to = from;
        while to + 1 < order.len() && values[order[to + 1]] == values[order[from]] {
            to += 1;
        }
        for at in &order[from..=to] {
            ranks[*at] = (from + to) as f64 / 2.0;
        }
        from = to + 1;
    }
    ranks
}

/// The correlation of two series; `None` where either does not vary.
fn pearson(one: &[f64], other: &[f64]) -> Option<f64> {
    let count = one.len() as f64;
    let (mean_one, mean_other) = (one.iter().sum::<f64>() / count, other.iter().sum::<f64>() / count);
    let (mut both, mut alone, mut beside) = (0.0, 0.0, 0.0);
    for (x, y) in one.iter().zip(other) {
        both += (x - mean_one) * (y - mean_other);
        alone += (x - mean_one).powi(2);
        beside += (y - mean_other).powi(2);
    }
    (alone > 0.0 && beside > 0.0).then(|| both / (alone * beside).sqrt())
}

/// The least-squares slope of `y` on `x`; `None` where `x` does not vary.
fn slope(points: &[(f64, f64)]) -> Option<f64> {
    let count = points.len() as f64;
    let mean_x = points.iter().map(|point| point.0).sum::<f64>() / count;
    let mean_y = points.iter().map(|point| point.1).sum::<f64>() / count;
    let spread: f64 = points.iter().map(|point| (point.0 - mean_x).powi(2)).sum();
    (spread > 0.0).then(|| points.iter().map(|point| (point.0 - mean_x) * (point.1 - mean_y)).sum::<f64>() / spread)
}

#[cfg(test)]
#[path = "story_amplifiers_tests.rs"]
mod tests;
