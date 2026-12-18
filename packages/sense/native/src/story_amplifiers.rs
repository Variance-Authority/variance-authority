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
//!
//! A frame popped on the way to the caller may have been the real one: the
//! tape cannot tell a call made as its last act from a call its caller made
//! after it returned. The edge names the one popped most often (`through`), and
//! a row says "through it or directly". Each caller activation keeps its calls'
//! costs in order: one activation is what the growing mark reads, and each
//! story's calls and visits a run are one point of the quadratic and unproven
//! readings (`story_amplifiers_marks.rs`).

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_amplifiers_marks::{growing, quadratic, sized, unproven};

/// A tape region's function, by its index in the story, and whether the region is its entry.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Place {
    pub function: u32,
    pub entry: bool,
    /// The region it is written in, by its index among the story's regions; `None` for a module's own.
    pub owner: Option<u32>,
    /// Where an await returns: the activation goes on after other code ran, maybe another activation of its function.
    pub resume: bool,
}

/// What a function is, besides its regions.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Shape {
    /// Written in a call: `CALLBACK` in `story/story-regions.ts`.
    pub callback: bool,
    /// The function it is written inside, by its index in the story, where the story ran that one.
    pub enclosing: Option<u32>,
    /// A sort's comparator, `sort.arg0` or `toSorted.arg0`: it runs more often than the sort has items, whatever the
    /// sort is handed, so [`walk_charging`] charges its work, and the work of what is written inside it, to no call.
    pub compares: bool,
}

/// One caller to callee edge in one story: the caller's runs that called, the calls along the edge and the callee's visits, its callees' included.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Edge<F = u32> {
    /// `None` is the root: whatever entered a function with no frame below it.
    pub caller: Option<F>,
    pub callee: F,
    /// The activations of the caller that called along the edge, whether or not `runs` keeps them.
    pub calling: u64,
    pub calls: u64,
    pub visits: u64,
    /// Each activation of the caller that called along the edge: its calls' inclusive visits, in call order. An activation
    /// one of whose calls took work of an activation resumed from before it, as concurrent async calls do, is left out.
    pub runs: Vec<Vec<u64>>,
    /// The function most of the edge's uncertain calls may have come through, and how many did: a frame the call popped
    /// on its entry, since a call made as a function's last act looks like one made after it returned.
    pub through: Option<(F, u64)>,
}

/// One call on the tape: its function, the edge it was made along, and where it began and ended among the story's
/// visits. A call that never ended before the tape did is not `closed`.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Call {
    pub function: u32,
    pub edge: usize,
    pub start: usize,
    pub end: usize,
    pub closed: bool,
}

/// The bit a visit made while its module evaluated carries: `EVALUATING` in `story-bytes.cts`.
const EVALUATING: i32 = i32::MIN;

struct Frame {
    /// Which entry of its function the frame is, counted across the story: the root is 0.
    activation: u32,
    function: u32,
    /// The call the frame is, by its place in the story's calls, and its ordinal on its edge.
    call: Option<(usize, usize)>,
    visits: u64,
    /// Where on the tape the frame began, and the earliest place an activation resumed above it had been before: an
    /// activation older than the frame, whose work a call cannot claim.
    begun: usize,
    oldest: usize,
    /// Whether an await returned into the frame while another activation of its function might still be waiting on one:
    /// that return may be the other's, so the frame's work is not its own.
    awaited: bool,
    /// The functions of activations above it popped by anything but an await returning: each may only have gone to
    /// wait, until an await returns into this frame.
    pending: Vec<u32>,
    /// The frame its visits are charged to, by its place on the stack: its own, or where it is a callback, the newest
    /// frame of the function it is written in; `None` for a comparator's.
    charge: Option<usize>,
    /// The newest frame of its function below it, `usize::MAX` for none.
    shadowed: usize,
}

/// The enter graph of one story whose tape is `visits`, each naming a region of `places`, whose functions are
/// `shapes`: its edges, and every call made along them.
pub(crate) fn walk(visits: &[i32], places: &[Option<Place>], shapes: &[Shape]) -> (Vec<Edge>, Vec<Call>) {
    walk_charging(visits, places, shapes, |_, _, _| {})
}

