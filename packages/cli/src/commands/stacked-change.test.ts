import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SUITE, sourceOf, testOf } from './recorded-checkout.fixture.js';
import { selectOutput, selectSuite } from './select-command.js';
import { RECORDED, stackedCheckout } from './stacked-change.fixture.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('what `variance select` prints in a stacked pull request', () => {
  it('names the base branch the tests are left to, in the answer and in a leg of it', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'fetched' });

    const whole = await selectOutput({ cwd: root, ...SUITE });
    expect(whole.err).toMatch(/1 test file is left to the base branch `parent`, whose commits from/);
    expect(whole.err).toMatch(/a test file the base branch `parent` added from/);
    expect(whole.err).not.toContain('left to the mainline');

    const leg = await selectOutput({ cwd: root, ...SUITE, format: 'json', atDistance: { from: 0, to: 0 } });
    expect(JSON.parse(leg.out).because).toContain('1 left to the base branch `parent`');
  });

  it('runs a test again whose job stopped after an earlier push edited what it enters', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'fetched', push: 'again', died: true });

    const { skip } = await selectSuite({ root, ...SUITE });

    expect(Object.keys(RECORDED).filter((name) => !skip.has(testOf(name)))).toEqual(['main', 'later']);
  });

  it('names the branch to fetch where it cannot tell the pull request\'s change from its base\'s', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'not fetched' });

    const { err } = await selectOutput({ cwd: root, ...SUITE });

    expect(err).toContain('git finds no commit this checkout shares with origin/parent, the branch this pull request merges into');
    expect(err).toContain('`git fetch origin parent`');
  });

  it('runs only its own tests where no record can be read, whatever wider point it is given', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'fetched', recorded: false });

    const { skip, notes } = await selectSuite({ root, ...SUITE, since: 'origin/main' });

    const ran = ['mine', 'both', 'bridged', 'parent', 'parent-new', 'clear'].filter((name) => !skip.has(testOf(name)));
    expect(ran).toEqual(['mine', 'both', 'bridged']);
    expect(notes.join('\n')).toContain('left to the base branch `parent`');
    expect(notes.join('\n')).toContain('not since `origin/main`');
  });

  it('keeps a narrower point it is given where no record can be read', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'fetched', recorded: false });
    await writeFile(join(root, 'src/later.ts'), sourceOf('later', 1));

    const { skip } = await selectSuite({ root, ...SUITE, since: 'HEAD' });

    expect(['mine', 'both', 'later'].filter((name) => !skip.has(testOf(name)))).toEqual(['later']);
  });

  it('says nothing of a base branch it cannot find where the point it is given holds none of its commits', async () => {
    const root = await stackedCheckout({ parents: 1, main: 'as recorded', base: 'not fetched', recorded: false });
    await writeFile(join(root, 'src/later.ts'), sourceOf('later', 1));

    const since = async (point: string) => (await selectSuite({ root, ...SUITE, since: point })).notes.join('\n');

    expect(await since('HEAD')).not.toContain('git finds no commit this checkout shares');
    expect(await since('origin/main')).toContain('git finds no commit this checkout shares');
  });
});
