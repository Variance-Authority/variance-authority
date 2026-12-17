import { describe, expect, it } from 'vitest';
import type { Step } from './fold.js';
import type { Stop } from './read.js';
import type { Region } from './story-regions.js';

/**
 * The reader as it ships: built, because the story format it reads `require`s
 * its neighbours by the names the build gives them.
 */
const { drawRoute } = (await import('../../dist/story/read.js')) as typeof import('./read.js');
const { EVALUATING } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');

const ROOT = '/checkout';

/** `cart.ts`: a module with a function holding a loop, and a helper. */
const CART: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 40 },
  { kind: 'function', name: 'removeItem', path: 'entry', startLine: 12, endLine: 30 },
  { kind: 'loop', name: 'removeItem', path: 'for#0/body', startLine: 18, endLine: 20 },
  { kind: 'branch', name: 'removeItem', path: 'for#0/body/if#0/then', startLine: 19, endLine: 19 },
  { kind: 'function', name: 'price', path: 'entry', startLine: 32, endLine: 36 },
];

/** A story over `cart.ts` (rows 0–4) and `format.ts` (rows 5–6), from visits spelled as ordinals. */
function story(visits: number[], before: number[] = []) {
  return {
    file: '/checkout/src/cart.test.ts',
    name: 'cart > removes the last item',
    rows: [['src/cart.ts', 5], [7, 2]] as [string | number, number][],
    before: Int32Array.from(before),
    visits: Int32Array.from(visits),
    untaped: 0,
    interleaved: 0,
    notes: [] as [number, string][],
    beforeNotes: [] as [number, string][],
    lines: [] as [number, number, number, 1?][],
    beforeLines: [] as [number, number, number, 1?][],
    unnoted: 0,
  };
}

/** A route in one line: a declaration by name, `loaded[...]`, and `(…)` for a loop. */
function drawn(steps: readonly Step<Stop>[]): string {
  return steps
    .map((step) => {
      if ('repeat' in step) return `(${drawn(step.repeat)})`;
      const stop = step.token;
      return 'loaded' in stop ? `loaded[${stop.loaded.join(',')}]` : stop.place.name || `${stop.place.file}:top`;
    })
    .join(' ');
}

