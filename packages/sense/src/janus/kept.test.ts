import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '../digest.js';
import { cacheRootFor } from '../test-selection/cache-layers.js';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { regionKey } from '../test-selection/region-key.js';
import { EXTREME } from './extreme-policy.js';
import { keepVerdicts, keptStrength, keptVerdicts, type KeptAsk } from './kept.js';
import type { RepeatedVerdict } from './repeated.js';
import { keptAnswer, learnable, reuseOf, type Kept } from './reuse.js';

/** A module whose top line one function reads, beside a function the test never enters. */
const SOURCE = 'const RATE = 2;\nexport function used(n) {\n  return n * RATE;\n}\nexport function idle() {\n  return 0;\n}\n';

const CHECK = "import { used } from '../src/m.mjs';\nused(1);\n";

let ask: KeptAsk;

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), 'va-kept-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-kept-cache-')));
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'src/m.mjs'), SOURCE);
  writeFileSync(join(root, 'test/m.check.mjs'), CHECK);
  ask = { root, file: 'test/m.check.mjs', command: ['node', 'test/m.check.mjs'], cwd: root, policy: EXTREME };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Keep one verdict of the test `t`, which ran under its own file and entered the module and `used`, as a record says, then edit the checkout and ask again for it. `walked` is false for a record of a loads run, which names the module by its texts alone; `digests` are the texts the record holds it by, the checkout's when not given. */
async function keptAfter(edit: (root: string) => void, { walked = true, digests }: { walked?: boolean; digests?: readonly string[] } = {}) {
  const cut = sourceCut(SOURCE, join(ask.root, 'src/m.mjs'), 'presence')!;
  // A run that loads the module enters its own region, which holds the lines outside every function.
  const entered = cut.rows.filter((row) => row.kind === 'module' || row.name === 'used');
  const regions = entered.map((row) => ({ key: regionKey(row), digest: row.digest! }));
  const reads = {
    preconditions: [{ name: 'test/m.check.mjs', digest: digestString(CHECK) }],
    modules: [{ module: 'src/m.mjs', digests: digests ?? [cut.sourceDigest], ...(walked ? { mode: 'presence' as const, regions } : {}) }],
  };
  await keepVerdicts(ask, { deadline: 1000, tests: new Map([['t', { reads, cases: 1 }]]), verdicts: [{ key: 'k', test: 't', verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } }] });
  edit(ask.root);
  return (await keptVerdicts(ask, ['t'])).verdict('k', 't');
}

