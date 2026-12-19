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
    const admitted = await selectSuite({ root, since, budget: 1, collected: discovered });
    expect(kept(admitted, discovered)).toEqual([added]);
    expect(admitted.notes[0]).toContain('ran 1 of 1 selected, 1.0 s of 1.0 s recorded');
    const deferred = await selectSuite({ root, since, budget: 0.5, collected: discovered });
    expect(kept(deferred, discovered)).toEqual([]);
    expect(deferred.left?.has(added)).toBe(true);
    const later = await selectSuite({ root, since, budget: 1, collected: discovered, atDistance: { from: 1, to: Number.MAX_SAFE_INTEGER } });
    expect(kept(later, discovered)).toEqual([]);

    const unpriced = await selectSuite({ root, since, budget: 0.5 });
    expect(kept(unpriced, discovered)).toEqual([added, 'test/discovered.test.ts']);
    expect(unpriced.notes[0]).toContain('the runner did not supply its collected files');
  });

  it('keeps an edited unrecorded test when the runner cannot supply collection', async () => {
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

    const unpriced = await selectSuite({ root, since, budget: 0.5 });
    expect(kept(unpriced, collected)).toEqual([edited]);
    expect(unpriced.notes[0]).toContain('the runner did not supply its collected files');
  });

  it('names the edited test among the readings', async () => {
    const dir = await editedUnder(true);
    const got = await selectOutput({ cwd: dir, format: 'plain' });
    expect(got.err).toContain('read test/total.test.ts: none');
    const json = JSON.parse((await selectOutput({ cwd: dir, format: 'json' })).out);
    expect(json.readings.map((reading: { file: string }) => reading.file)).toEqual(['test/total.test.ts']);
  });
});
