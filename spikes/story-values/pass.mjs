/**
 * Throwaway: one pass over every story of a checkout, then the shipped guards,
 * classes and tiers over every function of one package.
 *
 *   node spikes/story-values/pass.mjs <checkout> <package dir> <out.json>
 *
 * It reads each story once and puts each `handed` or `returned` note on the
 * function of the visit it stands under, as `drawRoute` does, without drawing a
 * route. The shipped command draws every route again for every function.
 * Run `yarn build` first: it reads this repository's `dist/`.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const dist = new URL('../../packages/sense/dist/', import.meta.url);
const load = (path) => import(new URL(path, dist).href);
const { default: format } = await load('story/format.cjs');
const { default: moduleIds } = await load('test-selection/module-id.cjs');
const { storyDirectories, recordOfStories } = await load('story/directory.js');
const { regionsOfStory, placesOf, inCheckout } = await load('story/read.js');
const { regionGuards } = await load('test-selection/region-effects.js');
const { valuesOf, handedOf, classOf } = await load('test-selection/grow-values.js');

const [root, under, out] = process.argv.slice(2);
const started = performance.now();
const functions = new Map();
const modules = new Map();
const totals = { stories: 0, bytes: 0, visits: 0, notes: 0, handed: 0, returned: 0, unnoted: 0, untaped: 0, cut: 0, unresolved: 0, loading: 0 };
let snapshot;

/** A module's functions by ordinal, read from the snapshot once per module id. */
function moduleOf(path, story, row) {
  const [id, count] = story.rows[row];
  const key = `${id}\0${count}`;
  let held = modules.get(key);
  if (held !== undefined) return held;
  // One row asked at a time keeps this on the shipped lookup; each is asked once.
  const { regions: [regions] } = regionsOfStory(path, { rows: [[id, count]] });
  const file = inCheckout(root, moduleIds.pathOf(id));
  const test = /(?:^|\/)__tests__\//.test(file);
  held = { file, test, inside: file.startsWith(under) && !test };
  if (regions !== undefined) {
    const { places } = placesOf(file, regions);
    const nth = new Map();
    held.at = places.map((place, ordinal) => {
      const region = regions[ordinal];
      const name = `${region.name}\0${region.path}`;
      const n = (nth.get(name) ?? 0) + 1;
      nth.set(name, n);
      const known = functions.get(place.at);
      if (known !== undefined && known.digest === id) return known;
      const fn = { at: place.at, digest: id, file, name: place.name, kind: place.kind, startLine: place.startLine, address: `${name}\0${n}`, inside: held.inside, cases: new Map(), entered: new Set(), shell: 0, incomplete: 0 };
      functions.set(place.at, fn);
      return fn;
    });
    held.entry = regions.map((region) => region.path === 'entry');
  }
  modules.set(key, held);
  return held;
}

for (const directory of storyDirectories(root)) {
  let names;
  try { names = readdirSync(directory); } catch { continue; }
  for (const name of names) {
    if (format.readingOf(name) === undefined) continue;
    const path = join(directory, name);
    snapshot = recordOfStories(dirname(path));
    const bytes = readFileSync(path);
    const story = format.decodeStory(bytes);
    totals.stories += 1;
    totals.bytes += bytes.length;
    totals.unnoted += story.unnoted;
    totals.untaped += story.untaped;
    const one = `${inCheckout(root, story.file)}\0${story.name}`;
    const owner = [];
    story.rows.forEach(([, count], row) => { for (let i = 0; i < count; i += 1) owner.push(row); });
    const bases = [];
    story.rows.reduce((sum, [, count]) => { bases.push(sum); return sum + count; }, 0);
    const stand = (visit) => {
      const index = visit & 0x7fffffff;
      const row = owner[index];
      const module = moduleOf(path, story, row);
      return { module, ordinal: index - bases[row], loading: (visit & format.EVALUATING) !== 0 };
    };
    for (const [visits, notes, lines] of [[story.before, story.beforeNotes, []], [story.visits, story.notes, story.lines]]) {
      totals.visits += visits.length;
      // A shell function: one entered from a test file's own region, where the runner's recording holds those, or by
      // the first visit after a line of the test.
      let fromTest = false;
      for (const visit of visits) {
        const { module, ordinal, loading } = stand(visit);
        if (!loading && module.inside) {
          const fn = module.at?.[ordinal];
          fn?.entered.add(one);
          if (fromTest && module.entry?.[ordinal]) fn.shell += 1;
        }
        fromTest = !loading && module.test;
      }
      for (const [at] of lines) {
        if (at >= visits.length) continue;
        const { module, ordinal, loading } = stand(visits[at]);
        if (!loading && module.entry?.[ordinal]) module.at[ordinal].shell += 1;
      }
      let reached = 0;
      for (const [at, text] of notes) {
        totals.notes += 1;
        const handed = text.startsWith('handed ');
        if (!handed && !text.startsWith('returned ')) { reached = Math.max(reached, at); continue; }
        totals[handed ? 'handed' : 'returned'] += 1;
        if (text.endsWith('…')) totals.cut += 1;
        // A note never stands before one already said, as `drawRoute` hears them.
        reached = Math.max(reached, at);
        if (reached === 0) continue;
        const { module, ordinal, loading } = stand(visits[reached - 1]);
        if (loading) { totals.loading += 1; continue; }
        const fn = module.at?.[ordinal];
        if (fn === undefined) { totals.unresolved += 1; continue; }
        if (!fn.inside) continue;
        const said = fn.cases.get(one) ?? fn.cases.set(one, new Map()).get(one);
        said.set(text, (said.get(text) ?? 0) + 1);
      }
    }
  }
}
const read = performance.now();

