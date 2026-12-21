// compass: variance-authority.reach.story

/** Counts of one edge, in the coordinates of the realm that ran it. */
interface Crossing {
  caller: number;
  callee: number;
  calling: number;
  calls: number;
  visits: number;
  single?: number;
  repeated?: [calls: number, visits: number];
}

interface Run {
  calls: number;
  visits: number;
  incomplete: boolean;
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

// A doubling series spans at most 32 non-empty JavaScript array lengths.
const ARRAY_SAMPLES = 32;

function frame(entry: number, began: number): Frame {
  return { entry, began, runs: new Map() };
}

function caseEvidence() {
  return {
    stack: [frame(0, 0)], spare: [] as Frame[], edges: new Map<number, Map<number, Crossing>>(),
    open: new Map<number, Frame>(), growth: new Map<number, Map<string, Growth> | null>(),
    counts: [] as number[], visits: 0, ambiguous: false, growthCapped: false, teardown: false,
  };
}

/** Counts calls as they finish. A closed run is reduced to one sample per edge. */
function createEvidence(lengthOf: (value: unknown) => number) {
  const owners: number[] = [];
  const cases = new Map<string, ReturnType<typeof caseEvidence>>();
  let active: ReturnType<typeof caseEvidence> | undefined;

  const count = (caller: Frame, edges: Map<number, Crossing>): void => {
    for (const [callee, run] of caller.runs) {
      if (run.incomplete) continue;
      const edge = edges.get(callee) ?? edges.set(callee, { caller: caller.entry, callee, calling: 0, calls: 0, visits: 0 }).get(callee)!;
      edge.calling += 1;
      edge.calls += run.calls;
      edge.visits += run.visits;
      if (run.calls === 1) edge.single = Math.max(run.visits, edge.single ?? 0);
      else if (edge.repeated === undefined || run.visits > edge.repeated[1] ||
        (run.visits === edge.repeated[1] && run.calls > edge.repeated[0])) {
        edge.repeated = [run.calls, run.visits];
      }
    }
  };

  const close = (state: ReturnType<typeof caseEvidence>, returned: boolean): void => {
    const finished = state.stack.pop()!;
    const caller = state.stack[state.stack.length - 1]!;
    const cost = state.visits - finished.began;
    const run = caller.runs.get(finished.entry) ?? caller.runs.set(finished.entry, { calls: 0, visits: 0, incomplete: false }).get(finished.entry)!;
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
    if (!returned) return;
    if (finished.runs.size > 0) {
      const edges = state.edges.get(finished.entry) ?? state.edges.set(finished.entry, new Map()).get(finished.entry)!;
      count(finished, edges);
    }
    if (finished.list === undefined || finished.regions === undefined) return;
    const recorded = state.growth.get(finished.entry);
    if (recorded === null) return;
    const points = recorded ?? new Map<string, Growth>();
    if (recorded === undefined) state.growth.set(finished.entry, points);
    const point = `${finished.list.length}:${finished.list.name}`;
    const seen = points.get(point);
    if (seen === undefined) {
      if (points.size === ARRAY_SAMPLES) {
        state.growth.set(finished.entry, null);
        state.growthCapped = true;
      } else points.set(point, { entry: finished.entry, list: finished.list, regions: finished.regions });
    } else for (const [region, visits] of finished.regions) {
      if (visits > (seen.regions.get(region) ?? 0)) seen.regions.set(region, visits);
    }
  };

  const newest = (stack: readonly Frame[], owner: number): number => {
    for (let at = stack.length - 1; at > 0; at -= 1) if (stack[at]!.entry === owner) return at;
    return 0;
  };

  const endScope = (state: ReturnType<typeof caseEvidence>): void => {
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
      if (key !== '') active = cases.get(key) ?? cases.set(key, caseEvidence()).get(key);
      else if (active !== undefined && !active.teardown) {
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
        const length = lengthOf(values[at]);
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
      if (state.ambiguous || state.stack.length !== 1) return { counts, amplifiers: undefined, growth: undefined, growthCapped: false };
      const root = new Map<number, Crossing>();
      count(state.stack[0]!, root);
      return {
        counts,
        amplifiers: [...root.values(), ...[...state.edges.values()].flatMap(edges => [...edges.values()])],
        growth: [...state.growth.values()].flatMap(points => points === null ? [] : [...points.values()]),
        growthCapped: state.growthCapped,
      };
    },
    reset() {
      active = undefined;
      cases.clear();
    },
  };
}

export = { createEvidence };
