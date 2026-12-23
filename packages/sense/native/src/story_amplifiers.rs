//! Who entered whom across stories, and which callers multiply the work.
//!
//! A story is a flat tape of region visits, and each function has an entry
//! region, so an entry visit is a call. Beside the tape are the returns the
//! instrumented functions made. A call whose return is among them is on the
//! stack from its entry to that return, whatever it looks like in between, so a
//! recursion is nested as it ran. The rest is inferred, for the calls no return
//! names: one that threw, one of an unnamed, async or generator function, one the recording
//! keeps no returns of. A callee that returned is seen to have returned only when its caller visits a region of
//! its own again, and a caller nothing instrumented (a test file, a runner)
//! visits nothing. So a frame is kept only while it is shown live: its
//! function's next visit is in its body, not another entry, or a callback
//! written in it runs next, before the function is entered again and before
//! its caller goes on, or the function entered is written inside it, a closure
//! its activation made. An entry pops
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
//! costs in order, for the rows `story_amplifier_rows.rs` ranks.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_amplifiers_marks::{RunEvidence, GROWING_CALLS};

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
    /// A sort's comparator, such as `sort.arg0`, `toSorted.arg0` or a slice's `sort_by.arg0`: it runs more often than the sort has items, whatever the
    /// sort is handed, so [`walk_charging`] charges its work, and the work of what is written inside it, to no call.
    pub compares: bool,
}

/// One caller to callee edge in one story: the caller's runs that called, the calls along the edge and the callee's visits, its callees' included.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub(crate) struct Edge<F = u32> {
    /// `None` is the root: whatever entered a function with no frame below it.
    pub caller: Option<F>,
    pub callee: F,
    /// The activations of the caller that called along the edge, whether or not `runs` keeps them.
    pub calling: u64,
    pub calls: u64,
    pub visits: u64,
    /// Marks and counts from activations whose calls did only their own work.
    pub evidence: RunEvidence,
    /// The function most of the edge's uncertain calls may have come through, and how many did: a frame the call popped
    /// on its entry, since a call made as a function's last act looks like one made after it returned.
    pub through: Option<(F, u64)>,
}

impl<F> Edge<F> {
    pub(crate) fn new(caller: Option<F>, callee: F) -> Self {
        Self { caller, callee, calling: 0, calls: 0, visits: 0, evidence: RunEvidence::default(), through: None }
    }

    pub(crate) fn observe(&mut self, calls: u64, visits: u64, clean: bool, ordered: &[u64]) {
        self.calling += 1;
        self.calls += calls;
        self.visits += visits;
        if clean {
            self.evidence.observe(calls, visits, ordered);
        }
    }

    pub(crate) fn map<T>(self, mut convert: impl FnMut(F) -> Option<T>) -> Option<Edge<T>> {
        let caller = match self.caller {
            Some(caller) => Some(convert(caller)?),
            None => None,
        };
        Some(Edge {
            caller, callee: convert(self.callee)?, calling: self.calling, calls: self.calls, visits: self.visits,
            evidence: self.evidence, through: self.through.and_then(|(function, count)| Some((convert(function)?, count))),
        })
    }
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
pub(crate) const EVALUATING: i32 = i32::MIN;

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
    /// Whether an await has returned into this activation: popped after that, it went on past its wait rather than to it.
    resumed: bool,
    /// The functions of activations above it popped by anything but an await returning: each may only have gone to
    /// wait, until an await returns into this frame.
    pending: Vec<u32>,
    /// The frame its visits are charged to, by its place on the stack: its own, or where it is a callback, the newest
    /// frame of the function it is written in; `None` for a comparator's.
    charge: Option<usize>,
    /// The return that ends it, by its place among the story's returns, where one is recorded.
    leaves: Option<usize>,
    /// The newest frame of its function below it, `usize::MAX` for none.
    shadowed: usize,
}

/// The enter graph of one story whose tape is `visits`, each naming a region of `places`, whose functions are
/// `shapes`: its edges, and every call made along them.
pub(crate) fn walk(visits: &[i32], returns: &[(usize, u32)], places: &[Option<Place>], shapes: &[Shape]) -> (Vec<Edge>, Vec<Call>) {
    walk_charging(visits, returns, places, shapes, |_, _, _| {})
}