describe('kept verdicts', () => {
  it('answer from what was written, through the file the next ask reads', async () => {
    expect(await keptAfter(() => {})).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
  });

  it('answer nothing to an ask whose policy gives a break another deadline, since a verdict judged under one allowance is not the other\'s', async () => {
    const kept = await keptAfter(() => {});
    const policy = { ...EXTREME, attempt: { ...EXTREME.attempt, floor: EXTREME.attempt.floor * 2 } };
    expect([kept, (await keptVerdicts({ ...ask, policy }, ['t'])).verdict('k', 't')]).toEqual([{ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } }, undefined]);
  });

  it('still answer once a region the test did not enter changed', async () => {
    expect(await keptAfter((root) => writeFileSync(join(root, 'src/m.mjs'), SOURCE.replace('return 0;', 'return 1;')))).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
  });

  it('answer nothing once a line outside every region changed, which runs as the module loads', async () => {
    expect(await keptAfter((root) => writeFileSync(join(root, 'src/m.mjs'), SOURCE.replace('RATE = 2', 'RATE = 3')))).toBeUndefined();
  });

  it('answer nothing once a region the test entered changed', async () => {
    expect(await keptAfter((root) => writeFileSync(join(root, 'src/m.mjs'), SOURCE.replace('n * RATE', 'n + RATE')))).toBeUndefined();
  });

  it('answer nothing once the test file changed', async () => {
    expect(await keptAfter((root) => writeFileSync(join(root, 'test/m.check.mjs'), 'used(2);\n'))).toBeUndefined();
  });

  it('answer nothing once a module the test read is gone', async () => {
    expect(await keptAfter((root) => rmSync(join(root, 'src/m.mjs')))).toBeUndefined();
  });

  it('of a run that walked no regions, answer nothing once any line of a module it loaded changed', async () => {
    expect(await keptAfter(() => {}, { walked: false })).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
    expect(await keptAfter((root) => writeFileSync(join(root, 'src/m.mjs'), SOURCE.replace('return 0;', 'return 1;')), { walked: false })).toBeUndefined();
  });

  it('of a module the record holds by two texts, answer by the regions the test read, and by nothing when the run walked none', async () => {
    const twice = [sourceCut(SOURCE, join(ask.root, 'src/m.mjs'), 'presence')!.sourceDigest, digestString('an earlier text')];
    expect(await keptAfter(() => {}, { digests: twice })).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
    expect(await keptAfter(() => {}, { walked: false, digests: twice })).toBeUndefined();
  });

  it('answer nothing once a later ask learnt no reads for the test', async () => {
    expect(await keptAfter(() => {})).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
    await keepVerdicts(ask, { deadline: 1000, tests: new Map([['t', { reads: undefined, cases: 1 }]]), verdicts: [] });
    expect((await keptVerdicts(ask, ['t'])).verdict('k', 't')).toBeUndefined();
  });

  it.each([
    [2, 'a failure under a whole region\'s break could read proven'],
    [3, 'an attempt after one stopped in an awaited assertion could read not judged'],
    [4, 'a test its runner failed after its body ended could read survived'],
    [5, 'a test that crashed before any check could read proven'],
    [6, 'a test could read survived where another of its name failed'],
    [7, 'a Jest run said no error\'s name, so no test could read proven there'],
    [11, 'a canary held back while the file loaded could be kept silent over a test that reached its function only there'],
    [12, 'a test served the text of a run beside it could read noticed or survived'],
  ])('answer nothing from a file kept at version %i, while %s', async (version) => {
    expect(await keptAfter(() => {})).toEqual({ verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } });
    const held = join(cacheRootFor(ask.root), 'proves');
    const [name] = readdirSync(held);
    writeFileSync(join(held, name!), JSON.stringify({ ...JSON.parse(readFileSync(join(held, name!), 'utf8')), version }));
    expect((await keptVerdicts(ask, ['t'])).verdict('k', 't')).toBeUndefined();
  });

  it('say the runner has no seam once an ask found it without one, and no longer once a later ask did not', async () => {
    await keepVerdicts(ask, { deadline: 1000, seamless: true, tests: new Map(), verdicts: [] });
    expect((await keptVerdicts(ask, ['t'])).seamless).toBe(true);
    await keepVerdicts(ask, { deadline: 1000, tests: new Map(), verdicts: [] });
    expect((await keptVerdicts(ask, ['t'])).seamless).toBeUndefined();
  });

  it('say the ask ran one run at a time once an ask did, its runs at once colliding, and no longer once a later ask ran wide', async () => {
    await keepVerdicts(ask, { deadline: 1000, alone: true, tests: new Map(), verdicts: [] });
    expect((await keptVerdicts(ask, ['t'])).alone).toBe(true);
    await keepVerdicts(ask, { deadline: 1000, tests: new Map(), verdicts: [] });
    expect((await keptVerdicts(ask, ['t'])).alone).toBeUndefined();
  });
});