const own = [...functions.values()].filter((fn) => fn.inside && fn.kind === 'function' && fn.entered.size > 0);
const guards = regionGuards(root, new Map([...new Set(own.map((fn) => fn.file))].map((file) => [file, { snapshot }])));
const misplaced = { notes: 0, functions: new Set() };
const rows = own.map((fn) => {
  const all = guards.get(fn.file);
  const text = Array.isArray(all) ? all.find((one) => one.address === fn.address) : undefined;
  const notes = [...fn.cases].map(([name, said]) => ({ case: name, notes: [...said.keys()] }));
  const params = valuesOf(text?.parameters ?? [], text?.guards ?? [], notes);
  // A note naming none of the function's own parameters was said by another function.
  for (const said of fn.cases.values()) {
    for (const [note, times] of said) {
      if (!note.startsWith('handed ') || text === undefined) continue;
      const first = [...handedOf(note).keys()][0];
      if (first !== undefined && !text.parameters.includes(first)) { misplaced.notes += times; misplaced.functions.add(fn.at); }
    }
  }
  const unhanded = params.flatMap((param) => param.unhanded.map((one) => ({ subject: param.name, ...one })));
  return {
    file: fn.file, name: fn.name, startLine: fn.startLine, shell: fn.shell > 0, entered: fn.entered.size, stories: fn.cases.size,
    guards: text?.guards ?? null, parameters: text?.parameters ?? null, generator: text?.generator ?? false, params,
    first: unhanded.filter((one) => one.tier === 1).length, second: unhanded.filter((one) => one.tier === 2).length, unhanded,
  };
});
const address = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.startLine - b.startLine);
const orders = {
  A: rows.filter((r) => r.unhanded.length > 0).sort((a, b) => b.shell - a.shell || b.first - a.first || b.second - a.second || address(a, b)),
  B: rows.filter((r) => r.unhanded.length > 0).sort((a, b) => b.first - a.first || b.second - a.second || address(a, b)),
  C: rows.filter((r) => r.first > 0).sort((a, b) => b.entered - a.entered || address(a, b)),
};
const ended = performance.now();
const key = (r) => `${r.file}:${r.startLine} ${r.name}`;
writeFileSync(out, JSON.stringify({
  root, under, totals, modules: modules.size,
  seconds: { stories: (read - started) / 1000, guards: (ended - read) / 1000 }, rss: process.resourceUsage().maxRSS,
  misplaced: { notes: misplaced.notes, functions: [...misplaced.functions] },
  functions: rows.length, shell: rows.filter((r) => r.shell).length, listed: orders.A.length, listedShell: orders.A.filter((r) => r.shell).length,
  orders: Object.fromEntries(Object.entries(orders).map(([name, list]) => [name, list.map(key)])),
  rows: rows.sort(address),
}, null, 1));
console.log(JSON.stringify({ totals, seconds: { stories: (read - started) / 1000, guards: (ended - read) / 1000 }, functions: rows.length, shell: rows.filter((r) => r.shell).length, listed: orders.A.length, withFirst: orders.C.length, misplaced: [misplaced.notes, misplaced.functions.size] }));