/// [`walk`], handing `charge` each visit made inside a call, with the call it is charged to by its index and the
/// visit's place in `visits`. A visit is charged to the call whose frame it lands on, and a visit in a callback to the
/// newest open call of the function the callback is written in, since the call handed the callback pays for what it
/// does. A comparator's visits are charged to no call. Calls are handed as they stand when the visit is made: one
/// still open has not ended.
pub(crate) fn walk_charging(visits: &[i32], returns: &[(usize, u32)], places: &[Option<Place>], shapes: &[Shape], mut charge: impl FnMut(&[Call], usize, usize)) -> (Vec<Edge>, Vec<Call>) {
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
    // The return that ends the call each entry visit begins: the newest open entry of its function. A call opened after
    // that one and still open ended without a return, one that threw among them, so it is closed with it and inferred.
    // Calls made while their module evaluated are matched too, or their returns would end the calls on the tape.
    let mut leaves = vec![None; tape.len()];
    let mut open: Vec<(u32, Option<usize>, Option<usize>)> = Vec::new();
    let mut newest_open = vec![None; functions];
    let mut last_on_tape = vec![None; functions];
    let mut contested = Vec::new();
    let (mut came, mut at) = (0, 0);
    for (index, (after, region)) in returns.iter().enumerate() {
        while came < visits.len().min(*after) {
            let on_tape = (origin.get(at) == Some(&came)).then_some(at);
            if let Some(place) = places.get((visits[came] & !EVALUATING) as usize).copied().flatten() {
                if on_tape.is_some() {
                    last_on_tape[place.function as usize] = on_tape;
                }
                if place.entry {
                    let older = newest_open[place.function as usize].replace(open.len());
                    open.push((place.function, on_tape, older));
                }
            }
            at += usize::from(on_tape.is_some());
            came += 1;
        }
        let Some(place) = places.get(*region as usize).copied().flatten().filter(|place| newest_open[place.function as usize].is_some()) else {
            continue;
        };
        while let Some((function, entry, older)) = open.pop() {
            newest_open[function as usize] = older;
            if function == place.function {
                if let Some(entry) = entry {
                    leaves[entry] = Some(index);
                    if let Some(outer) = older.and_then(|older| open[older].1) {
                        let continues_after = last_on_tape[function as usize].and_then(|last| tape.get(next[last])).is_some_and(|place| !place.entry);
                        if !continues_after && origin.get(resumed[entry]).is_some_and(|visit| visit < after) {
                            contested.push((entry, outer));
                        }
                    }
                }
                break;
            }
        }
    }
    // A recursive activation can leave without a return, for example through a finally. If its body looks like
    // the outer activation went on before that return, and neither a later body visit nor a separate return
    // keeps the mark on the inner activation, let the same inference put the return on the outer activation.
    for (inner, outer) in contested.into_iter().rev() {
        if leaves[outer].is_none() {
            leaves[outer] = leaves[inner].take();
        }
    }
    // Only a return some call was matched to is looked for on the stack.
    let mut matched = vec![false; returns.len()];
    for index in leaves.iter().flatten() {
        matched[*index] = true;
    }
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
    // Where each visit's home is visited next, by itself or by a callback written in it.
    let mut homed = vec![usize::MAX; tape.len()];
    let mut coming = vec![usize::MAX; functions];
    for (at, place) in tape.iter().enumerate().rev() {
        if let Some(home) = home[place.function as usize] {
            homed[at] = std::mem::replace(&mut coming[home as usize], at);
        }
    }
    let mut last = vec![usize::MAX; functions];
    // Where each function, or a callback written in it, was visited last.
    let mut latest = vec![usize::MAX; functions];
    // The caller of the call on top of `stack`, a call of `function`: the nearest frame of another function, `u32::MAX` for
    // the root; and where it goes on in its own body, the tape's end for the root.
    let caller = |stack: &[Frame], function: u32, last: &[usize]| {
        let below = stack.iter().rev().find(|frame| frame.function != function).unwrap().function;
        (below, if below == u32::MAX { tape.len() } else { next.get(last[below as usize]).map_or(tape.len(), |at| (*at).min(tape.len())) })
    };
    // A call on top of `stack` goes on where its function's body is visited next, or where a callback written in it runs
    // before the function is called again and before its caller goes on, in its own body or in a callback written in it:
    // a callback stored and run after the call returned runs after its caller went on, unless the call was its caller's
    // last act. A callback of the caller's that the call itself runs, as a visitor is, ends the hold as well.
    let live = |stack: &[Frame], function: u32, last: &[usize], latest: &[usize]| {
        tape.get(next[last[function as usize]]).is_some_and(|place| !place.entry)
            || home[function as usize] == Some(function) && {
                let (below, own) = caller(stack, function, last);
                let until = match home.get(below as usize).copied().flatten() {
                    Some(home) => own.min(homed[latest[home as usize]]),
                    None => own,
                };
                homed[latest[function as usize]] < until && tape[homed[latest[function as usize]]].function != function
            }
    };
    let mut on_stack = vec![0u32; functions];
    let mut edges: Vec<Edge> = Vec::new();
    let mut calls: Vec<Call> = Vec::new();
    // Each edge's calls in call order, each with its caller's activation, its inclusive visits once the call is popped,
    // and whether those hold work of an activation begun before it.
    let mut costs: Vec<Vec<(u32, u64, bool)>> = Vec::new();
    let mut through: Vec<FxHashMap<u32, u64>> = Vec::new();
    let mut activations = 0u32;
    let mut edge_of: FxHashMap<(Option<u32>, u32), usize> = FxHashMap::default();
    // Each function's newest frame, by its place on the stack.
    let mut newest = vec![usize::MAX; functions];
    let mut stack: Vec<Frame> =
        vec![Frame { activation: 0, function: u32::MAX, call: None, visits: 0, begun: 0, oldest: usize::MAX, awaited: false, resumed: false, pending: Vec::new(), charge: None, leaves: None, shadowed: usize::MAX }];
    let pop = |stack: &mut Vec<Frame>, calls: &mut [Call], costs: &mut [Vec<(u32, u64, bool)>], on_stack: &mut [u32], newest: &mut [usize], end: Option<usize>| {
        let frame = stack.pop().unwrap();
        on_stack[frame.function as usize] -= 1;
        newest[frame.function as usize] = frame.shadowed;
        if let Some((call, ordinal)) = frame.call {
            let call = &mut calls[call];
            costs[call.edge][ordinal].1 = frame.visits;
            costs[call.edge][ordinal].2 = frame.oldest < frame.begun || frame.awaited;
            (call.end, call.closed) = (end.unwrap_or(visits.len()), end.is_some());
        }
        let below = stack.last_mut().unwrap();
        below.visits += frame.visits;
        below.oldest = below.oldest.min(frame.oldest);
        below.pending.extend(frame.pending);
        (frame.function, frame.resumed)
    };
    // How many activations of each function may be waiting: popped before an await returned into them, by anything but
    // an await returning, and not yet settled by an await returning into the frame they were popped onto, or into one
    // below it. An activation an await already returned into went on to where the next one began: under sequential
    // awaits it has ended, and where it awaits again, the calls still waiting say so.
    let mut waiting = vec![0u32; functions];
    let pend = |stack: &mut [Frame], waiting: &mut [u32], (function, resumed): (u32, bool)| {
        if !resumed {
            waiting[function as usize] += 1;
            stack.last_mut().unwrap().pending.push(function);
        }
    };
    // Ends each call whose return is among those made before `before` visits, and whatever still stands above it.
    let mut left_by = 0;
    let mut give_back = |before: usize, stack: &mut Vec<Frame>, calls: &mut Vec<Call>, costs: &mut Vec<Vec<(u32, u64, bool)>>, on_stack: &mut Vec<u32>, newest: &mut Vec<usize>, waiting: &mut Vec<u32>| {
        while let Some(&(after, _)) = returns.get(left_by).filter(|(after, _)| *after <= before) {
            if let Some(at) = matched[left_by].then(|| stack.iter().rposition(|frame| frame.leaves == Some(left_by))).flatten() {
                while stack.len() > at + 1 {
                    let gone = pop(stack, calls, costs, on_stack, newest, Some(after));
                    pend(stack, waiting, gone);
                }
                pop(stack, calls, costs, on_stack, newest, Some(after));
            }
            left_by += 1;
        }
    };
    for (at, place) in tape.iter().enumerate() {
        give_back(origin[at], &mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, &mut waiting);
        let function = place.function;
        let here = Some(origin[at]);
        let top = stack.last().unwrap().function;
        // A frame with a recorded return is not popped by inference, so whether the call recurses decides nothing there.
        let recursion = place.entry && top == function && !shapes[function as usize].callback && stack.last().unwrap().leaves.is_none() && {
            // A recursion only where the outer call goes on before its caller visits its own body again.
            next[at] != usize::MAX && resumed[next[at]] < caller(&stack, function, &last).1
        };
        if resumes[at] && top == function && on_stack[function as usize] > 1 && stack.last().unwrap().leaves.is_none() {
            // The outer call goes on: the inner one has ended.
            let gone = pop(&mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
            if !place.resume {
                pend(&mut stack, &mut waiting, gone);
            }
        }
        let returned = !place.entry && on_stack[function as usize] > 0;
        // The frame an entry popped last, below which its caller stands: the call may have been that frame's last act.
        let mut popped = None;
        if returned {
            while stack.last().unwrap().function != function {
                let gone = pop(&mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
                if !place.resume {
                    pend(&mut stack, &mut waiting, gone);
                }
            }
        } else if !recursion {
            while stack.len() > 1 && stack.last().unwrap().leaves.is_none() && {
                let frame = stack.last().unwrap().function;
                frame == function || !(live(&stack, frame, &last, &latest) || place.entry && inside(function, frame))
            } {
                let frame = stack.last().unwrap().function;
                popped = (frame != function).then_some(frame);
                let gone = pop(&mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, here);
                if !place.resume {
                    pend(&mut stack, &mut waiting, gone);
                }
            }
        }
        if place.entry || !returned {
            // A body visit of a function on no frame is a resume: an await returning, or a call the tape missed. It is no call.
            let call = place.entry.then(|| {
                let caller = stack.last().unwrap();
                let key = ((caller.function != u32::MAX).then_some(caller.function), function);
                let edge = *edge_of.entry(key).or_insert_with(|| {
                    edges.push(Edge::new(key.0, function));
                    costs.push(Vec::new());
                    through.push(FxHashMap::default());
                    edges.len() - 1
                });
                if let Some(popped) = popped {
                    *through[edge].entry(popped).or_default() += 1;
                }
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
            stack.push(Frame { activation: activations, function, call, visits: 0, begun: at, oldest, awaited: false, resumed: !place.entry, pending: Vec::new(), charge, leaves: leaves[at], shadowed });
        } else if place.resume {
            let frame = stack.last_mut().unwrap();
            for settled in frame.pending.drain(..) {
                waiting[settled as usize] -= 1;
            }
            frame.awaited |= waiting[function as usize] > 0;
            frame.resumed = true;
        }
        stack.last_mut().unwrap().visits += 1;
        if let Some(call) = stack.last().unwrap().charge.and_then(|frame| stack[frame].call) {
            charge(&calls, call.0, origin[at]);
        }
        last[function as usize] = at;
        if let Some(home) = home[function as usize] {
            latest[home as usize] = at;
        }
    }
    give_back(visits.len(), &mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, &mut waiting);
    while stack.len() > 1 {
        pop(&mut stack, &mut calls, &mut costs, &mut on_stack, &mut newest, None);
    }
    for ((edge, mut costs), through) in edges.iter_mut().zip(costs).zip(through) {
        // Each activation's calls in call order: a stable sort keeps the order within one. An activation one of whose calls
        // took another activation's work proves nothing, as a story that lost part of its test proves nothing.
        costs.sort_by_key(|(activation, _, _)| *activation);
        let mut ordered = Vec::new();
        for run in costs.chunk_by(|one, other| one.0 == other.0) {
            let clean = run.iter().all(|(_, _, foreign)| !foreign);
            ordered.clear();
            if clean && run.len() >= GROWING_CALLS {
                ordered.extend(run.iter().map(|(_, cost, _)| *cost));
            }
            edge.observe(run.len() as u64, run.iter().map(|(_, cost, _)| cost).sum(), clean, &ordered);
        }
        edge.through = through.into_iter().max_by(|one, other| one.1.cmp(&other.1).then(other.0.cmp(&one.0)));
    }
    (edges, calls)
}

#[cfg(test)]
#[path = "story_amplifiers_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "story_amplifiers_returns_tests.rs"]
mod returns_tests;