/// [`walk`], handing `charge` each visit made inside a call, with the call it is charged to by its index and the
/// visit's place in `visits`. A visit is charged to the call whose frame it lands on, and a visit in a callback to the
/// newest open call of the function the callback is written in, since the call handed the callback pays for what it
/// does. A comparator's visits are charged to no call. Calls are handed as they stand when the visit is made: one
/// still open has not ended.
pub(crate) fn walk_charging(visits: &[i32], places: &[Option<Place>], shapes: &[Shape], mut charge: impl FnMut(&[Call], usize, usize)) -> (Vec<Edge>, Vec<Call>) {
    // Module evaluation is loading, not the case's work, and a region no record holds names no function.
    let mut regions: Vec<u32> = Vec::new();
    let mut origin: Vec<usize> = Vec::new();
    for (at, visit) in visits.iter().enumerate() {
        if visit & EVALUATING == 0 && places.get(*visit as u32 as usize).is_some_and(Option::is_some) {
            regions.push(*visit as u32);
            origin.push(at);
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
    let mut on_stack = vec![0u32; functions];
    let mut edges: Vec<Edge> = Vec::new();
    let mut calls: Vec<Call> = Vec::new();
    // Each edge's calls in call order, each with its caller's activation, its inclusive visits once the call is popped,
    // and whether those hold work of an activation begun before it.
    let mut costs: Vec<Vec<(u32, u64, bool)>> = Vec::new();
    let mut through: Vec<FxHashMap<u32, u64>> = Vec::new();
    let mut activations = 0u32;
    let mut edge_of: FxHashMap<(Option<u32>, u32), usize> = FxHashMap::default();
    // The function each function's visits are charged to: its own, the one a callback is written in, or none.
    let home: Vec<Option<u32>> = (0..functions as u32)
        .map(|mut function| {
            for _ in 0..functions {
                let shape = shapes[function as usize];
                match shape.enclosing.filter(|_| shape.callback) {
                    _ if shape.compares => return None,
                    Some(enclosing) => function = enclosing,
                    None => return Some(function),
                }
            }
            None
        })
        .collect();
    // Each function's newest frame, by its place on the stack.
    let mut newest = vec![usize::MAX; functions];
    let mut stack: Vec<Frame> =
        vec![Frame { activation: 0, function: u32::MAX, call: None, visits: 0, begun: 0, oldest: usize::MAX, awaited: false, pending: Vec::new(), charge: None, shadowed: usize::MAX }];
    let pop = |stack: &mut Vec<Frame>, edges: &mut Vec<Edge>, calls: &mut [Call], costs: &mut [Vec<(u32, u64, bool)>], on_stack: &mut [u32], newest: &mut [usize], end: Option<usize>| {
        let frame = stack.pop().unwrap();
        on_stack[frame.function as usize] -= 1;
        newest[frame.function as usize] = frame.shadowed;
        if let Some((call, ordinal)) = frame.call {
            let call = &mut calls[call];
            edges[call.edge].visits += frame.visits;
            costs[call.edge][ordinal].1 = frame.visits;
            costs[call.edge][ordinal].2 = frame.oldest < frame.begun || frame.awaited;
            (call.end, call.closed) = (end.unwrap_or(visits.len()), end.is_some());
        }
        let below = stack.last_mut().unwrap();
        below.visits += frame.visits;
        below.oldest = below.oldest.min(frame.oldest);
        frame.function
    };
    // How many activations of each function may be waiting: popped by anything but an await returning, and not yet
    // settled by an await returning into the frame they were popped onto.
    let mut waiting = vec![0u32; functions];
    for (at, place) in tape.iter().enumerate() {
        let function = place.function;
        let here = Some(origin[at]);
        let top = stack.last().unwrap().function;
        let recursion = place.entry && top == function && !shapes[function as usize].callback && {
            // A recursion only where the outer call goes on before the caller below it visits again.
            let below = stack[stack.len() - 2].function;
            let until = if below == u32::MAX { tape.len() } else { next.get(last[below as usize]).map_or(tape.len(), |at| (*at).min(tape.len())) };
            next[at] != usize::MAX && resumed[next[at]] < until
        };
        if resumes[at] && top == function && on_stack[function as usize] > 1 {
            // The outer call goes on: the inner one has ended.
            let gone = pop(&mut stack, &mut edges, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
            if !place.resume {
                waiting[gone as usize] += 1;
                stack.last_mut().unwrap().pending.push(gone);
            }
        }
        let returned = !place.entry && on_stack[function as usize] > 0;
        // The frame an entry popped last, below which its caller stands: the call may have been that frame's last act.
        let mut popped = None;
        if returned {
            while stack.last().unwrap().function != function {
                let gone = pop(&mut stack, &mut edges, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
                if !place.resume {
                    waiting[gone as usize] += 1;
                    stack.last_mut().unwrap().pending.push(gone);
                }
            }
        } else if !recursion {
            while stack.len() > 1 && {
                let frame = stack.last().unwrap().function;
                frame == function || !(live(frame, &last) || place.entry && inside(function, frame))
            } {
                let frame = stack.last().unwrap().function;
                popped = (frame != function).then_some(frame);
                let gone = pop(&mut stack, &mut edges, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
                if !place.resume {
                    waiting[gone as usize] += 1;
                    stack.last_mut().unwrap().pending.push(gone);
                }
            }
        }
        if place.entry || !returned {
            // A body visit of a function on no frame is a resume: an await returning, or a call the tape missed. It is no call.
            let call = place.entry.then(|| {
                let caller = stack.last().unwrap();
                let key = ((caller.function != u32::MAX).then_some(caller.function), function);
                let edge = *edge_of.entry(key).or_insert_with(|| {
                    edges.push(Edge { caller: key.0, callee: function, calling: 0, calls: 0, visits: 0, runs: Vec::new(), through: None });
                    costs.push(Vec::new());
                    through.push(FxHashMap::default());
                    edges.len() - 1
                });
                if let Some(popped) = popped {
                    *through[edge].entry(popped).or_default() += 1;
                }
                edges[edge].calls += 1;
                costs[edge].push((caller.activation, 0, false));
                calls.push(Call { function, edge, start: origin[at], end: visits.len(), closed: false });
                (calls.len() - 1, costs[edge].len() - 1)
            });
            on_stack[function as usize] += 1;
            activations += 1;
            // A resume carries where its activation was before, so every call open above that place took work it did not do:
            // an await returning amid concurrent calls lands in whichever call the walk holds open.
            let oldest = if place.entry { usize::MAX } else { last[function as usize] };
            let charge = match home[function as usize] {
                None => None,
                Some(home) if home != function && newest[home as usize] != usize::MAX => Some(newest[home as usize]),
                Some(_) => Some(stack.len()),
            };
            let shadowed = std::mem::replace(&mut newest[function as usize], stack.len());
            stack.push(Frame { activation: activations, function, call, visits: 0, begun: at, oldest, awaited: false, pending: Vec::new(), charge, shadowed });
        } else if place.resume {
            let frame = stack.last_mut().unwrap();
            for settled in frame.pending.drain(..) {
                waiting[settled as usize] -= 1;
            }
            frame.awaited |= waiting[function as usize] > 0;
        }
        stack.last_mut().unwrap().visits += 1;
        if let Some(call) = stack.last().unwrap().charge.and_then(|frame| stack[frame].call) {
            charge(&calls, call.0, origin[at]);
        }
        last[function as usize] = at;
    }
    while stack.len() > 1 {
        pop(&mut stack, &mut edges, &mut calls, &mut costs, &mut on_stack, &mut newest, None);
    }
    for ((edge, mut costs), through) in edges.iter_mut().zip(costs).zip(through) {
        // Each activation's calls in call order: a stable sort keeps the order within one. An activation one of whose calls
        // took another activation's work proves nothing, as a story that lost part of its test proves nothing.
        costs.sort_by_key(|(activation, _, _)| *activation);
        edge.calling = costs.chunk_by(|one, other| one.0 == other.0).count() as u64;
        edge.runs = costs
            .chunk_by(|one, other| one.0 == other.0)
            .filter(|run| run.iter().all(|(_, _, foreign)| !foreign))
            .map(|run| run.iter().map(|(_, cost, _)| *cost).collect())
            .collect();
        edge.through = through.into_iter().max_by(|one, other| one.1.cmp(&other.1).then(other.0.cmp(&one.0)));
    }
    (edges, calls)
}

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
            let ratio = |edge: &Edge<F>| (edge.calls as f64 / runs(edge), edge.visits as f64 / edge.calls.max(1) as f64);
            let beyond: f64 = crossed.iter().map(|(_, _, _, edge)| (edge.calls as f64 - runs(edge)).max(0.0) * ratio(edge).1).sum();
            if beyond <= 0.0 {
                return None;
            }
            let ratios: Vec<(f64, f64)> = crossed.iter().map(|(_, _, _, edge)| ratio(edge)).collect();
            let range = |of: fn(&(f64, f64)) -> f64| ratios.iter().map(of).fold((f64::INFINITY, 0f64), |(low, high), value| (low.min(value), high.max(value)));
            let whole: Vec<&(usize, usize, bool, &Edge<F>)> = crossed.iter().filter(|(_, _, partial, _)| !partial).collect();
            // Each story is one point: the calls and visits along the edge of the caller's activations that called it, on
            // average. A test's parameter is the size it controls; the activations within one story differ by their data.
            let mut points: Vec<(usize, usize, (f64, f64))> = whole
                .iter()
                .filter(|(_, _, _, edge)| !edge.runs.is_empty())
                .map(|(story, family, _, edge)| {
                    let runs = edge.runs.len() as f64;
                    let (calls, visits) = edge.runs.iter().fold((0, 0), |(calls, visits), run| (calls + run.len(), visits + run.iter().sum::<u64>()));
                    (*story, *family, (calls as f64 / runs, visits as f64 / runs))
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

#[cfg(test)]
#[path = "story_amplifiers_tests.rs"]
mod tests;
