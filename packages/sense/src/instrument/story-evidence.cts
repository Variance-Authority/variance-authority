// compass: variance-authority.reach.story

import util = require('node:util');
import addon = require('../addon.cjs');

interface Edge {
  readonly caller: number | null;
  readonly callee: number;
  readonly calling: number;
  readonly calls: number;
  readonly visits: number;
  readonly evidence: { readonly sampled: readonly [number, number] | null; readonly growing: boolean };
  readonly through: readonly [number, number] | null;
}

interface StoryRuns {
  readonly capacity: number;
  add(batch: Float64Array): void;
  report(): string;
}

interface Run {
  calls: number;
  visits: number;
  incomplete: boolean;
  ordered?: number[];
}

interface List {
  name: string;
  length: number;
}

interface Growth {
  entry: number;
  list: List;
  regions: Map<number, number>;
}

interface Frame {
  entry: number;
  began: number;
  runs: Map<number, Run>;
  outer?: Frame;
  innerReturned?: true;
  list?: List;
  regions?: Map<number, number>;
}

interface Recording {
  stack: Frame[];
  spare: Frame[];
  open: Map<number, Frame>;
  growth: Map<number, Map<string, Growth | null> | null>;
  counts: number[];
  visits: number;
  ambiguous: boolean;
  growthPartial: boolean;
  amplifierRunsOmitted: boolean;
  teardown: boolean;
  runs: StoryRuns | undefined;
  batch: Float64Array;
  words: number;
  rootCounted: boolean;
}

// A doubling series spans at most 32 non-empty JavaScript array lengths.
const ARRAY_SAMPLES = 32;
const ORDERED_CALLS = 256;
// An entry without an observed return can look like recursion even at a
// constant call depth. Bound unresolved frames, including recycled ones.
const OPEN_FRAMES = 1024;
const isArray = Array.isArray;

function frame(entry: number, began: number): Frame {
  return { entry, began, runs: new Map() };
}

