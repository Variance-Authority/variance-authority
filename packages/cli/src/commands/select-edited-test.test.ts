import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kept } from '@variance-authority/sense/test-selection';
import { indexOutput } from './index-command.js';
import { selectOutput, selectSuite } from './select-command.js';
import { git } from './mainline-fixture.js';
import { EDIT, recordedCheckout } from './select-edited-test.fixture.js';

/**
 * A test file the change edits is entered by definition: it runs at 0 hops,
 * whatever the record knows about it — seen whole or not, with its own
 * precondition declared or not, laid before checkouts kept a ledger or after.
 */

let home: string;
const cwd = process.cwd();

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-edited-test-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

async function editedUnder(complete: boolean, ranEdit = false): Promise<string> {
  const ci = await recordedCheckout(home, complete, { ranEdit });
  const test = join(ci.dir, 'test/total.test.ts');
  await writeFile(test, `${await readFile(test, 'utf8')}${EDIT}`);
  process.chdir(ci.dir);
  await indexOutput({ cwd: ci.dir });
  return ci.dir;
}

describe('`variance select` over a change that edits a test file', () => {
  it('runs an edited test a run over the edit left unseen whole at 0 hops, and leaves it for no later leg', async () => {
    const dir = await editedUnder(false, true);
    const got = await selectOutput({ cwd: dir, format: 'json', atDistance: { from: 0, to: 0 } });
    const json = JSON.parse(got.out);
    expect(json.skip).toEqual(['test/other.test.ts']);
    expect(json.left).toEqual([]);
    expect(json.unread).toEqual([]);
    expect(got.err).not.toContain('records nothing about');
    expect(got.err).not.toContain('the record was taken over this text');
    expect(json.distances).toEqual([
      { test: 'test/total.test.ts', hops: 0, bearing: 'precondition', from: 'test/total.test.ts', trail: ['test/total.test.ts'] },
    ]);
  });

  it('runs an edited test the record saw whole and holds no precondition for', async () => {
    const dir = await editedUnder(true);
    const got = await selectOutput({ cwd: dir, format: 'json' });
    const json = JSON.parse(got.out);
    expect(json.skip).toEqual(['test/other.test.ts']);
    expect(json.unread).toEqual([]);
    expect(got.err).not.toContain('records nothing about');
  });

  it.each([
    ['with cases', 'new-check.ts', "it('runs an added test', () => {});\n"],
    ['without cases', 'test/new-empty.test.ts', ''],
  ])('prices a newly added test %s in the first budgeted leg', async (_, added, contents) => {
    const { dir: root, first: since } = await recordedCheckout(home, true);
    await writeFile(join(root, added), contents);
    await git(root, 'add', added);
    await indexOutput({ cwd: root });

    const discovered = ['test/total.test.ts', 'test/other.test.ts', added, 'test/discovered.test.ts'];
    const reading = join(home, 'reading.json');
    const admitted = await selectSuite({ root, since, budget: 1, collected: discovered, hand: reading });
    expect(kept(admitted, discovered)).toEqual([added]);
    expect(admitted.notes[0]).toContain('ran 1 of 1 selected, 1.0 s of 1.0 s recorded');
    const deferred = await selectSuite({ root, since, budget: 0.5, collected: discovered });
    expect(kept(deferred, discovered)).toEqual([]);
    expect(deferred.left?.has(added)).toBe(true);
    const later = await selectSuite({ root, since, budget: 1, collected: discovered, atDistance: { from: 1, to: Number.MAX_SAFE_INTEGER } });
    expect(kept(later, discovered)).toEqual([]);

    const replay = await selectSuite({ root, reading, budget: 1, collected: discovered });
    expect(kept(replay, discovered)).toEqual([added]);
    expect(replay.only).toEqual(admitted.only);
  });

  it('prices an edited unrecorded test only when collection identifies it', async () => {
    const { dir: root, first: since } = await recordedCheckout(home, true, { holdsOther: false });
    const edited = 'test/other.test.ts';
    const test = join(root, edited);
    await writeFile(test, `${await readFile(test, 'utf8')}${EDIT}`);
    await indexOutput({ cwd: root });

    const collected = ['test/total.test.ts', edited];
    const ordinary = await selectSuite({ root, since });
    expect(kept(ordinary, collected)).toEqual([edited]);
    const priced = await selectSuite({ root, since, budget: 1, collected });
    expect(kept(priced, collected)).toEqual([edited]);
    expect(priced.notes[0]).toContain('ran 1 of 1 selected, 1.0 s of 1.0 s recorded');

    const known = await selectSuite({ root, since, budget: 1 });
    expect(kept(known, collected)).toEqual([]);
    expect(known.only).toEqual(new Set());
  });

  it('replays a local before edit without widening to unedited tests or narrowing a non-local run', async () => {
    const { dir: root, first: since } = await recordedCheckout(home, true);
    const config = join(root, 'variance.config.json');
    const settings = JSON.parse(await readFile(config, 'utf8'));
    settings.suites.unit.before = ['setup.ts'];
    await writeFile(config, JSON.stringify(settings));
    const added = 'test/new.test.ts';
    await writeFile(join(root, 'setup.ts'), EDIT);
    await writeFile(join(root, added), EDIT);
    await git(root, 'add', 'setup.ts', added);
    await indexOutput({ cwd: root });
    const collected = ['test/total.test.ts', 'test/other.test.ts', added];
    const reading = join(home, 'before.json');
    const request = { root, collected, budget: 1, local: true };
    const fresh = await selectSuite({ ...request, since, hand: reading });
    expect(fresh.reading.ground).toBe('before');
    expect(kept(fresh, collected)).toEqual([added]);
    expect(kept(await selectSuite({ ...request, reading }), collected)).toEqual([added]);
    expect(kept(await selectSuite({ ...request, reading, local: false }), collected)).toEqual(collected);
  });

  it('names the edited test among the readings', async () => {
    const dir = await editedUnder(true);
    const got = await selectOutput({ cwd: dir, format: 'plain' });
    expect(got.err).toContain('read test/total.test.ts: none');
    const json = JSON.parse((await selectOutput({ cwd: dir, format: 'json' })).out);
    expect(json.readings.map((reading: { file: string }) => reading.file)).toEqual(['test/total.test.ts']);
  });
});