describe('what kept verdicts leave an ask to run', () => {
  /** Tests `a`, judged with a verdict on break `x` alone, and `b`, left out of every verdict, both still reading what they read. */
  const kept = (deadline: number | undefined, holding: Kept['holding']): Kept =>
    ({ ...(deadline === undefined ? {} : { deadline }), holding, verdict: (key, test) => (key === 'x' && test === 'a' ? { verdict: 'noticed' } : undefined) });
  const both = new Map([['a', { cases: 2 }], ['b', { left: 'it stops', cases: 1 }]]);
  const breaks = [{ key: 'x', tests: ['a', 'b'] }, { key: 'y', tests: ['a'] }];

  it('is the break no verdict answers, with the unbroken run kept, while every test still reads what it read', () => {
    expect(reuseOf(kept(40, both), ['a', 'b'], breaks)).toEqual({
      unbroken: { deadline: 40, left: [undefined, 'it stops'], cases: new Map([['a', 2], ['b', 1]]), learnt: new Map() },
      needed: [new Set(), new Set(['a'])],
      run: [1],
      fromKept: [0],
    });
  });

  it('is the unbroken runs again and the tests left out before, once a test reads otherwise, or every test was left out, or nothing was kept', () => {
    const fresh = { needed: [new Set(['b']), new Set(['a'])], run: [0, 1], fromKept: [] };
    expect(reuseOf(kept(40, new Map([['a', { cases: 1 }]])), ['a', 'b'], breaks)).toEqual(fresh);
    expect(reuseOf(kept(40, new Map([['a', { left: 'it stops', cases: 1 }], ['b', { left: 'it stops', cases: 1 }]])), ['a', 'b'], breaks).unbroken).toBeUndefined();
    expect(reuseOf(kept(undefined, both), ['a', 'b'], breaks)).toEqual(fresh);
  });

  it('runs again a break whose kept verdict is unjudged, as an older release kept it, and answers nothing from it', () => {
    const store: Kept = { deadline: 40, holding: new Map([['a', { cases: 1 }]]), verdict: () => ({ verdict: 'unjudged' }) };
    expect([reuseOf(store, ['a'], [{ key: 'x', tests: ['a'] }]).run, keptAnswer(store, 'x', ['a'], new Set(), new Set(['a']))[0]]).toEqual([[0], new Map()]);
  });

  it('answers a break from its kept verdicts only for a judged test no run of this ask has to', () => {
    const store: Kept = { holding: new Map(), verdict: (_, test) => (test === 'c' ? undefined : { verdict: 'noticed', ...(test === 'b' ? { stop: { at: 'test/m.check.mjs:2' } } : {}) }) };
    expect(keptAnswer(store, 'x', ['a', 'b', 'c', 'd'], new Set(['a']), new Set(['a', 'b', 'c']))).toEqual([new Map([['b', 'noticed']]), new Map([['b', { at: 'test/m.check.mjs:2' }]])]);
  });

  it('keeps of what a run of a break said the verdicts of the tests it ran for, save hung and unjudged, which no run judged and the next ask runs again', () => {
    const verdicts = new Map<string, RepeatedVerdict>([['a', 'noticed'], ['b', 'hung'], ['c', 'survived'], ['d', 'unjudged']]);
    expect(learnable('x', new Set(['a', 'b', 'd']), verdicts, new Map([['a', { at: 'test/m.check.mjs:2' }]]))).toEqual([{ key: 'x', test: 'a', verdict: 'noticed', stop: { at: 'test/m.check.mjs:2' } }]);
  });
});