/** Assigns visits to caller activations and submits completed runs to the detector's reducer. */
function createEvidence() {
  const Runs = (addon.native() as { StoryRuns?: new () => StoryRuns } | undefined)?.StoryRuns;
  const owners: number[] = [];
  const cases = new Map<string, Recording>();
  let active: Recording | undefined;

  const flush = (state: Recording): void => {
    if (state.words > 0) state.runs?.add(state.batch.subarray(0, state.words));
    state.words = 0;
  };

  const count = (state: Recording, caller: Frame): void => {
    if (state.runs === undefined) return;
    for (const [callee, run] of caller.runs) {
      if (run.incomplete) {
        state.amplifierRunsOmitted = true;
        continue;
      }
      const costs = run.ordered;
      const kept = costs?.length ?? 0;
      if (state.words + 5 + kept > state.batch.length) flush(state);
      state.batch[state.words++] = caller.entry;
      state.batch[state.words++] = callee;
      state.batch[state.words++] = run.calls;
      state.batch[state.words++] = run.visits;
      state.batch[state.words++] = kept;
      if (costs !== undefined) state.batch.set(costs, state.words);
      state.words += kept;
    }
  };

  const close = (state: Recording, returned: boolean): void => {
    const finished = state.stack.pop()!;
    const caller = state.stack[state.stack.length - 1]!;
    const cost = state.visits - finished.began;
    const run = caller.runs.get(finished.entry) ?? caller.runs.set(finished.entry, { calls: 0, visits: 0, incomplete: false }).get(finished.entry)!;
    if (run.calls === 1) run.ordered = [run.visits, cost];
    else if (run.calls < ORDERED_CALLS) run.ordered?.push(cost);
    else if (run.calls === ORDERED_CALLS) delete run.ordered;
    run.calls += 1;
    run.visits += cost;
    run.incomplete ||= !returned;
    // If a recursive ancestor ends without its own marker, a return
    // matched to an inner frame could have belonged to that ancestor.
    if (!returned && finished.innerReturned) state.ambiguous = true;
    const outer = finished.outer;
    if (outer === undefined) state.open.delete(finished.entry);
    else {
      state.open.set(finished.entry, outer);
      if (returned) outer.innerReturned = true;
      if (outer.regions !== undefined) {
        outer.regions.set(finished.entry, (outer.regions.get(finished.entry) ?? 0) + 1);
        for (const [region, visits] of finished.regions ?? []) {
          outer.regions.set(region, (outer.regions.get(region) ?? 0) + visits);
        }
      }
    }
    state.spare.push(finished);
    if (returned) count(state, finished);
    if (finished.list === undefined || finished.regions === undefined) return;
    const recorded = state.growth.get(finished.entry);
    if (recorded === null) return;
    const points = recorded ?? new Map<string, Growth | null>();
    if (recorded === undefined) state.growth.set(finished.entry, points);
    const point = `${finished.list.length}:${finished.list.name}`;
    const seen = points.get(point);
    if (seen === null) return;
    if (seen === undefined && points.size === ARRAY_SAMPLES) {
      state.growth.set(finished.entry, null);
      state.growthPartial = true;
      return;
    }
    if (!returned) {
      // The tape may still place this call. Let it answer for this
      // parameter and length, keeping other completed measurements.
      points.set(point, null);
      state.growthPartial = true;
      return;
    }
    if (seen === undefined) {
      points.set(point, { entry: finished.entry, list: finished.list, regions: finished.regions });
    } else for (const [region, visits] of finished.regions) {
      if (visits > (seen.regions.get(region) ?? 0)) seen.regions.set(region, visits);
    }
  };

  const newest = (stack: readonly Frame[], owner: number): number => {
    for (let at = stack.length - 1; at > 0; at -= 1) if (stack[at]!.entry === owner) return at;
    return 0;
  };

  const endScope = (state: Recording): void => {
    while (state.stack.length > 1) close(state, false);
  };

  return {
    register(base: number, local: readonly number[]) {
      for (const [ordinal, owner] of local.entries()) {
        owners[base + ordinal] = owner < 0 ? owner - 2 * base : owner === 0 ? 0 : base + owner;
      }
    },
    use(key: string) {
      // The writer assigns work after a case to its teardown. Before the
      // first case there is no active evidence and setup stays uncounted.
      if (key !== '') {
        active = cases.get(key);
        if (active === undefined) {
          const runs = Runs === undefined ? undefined : new Runs();
          active = {
            stack: [frame(0, 0)], spare: [], open: new Map(), growth: new Map(),
            counts: [], visits: 0, ambiguous: false, growthPartial: false, amplifierRunsOmitted: false, teardown: false,
            runs, batch: new Float64Array(runs?.capacity ?? 0), words: 0, rootCounted: false,
          };
          cases.set(key, active);
        }
      } else if (active !== undefined && !active.teardown) {
        active.teardown = true;
        endScope(active);
      }
    },
    visit(region: number) {
      if (active === undefined || region < 0) return;
      active.counts[region] = (active.counts[region] ?? 0) + 1;
      if (active.ambiguous) return;
      const encoded = owners[region];
      if (encoded === undefined || encoded < 0 && encoded % 2 !== 0) {
        active.ambiguous = true;
        return;
      }
      const stack = active.stack;
      const owner = encoded < 0 ? -encoded / 2 : encoded;
      if (owner === 0) return;
      if (encoded < 0 && stack.filter(open => open.entry === owner).length > 1) {
        active.ambiguous = true;
        return;
      }
      if (owner === region) {
        if (stack.length > OPEN_FRAMES) {
          active.ambiguous = true;
          stack.length = 1;
          active.open.clear();
          active.spare.length = 0;
          active.growth.clear();
          active.runs = undefined;
          return;
        }
        const opened = active.spare.pop() ?? frame(owner, active.visits);
        opened.entry = owner;
        opened.began = active.visits;
        opened.runs.clear();
        delete opened.list;
        delete opened.regions;
        delete opened.innerReturned;
        const outer = active.open.get(owner);
        if (outer === undefined) delete opened.outer;
        else {
          opened.outer = outer;
          if (outer.regions !== undefined) opened.regions = new Map();
        }
        active.open.set(owner, opened);
        stack.push(opened);
      }
      else if (stack[stack.length - 1]!.entry !== owner) {
        const depth = newest(stack, owner);
        if (depth === 0) {
          active.ambiguous = true;
          return;
        }
        while (stack.length > depth + 1) close(active, false);
      }
      active.visits += 1;
      const current = stack[stack.length - 1]!;
      const regions = current.regions;
      if (regions !== undefined && region !== owner) regions.set(region, (regions.get(region) ?? 0) + 1);
    },
    handed(entry: number, names: string, values: readonly unknown[]) {
      if (active === undefined || active.ambiguous || active.growth.get(entry) === null) return;
      const current = active.open.get(entry);
      if (current === undefined) return;
      let longest = current.list?.length ?? 0;
      for (let at = 0; at < values.length; at += 1) {
        const value = values[at];
        const length = !util.types.isProxy(value) && isArray(value) ? value.length : 0;
        if (length <= longest) continue;
        const name = names.split(',')[at];
        if (name === undefined) continue;
        longest = length;
        current.list = { name, length };
        current.regions ??= new Map();
      }
    },
    returned(entry: number) {
      if (active === undefined || active.ambiguous) return;
      const depth = newest(active.stack, entry);
      if (depth === 0) return;
      while (active.stack.length > depth + 1) close(active, false);
      close(active, true);
    },
    read(key: string) {
      const state = cases.get(key);
      if (state === undefined) return undefined;
      const counts: [number, number][] = [];
      state.counts.forEach((visits, region) => counts.push([region, visits]));
      // The writer reads once the attempt and its hooks have settled.
      if (state.teardown) endScope(state);
      if (state.ambiguous || state.stack.length !== 1) return { counts, amplifiers: undefined, growth: undefined, growthPartial: false };
      if (!state.rootCounted) {
        count(state, state.stack[0]!);
        flush(state);
        state.rootCounted = true;
      }
      return {
        counts,
        amplifiers: state.runs === undefined ? undefined : JSON.parse(state.runs.report()) as Edge[],
        growth: [...state.growth.values()].flatMap(points => [...(points?.values() ?? [])].filter(point => point !== null)),
        growthPartial: state.growthPartial,
        amplifierRunsOmitted: state.amplifierRunsOmitted,
      };
    },
    reset() {
      active = undefined;
      cases.clear();
    },
  };
}

export = { createEvidence };
