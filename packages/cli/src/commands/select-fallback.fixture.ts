import { affectedBy, idOf, nodesOfKind, RUNTIME_EDGES, trailOf, type Relations, type Traversal } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { preconditionDistance, unrecordedByImports, type ExecutionNarrowing, type SelectionCause, type TestDistance } from '@variance-authority/sense/narrowing';

export interface Unrecorded {
  /** The narrowing with the reached ones among its incomplete tests, each with the imports that reach it. */
  readonly narrowing: ExecutionNarrowing;
  /** How far the change travelled to each reached one, by imports. */
  readonly distances: readonly TestDistance[];
  /** The test files the change reaches by imports. */
  readonly reached: readonly string[];
  /** Those it does not. */
  readonly left: readonly string[];
  /** What is said of those left. */
  readonly note?: string;
}

/**
 * `narrowing`, with the imports answering for each test file its record does
 * not hold: one that imports a changed file runs, and any other is left. The
 * graph names tests of every suite, so what it leaves may be another suite's,
 * which skipping costs nothing. A file that only sits with the tests, and a
 * test the graph does not hold either, have no answer here and are in neither
 * list.
 */
export function unrecordedBy(relations: Relations, changed: readonly string[], narrowing: ExecutionNarrowing): Unrecorded {
  const held = [...narrowing.whole, ...narrowing.entered, ...(narrowing.incomplete ?? [])];
  const { traversal } = affectedBy(relations, changed, { through: RUNTIME_EDGES });
  const files = nodesOfKind(relations, 'file');
  const nameOf = (id: number): string => relations.names[id]!;
  const { reached, left, note } = unrecordedByImports(files.map(nameOf), held, files.filter((id) => traversal.mask[id] === 1).map(nameOf));
  const found = trailsOf(relations, traversal, reached);
  return {
    narrowing: found.length === 0 ? narrowing : {
      ...narrowing,
      incomplete: [...(narrowing.incomplete ?? []), ...reached].sort(codeUnitOrder),
      because: [...(narrowing.because ?? []), ...found.map(causeOf)],
    },
    distances: found.map(distanceOf),
    reached,
    left,
    ...(note === undefined ? {} : { note }),
  };
}

/** A test file a change reaches, and the files the change came through, the changed one first. */
interface ReachedTest {
  readonly test: string;
  readonly trail: readonly string[];
}

/** Those of `tests` the walk reached: changed themselves, or importing a changed file. */
function trailsOf(relations: Relations, traversal: Traversal, tests: readonly string[]): readonly ReachedTest[] {
  return tests.flatMap((test) => {
    const id = idOf(relations, 'file', test);
    if (id === undefined || traversal.mask[id] !== 1) return [];
    return [{ test, trail: trailOf(traversal, id).map((step) => relations.names[step]!) }];
  });
}

function causeOf({ test, trail }: ReachedTest): SelectionCause {
  return { test, via: [trail.length === 1 ? { kind: 'precondition', name: test } : { kind: 'importer', trail }] };
}

function distanceOf({ test, trail }: ReachedTest): TestDistance {
  if (trail.length === 1) return preconditionDistance(test, test);
  return { test, bearing: trail.length === 2 ? 'direct' : 'transitive', hops: trail.length - 1, from: trail[0]!, trail };
}