describe('a route', () => {
  it('goes through declarations, with a loop drawn once and each pass\'s arms added to the stop it took them in', () => {
    const route = drawRoute(ROOT, story([1, 2, 3, 4, 2, 4, 2, 3, 4]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(drawn(route.route)).toBe('(removeItem price)');
    expect(route.route[0]).toEqual({
      times: 3,
      repeat: [
        {
          token: {
            place: { file: 'src/cart.ts', name: 'removeItem', kind: 'function', at: 'src/cart.ts#removeItem/entry', startLine: 12, endLine: 30 },
            entered: 1,
            arms: [
              { path: 'for#0/body', at: 'src/cart.ts#removeItem/for#0/body', startLine: 18, endLine: 20, times: 3 },
              { path: 'for#0/body/if#0/then', at: 'src/cart.ts#removeItem/for#0/body/if#0/then', startLine: 19, endLine: 19, times: 2 },
            ],
          },
        },
        { token: { place: expect.objectContaining({ name: 'price' }), entered: 3, arms: [] } },
      ],
    });
  });

  it('counts a declaration entered again without leaving it as one stop entered twice', () => {
    const route = drawRoute(ROOT, story([4, 4, 1]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route.route).toMatchObject([{ token: { place: { name: 'price' }, entered: 2 } }, { token: { entered: 1 } }]);
  });

  it('draws modules evaluated one inside another as one stop naming each file once', () => {
    const E = EVALUATING;
    const route = drawRoute(ROOT, story([0 | E, 5 | E, 0 | E, 1]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(drawn(route.route)).toBe('loaded[src/cart.ts,src/format.ts] removeItem');
  });

  it('adds up the times of the passes of a loop that loaded a module each time round', () => {
    const E = EVALUATING;
    const told = { ...story([0 | E, 1, 0 | E, 1]), stamps: Float64Array.from([0, 1, 4, 10]), end: 12 };
    const route = drawRoute(ROOT, told, ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route.route).toMatchObject([{ times: 2, repeat: [
      { token: { loaded: ['src/cart.ts'], time: { at: 0, leg: 7 } } },
      { token: { place: { name: 'removeItem' }, time: { at: 1, leg: 5 } } },
    ] }]);
  });

  it('draws a module the recording holds no regions for as its file, and says so', () => {
    const route = drawRoute(ROOT, story([1, 6, 1]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(drawn(route.route)).toBe('removeItem src/format.ts:top removeItem');
    expect(route.unresolved).toEqual(['src/format.ts']);
    expect(route.files).toEqual(['src/cart.ts', 'src/format.ts']);
  });

  it('keeps what ran before the case apart from the case, and names the test file inside the checkout', () => {
    const route = drawRoute(ROOT, story([1], [4]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect([drawn(route.before), drawn(route.route), route.file]).toEqual(['price', 'removeItem', 'src/cart.test.ts']);
  });

  it('is a route with nowhere on it when the case reached nothing', () => {
    const route = drawRoute(ROOT, story([]), ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect([route.route, route.files]).toEqual([[], []]);
  });

  it('names the arms of each declaration it stopped at that the case never went into, leaving out one inside an arm it lists', () => {
    const files = ['src/cart.ts', 'src/format.ts'];
    const removeItem = { file: 'src/cart.ts', name: 'removeItem', kind: 'function', at: 'src/cart.ts#removeItem/entry', startLine: 12, endLine: 30 };
    expect(drawRoute(ROOT, story([1, 4]), files, [CART, undefined]).untaken).toEqual([
      { place: removeItem, arms: [{ path: 'for#0/body', at: 'src/cart.ts#removeItem/for#0/body', startLine: 18, endLine: 20 }] },
    ]);
    expect(drawRoute(ROOT, story([1, 2]), files, [CART, undefined]).untaken).toEqual([
      { place: removeItem, arms: [{ path: 'for#0/body/if#0/then', at: 'src/cart.ts#removeItem/for#0/body/if#0/then', startLine: 19, endLine: 19 }] },
    ]);
  });

  it('puts what was said on the stop the case was at, and what came before any stop apart', () => {
    const said = { ...story([1, 4, 1, 4], [4]), beforeNotes: [[0, 'eyes arrange']] as [number, string][], notes: [[0, 'eyes act'], [1, 'price 1'], [3, 'price 2'], [4, 'done']] as [number, string][] };
    const route = drawRoute(ROOT, said, ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route.opening).toEqual({ before: ['eyes arrange'], route: ['eyes act'] });
    // Two passes of removeItem, price fold into one, and the pass's lines are added in order.
    expect(route.route).toMatchObject([{ times: 2, repeat: [{ token: { place: { name: 'removeItem' }, said: ['price 1', 'price 2'] } }, { token: { place: { name: 'price' }, said: ['done'] } }] }]);
  });

  it('says each test line where the case was, in the order it came in with what was said there, a hook\'s as a hook\'s', () => {
    const lined = {
      ...story([1, 4], [4]),
      beforeLines: [[0, 2, 0, 1]] as [number, number, number, 1?][],
      notes: [[1, 'price 1'], [1, 'price 2']] as [number, string][],
      lines: [[0, 5, 0], [1, 6, 0], [1, 7, 1]] as [number, number, number, 1?][],
    };
    const route = drawRoute(ROOT, lined, ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route.opening).toEqual({ before: ['hook line 2'], route: ['test line 5'] });
    expect(route.route).toMatchObject([
      { token: { place: { name: 'removeItem' }, said: ['test line 6', 'price 1', 'test line 7', 'price 2'] } },
      { token: { place: { name: 'price' } } },
    ]);
  });

  it('counts an arm taken before the case as taken, and names nothing in a file the recording holds no regions for', () => {
    const files = ['src/cart.ts', 'src/format.ts'];
    expect(drawRoute(ROOT, story([1, 2, 6], [3]), files, [CART, undefined]).untaken).toEqual([]);
  });

  it('keeps two declarations of one name as two stops, each with its own arms', () => {
    // Two `handle`s, as two methods of one name in two object literals are.
    const twins: Region[] = [
      { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 20 },
      { kind: 'function', name: 'handle', path: 'entry', startLine: 2, endLine: 6 },
      { kind: 'branch', name: 'handle', path: 'if#0/then', startLine: 3, endLine: 3 },
      { kind: 'function', name: 'handle', path: 'entry', startLine: 10, endLine: 14 },
      { kind: 'branch', name: 'handle', path: 'if#0/then', startLine: 11, endLine: 11 },
    ];
    const route = drawRoute(ROOT, story([1, 2, 3]), ['src/cart.ts', 'src/format.ts'], [twins, undefined]);
    expect(route.route).toMatchObject([
      { token: { place: { at: 'src/cart.ts#handle/entry', startLine: 2 }, arms: [{ at: 'src/cart.ts#handle/if#0/then' }] } },
      { token: { place: { at: 'src/cart.ts#handle~2/entry', startLine: 10 }, arms: [] } },
    ]);
    expect(route.untaken).toEqual([
      { place: expect.objectContaining({ at: 'src/cart.ts#handle~2/entry' }), arms: [{ path: 'if#0/then', at: 'src/cart.ts#handle~2/if#0/then', startLine: 11, endLine: 11 }] },
    ]);
  });

  it('says where the case moved into another document or the runner, and counts the documents', () => {
    const paged = {
      ...story([1, 4, 1]),
      notes: [[2, 'clicked']] as [number, string][],
      lines: [[0, 5, 0]] as [number, number, number, 1?][],
      parts: [[0, 0, 1, 1], [1, 0, 1, 2], [2, 0, 0, 0], [2, 1, 1, 2]] as [number, number, number, number][],
    };
    const route = drawRoute(ROOT, paged, ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route.opening).toEqual({ route: ['test line 5', 'in document 1'] });
    expect(route.route).toMatchObject([
      { token: { place: { name: 'removeItem' }, said: ['in document 2'] } },
      { token: { place: { name: 'price' }, said: ['in the runner', 'clicked', 'in document 2'] } },
      { token: { place: { name: 'removeItem' } } },
    ]);
    expect(route.documents).toBe(2);
  });

  it('draws only what each place said, unfolded and in the order said, then each other place visited, when asked for what was said', () => {
    // The module's top, then `removeItem` and `price` three times round, saying something at five of the stops.
    const told = { ...story([0, 1, 4, 1, 4, 1, 4]), notes: [[0, 'opened'], [2, 'handed a'], [3, 'handed p1'], [4, 'handed b'], [6, 'handed c'], [7, 'handed p3']] as [number, string][] };
    const files = ['src/cart.ts', 'src/format.ts'];
    const said = drawRoute(ROOT, told, files, [CART, undefined], { said: true });
    expect(drawn(said.route)).toBe('removeItem price removeItem removeItem price src/cart.ts:top');
    // What each place said, as a reader of notes gathers it, is what the folded route says.
    const byPlace = (steps: readonly Step<Stop>[]): Record<string, readonly string[]> => {
      const out: Record<string, string[]> = {};
      const walk = (all: readonly Step<Stop>[]): void => {
        for (const step of all) {
          if ('repeat' in step) walk(step.repeat);
          else if ('place' in step.token) (out[step.token.place.at] ??= []).push(...(step.token.said ?? []));
        }
      };
      walk(steps);
      return out;
    };
    const full = drawRoute(ROOT, told, files, [CART, undefined]);
    expect(byPlace(said.route)).toEqual(byPlace(full.route));
    expect(said.opening).toEqual({ route: ['opened'] });
    expect(drawRoute(ROOT, { ...story([]), notes: [[1, 'late']] as [number, string][] }, files, [CART, undefined], { said: true }).opening).toEqual({ route: ['late'] });
    expect({ files: said.files, unresolved: said.unresolved, untaken: said.untaken }).toEqual({ files: full.files, unresolved: full.unresolved, untaken: full.untaken });
    // What was said while a module loaded stays on the file that loaded, and the module still counts as entered.
    const loading = { ...story([5 | EVALUATING, 1]), notes: [[1, 'loading']] as [number, string][] };
    const loaded = drawRoute(ROOT, loading, files, [CART, undefined], { said: true });
    expect(loaded.route).toMatchObject([{ token: { loaded: ['src/format.ts'], said: ['loading'] } }, { token: { place: { name: 'removeItem' } } }]);
    expect(loaded.files).toEqual(drawRoute(ROOT, loading, files, [CART, undefined]).files);
  });

  it('names the project the case ran under, and says a page was lost where the story says so', () => {
    const route = drawRoute(ROOT, { ...story([1]), project: 'firefox', lost: true }, ['src/cart.ts', 'src/format.ts'], [CART, undefined]);
    expect(route).toMatchObject({ project: 'firefox', lost: true });
    expect(route.documents).toBeUndefined();
  });
});
