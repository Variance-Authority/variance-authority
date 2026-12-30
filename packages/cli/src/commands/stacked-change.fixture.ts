import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { vi } from 'vitest';
import { cloneOf, git } from './mainline-fixture.js';
import {
  SUITE, commit, firstCheckout, landTests, publishRecord, sourceOf, testOf, testing, type Entered, type Files,
} from './recorded-checkout.fixture.js';
import { DEV } from './select-tested.fixture.js';
import { selectSuite } from './select-command.js';

/** What each recorded test imports, and enters. */
export const RECORDED: Readonly<Record<string, readonly string[]>> = {
  mine: ['mine'], parent: ['parent'], grand: ['grand'], main: ['main'],
  both: ['mine', 'parent'], bridged: ['bridge'], later: ['later'], clear: ['clear'],
};

const enteredBy = (tests: readonly string[], extra: Entered = {}): Entered => Object.fromEntries(tests.map((name) =>
  [name, extra[name] ?? Object.fromEntries((RECORDED[name] ?? []).map((source) => [`src/${source}.ts`, [source]]))]));

/**
 * A clone at the pull request `mine`, on top of `parents` others, whose only
 * published record is the one `main` made before any of them, or none where
 * `recorded` is false. The environment is the pull request's, and its source
 * index is up to date. On a later `push` the first one's run has landed here.
 * Where one `died`, the test `main` opens a page of a server that is up, which
 * enters `mine` too: the first push renames the function it enters there, and its job
 * stops before that run lands.
 */
export async function stackedCheckout({ parents, main, base, push = 'first', recorded = true, died = false }: {
  readonly parents: number; readonly main: string; readonly base: string; readonly push?: string; readonly recorded?: boolean;
  readonly died?: boolean;
}): Promise<string> {
  const { home, origin, ci, first } = await firstCheckout({
    ...Object.fromEntries(['mine', 'parent', 'grand', 'main', 'bridge', 'later', 'clear'].map((name) => [`src/${name}.ts`, sourceOf(name, 0)])),
    ...Object.fromEntries(Object.entries(RECORDED).map(([name, imports]) => [testOf(name), testing(...(died && name === 'main' ? [] : imports))])),
  });
  if (recorded) await publishRecord(home, ci, first, enteredBy(Object.keys(RECORDED),
    died ? { main: { 'src/main.ts': ['main'], 'src/mine.ts': ['mine'] } } : {}), died ? ['main'] : []);
  if (main === 'moved') {
    await commit(ci, 'main moves on', { 'src/main.ts': sourceOf('main', 1) });
    await git(ci, 'push', '--quiet', 'origin', 'main');
  }

  const root = await cloneOf(home, origin);
  const open = async (branch: string, files: Files) => {
    await git(root, 'checkout', '--quiet', '-b', branch);
    await commit(root, branch, files);
    await git(root, 'push', '--quiet', 'origin', branch);
  };
  if (parents > 1) await open('grand', { 'src/grand.ts': sourceOf('grand', 1) });
  if (parents > 0) {
    await open('parent', {
      'src/parent.ts': sourceOf('parent', 1),
      'src/bridge.ts': "import { mine } from './mine';\nexport function bridge() {\n  return mine();\n}\n",
      [testOf('parent-new')]: "it('runs', () => {});\n",
    });
  }
  const own = died ? 'renamed' : 'mine';
  await open('mine', { 'src/mine.ts': sourceOf(own, 1) });
  const onto = parents === 0 ? 'main' : 'parent';
  const asked = async () => {
    // A checkout of the pull request's own ref alone has no branch of the base.
    if (base === 'not fetched') await git(root, 'update-ref', '-d', `refs/remotes/origin/${onto}`);
    await updateSourceIndex(root);
    return root;
  };
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  vi.stubEnv('GITHUB_BASE_REF', onto);
  vi.stubEnv('GITHUB_HEAD_REF', 'mine');
  await asked();
  if (push === 'first') return root;

  const { skip } = await selectSuite({ root, ...SUITE });
  const ran = [...Object.keys(RECORDED), ...(parents > 0 ? ['parent-new'] : [])].filter((name) => !skip.has(testOf(name)) && !(died && name === 'main'));
  await landTests(root, await git(root, 'rev-parse', 'HEAD'), enteredBy(ran, {
    mine: { 'src/mine.ts': [own] }, both: { 'src/mine.ts': [own], 'src/parent.ts': ['parent'] },
    ...(parents > 0 ? { bridged: { 'src/bridge.ts': ['bridge'], 'src/mine.ts': [own] } } : {}),
  }));
  if (push === 'after the parent moved') {
    await git(root, 'checkout', '--quiet', 'parent');
    await commit(root, 'the parent moves on', { 'src/parent.ts': sourceOf('parent', 2) });
    await git(root, 'push', '--quiet', 'origin', 'parent');
    await git(root, 'checkout', '--quiet', 'mine');
    await git(root, ...DEV, 'merge', '--quiet', '--no-edit', 'parent');
  }
  await commit(root, 'mine again', { 'src/later.ts': sourceOf('later', 1) });
  return asked();
}
