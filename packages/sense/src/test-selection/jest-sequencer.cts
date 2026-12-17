/**
 * The module a Jest configuration wrapped by `withTestSelection` names as its
 * `testSequencer`.
 *
 * Jest takes a sequencer as a path and constructs it in the process that loaded
 * the configuration, so what that configuration was handed is still in memory:
 * `jest-placing.ts` leaves the project's own sequencer and the placement under
 * a symbol on `globalThis`. Every method is the project's sequencer's, except
 * `shard`, which places whole files by the rule every runner's shard is placed by,
 * and `sort`, which first asks whether a selected run found a file: Jest calls it
 * once, after every project's filter and before it decides the run has no tests.
 * A selected run's `sort` then fills the transform cache before Jest's workers start,
 * and what Jest's own sequencer sorted is put in the order `run-order.ts` gives.
 */

/** Where the configuration leaves the sequencer; mirrors `HANDED` in `jest-placing.ts`. */
const HANDED = Symbol.for('variance-authority:jest-sequencer');

interface Shard {
  readonly shardIndex: number;
  readonly shardCount: number;
}

type Sortable = object & { sort: (tests: unknown[]) => unknown; hasFailed?: (test: unknown) => boolean };

interface Handed {
  readonly made: (globalConfig: object) => void;
  readonly sorting: (tests: readonly unknown[], globalConfig: object) => void;
  readonly own: () => new (options: unknown) => Sortable;
  readonly shard: (tests: { path: string }[], options: Shard) => Promise<unknown[]>;
  /** Fills Jest's transform cache with what the record says `tests` load; absent on a run that selects nothing. */
  readonly warming?: (tests: readonly unknown[], globalConfig: object) => Promise<void>;
  /** Puts what Jest's own sequencer sorted in the order the run starts it; a project's own sequencer keeps its order. */
  readonly ordered: (sorted: readonly { path: string }[], globalConfig: object, failed: (test: unknown) => boolean) => Promise<unknown>;
}

class PlacingSequencer {
  constructor(options: { readonly globalConfig: object }) {
    const handed = (globalThis as { [HANDED]?: Handed })[HANDED];
    if (handed === undefined) {
      throw new Error(
        'variance-authority: this sequencer places a shard by recorded time, and no configuration wrapped by ' +
          '`withTestSelection` handed it one in this process',
      );
    }
    // Made before any filter or shard: whether the run is one is known here first.
    handed.made(options.globalConfig);
    const inner = new (handed.own())(options);
    return new Proxy(inner, {
      get(target, key) {
        if (key === 'shard') return (tests: { path: string }[], shard: Shard) => handed.shard(tests, shard);
        if (key === 'sort') {
          return async (tests: unknown[]) => {
            handed.sorting(tests, options.globalConfig);
            await handed.warming?.(tests, options.globalConfig);
            const sorted = await target.sort(tests) as { path: string }[];
            return handed.ordered(sorted, options.globalConfig, (test) => target.hasFailed?.(test) === true);
          };
        }
        const value = Reflect.get(target, key, target) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }
}

export = PlacingSequencer;