describe('kept strength', () => {
  /** Keep verdicts of `t` on two breaks of `used` and one of `idle`, by the key `protectionOf` keeps a break by: its file and its region's key first. */
  async function kept(source = SOURCE): Promise<string> {
    writeFileSync(join(ask.root, 'src/m.mjs'), source);
    const cut = sourceCut(source, join(ask.root, 'src/m.mjs'), 'presence')!;
    const regions = cut.rows.filter((row) => row.kind === 'module' || row.name === 'used').map((row) => ({ key: regionKey(row), digest: row.digest! }));
    const reads = { preconditions: [{ name: 'test/m.check.mjs', digest: digestString(CHECK) }], modules: [{ module: 'src/m.mjs', digests: [cut.sourceDigest], mode: 'presence' as const, regions }] };
    const used = regionKey({ kind: 'function', name: 'used', path: 'entry', source: true });
    const idle = regionKey({ kind: 'function', name: 'idle', path: 'entry', source: true });
    // The region's own digest and the digest of its whole text, as `protectionOf` keys a break.
    const key = (region: string, operator: string) => {
      const row = cut.rows.find((one) => one.source && regionKey(one) === region)!;
      const block = cut.blocks.find((one) => one.ordinal === row.ordinal)!;
      return JSON.stringify(['src/m.mjs', region, row.digest, digestString(source.slice(block.start, block.end)), operator]);
    };
    await keepVerdicts(ask, {
      deadline: 1000,
      tests: new Map([['t', { reads, cases: 1 }]]),
      verdicts: [
        { key: key(used, 'empty'), test: 't', verdict: 'noticed' },
        { key: key(used, 'return'), test: 't', verdict: 'survived' },
        { key: key(idle, 'empty'), test: 't', verdict: 'notReached' },
      ],
    });
    return used;
  }

  it('counts the breaks of each region a held verdict judged, and those every test let through, by file', async () => {
    const used = await kept();
    expect(await keptStrength(ask.root)).toEqual(new Map([['src/m.mjs', new Map([[used, { breaks: 2, survived: 1 }]])]]));
  });

  it('ignores verdicts kept before logical switches preserved direct eval scope', async () => {
    await kept();
    const directory = join(cacheRootFor(ask.root), 'proves');
    const path = join(directory, readdirSync(directory).find((file) => file.endsWith('.json'))!);
    const store = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    writeFileSync(path, JSON.stringify({ ...store, version: 9 }));

    expect(await keptStrength(ask.root)).toEqual(new Map());
  });

  it('counts nothing once a region the judged test entered changed', async () => {
    await kept();
    writeFileSync(join(ask.root, 'src/m.mjs'), SOURCE.replace('n * RATE', 'n + RATE'));
    expect(await keptStrength(ask.root)).toEqual(new Map());
  });

  it('offers no layered evidence when the broken module has been removed', async () => {
    await kept();
    rmSync(join(ask.root, 'src/m.mjs'));
    const seen: unknown[] = [];
    expect(await keptStrength(ask.root, (one) => seen.push(one))).toEqual(new Map());
    expect(seen).toEqual([]);
  });

  it('only reports verdicts tied to the reads that produced them', async () => {
    const used = await kept();
    const directory = join(cacheRootFor(ask.root), 'proves');
    const path = join(directory, readdirSync(directory).find((file) => file.endsWith('.json'))!);
    const store = JSON.parse(readFileSync(path, 'utf8')) as {
      tests: Record<string, { readonly of: string }>;
      verdicts: Record<string, Record<string, { readonly of: string; readonly verdict: string }>>;
    };
    const [noticing] = Object.values(store.verdicts);
    Object.assign(noticing!, {
      removed: { ...noticing!.t },
      t: { ...noticing!.t, of: 'a different read' },
    });
    writeFileSync(path, JSON.stringify(store));
    const [noticingKey] = Object.keys(store.verdicts);
    expect((await keptVerdicts(ask, ['t'])).verdict(noticingKey!, 't')).toBeUndefined();
    const seen: string[] = [];
    expect(await keptStrength(ask.root, ({ operator }) => seen.push(operator))).toEqual(new Map([['src/m.mjs', new Map([[used, { breaks: 1, survived: 1 }]])]]));
    expect(seen).toEqual(['return', 'empty']);
  });

  it('counts nothing of a region whose whole text changed in a function inside it the judged test did not enter', async () => {
    const nested = 'export function used(n) {\n  const inner = () => {\n    return 1;\n  };\n  return n * 2;\n}\nexport function idle() {\n  return 0;\n}\n';
    const used = await kept(nested);
    expect(await keptStrength(ask.root)).toEqual(new Map([['src/m.mjs', new Map([[used, { breaks: 2, survived: 1 }]])]]));
    writeFileSync(join(ask.root, 'src/m.mjs'), nested.replace('return 1;', 'return 3;'));
    expect(await keptStrength(ask.root)).toEqual(new Map());
  });
});
