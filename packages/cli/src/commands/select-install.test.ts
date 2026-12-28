import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { whatLanded } from '@variance-authority/sense/record-upkeep';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { selectOutput } from './select-command.js';
import { indexOutput } from './index-command.js';
import { checkout, npmLock, snapshot } from './select-install-fixture.js';

/**
 * `variance select` over a diff that moved the install and no source line.
 *
 * A bumped package changes no line a test covered, so a journal read over the
 * diff alone reaches nobody and hands the runner every test it recorded as a
 * skip. The install is compared at the diff's base, and the moved names are
 * answered by the measured modules that import them; a lockfile that cannot be
 * compared skips nothing.
 */
describe('a diff that moved the install', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    // Every journal these cases write is addressed through this, so none of them
    // can read or overwrite the recording this repository keeps for itself.
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-install-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('runs the tests that entered a module importing the bumped package', async () => {
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0') });
    await writeTestCoverage(testCoverageFile(root), snapshot(head));

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    process.chdir(root);

    await indexOutput({ cwd: root });
    const said = await selectOutput({ cwd: root, format: 'plain' });

    // `beta` entered `src/pad.ts`, which imports `left-pad`; the other two never
    // did. The reason names the lockfile, the package it moved and the file that
    // imports it, and the lockfile is not also a path the journal could not read.
    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(
      'skipping 2 of 3 test files recorded whole: none covered a changed line or entered a file the install moved',
    );
    expect(said.err).toContain(
      `package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (left-pad), so 1 file ` +
        'importing it (src/pad.ts) was read as changed whole',
    );
    expect(said.err).not.toContain('records nothing about');
  });

  it('names the package a bump reached a file through', async () => {
    // `pad-core` moved and no file imports it: `src/pad.ts` loads it through
    // `left-pad`, and the reason says so rather than that a line was covered.
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0', '2.0.0') });
    await writeTestCoverage(testCoverageFile(root), snapshot(head));

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.3.0', '2.1.0'));
    process.chdir(root);

    await indexOutput({ cwd: root });
    const said = await selectOutput({ cwd: root, format: 'json' });

    expect(JSON.parse(said.out)).toMatchObject({
      skip: ['test/alpha.test.ts', 'test/gamma.test.ts'],
      because:
        'skipping 2 of 3 test files recorded whole: none covered a changed line or entered a file the install ' +
        'moved; a test file this record does not hold runs when it imports a changed file',
      notes: expect.arrayContaining([
        `package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (pad-core through left-pad), ` +
          'so 1 file importing it (src/pad.ts) was read as changed whole',
      ]),
      install: { lockfile: 'package-lock.json', packages: ['pad-core'], reached: 1 },
      unread: [],
    });
  });

  it('names the manifest whose move changed the files beside it', async () => {
    // No package resolved differently: `src/package.json` turned its files into
    // modules, so every file under it loads differently and is read whole.
    const manifest = (type: string) => JSON.stringify({ name: 'pad', type });
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0'), 'src/package.json': manifest('commonjs') });
    await writeTestCoverage(testCoverageFile(root), snapshot(head));

    writeFileSync(join(root, 'src/package.json'), manifest('module'));
    process.chdir(root);

    await indexOutput({ cwd: root });
    const said = await selectOutput({ cwd: root, format: 'json' });

    expect(JSON.parse(said.out)).toMatchObject({
      skip: ['test/alpha.test.ts', 'test/gamma.test.ts'],
      notes: expect.arrayContaining([
        'src/package.json moves what its importers load, so 1 file beside it (src/pad.ts) was read as changed whole',
      ]),
      install: { packages: [], moved: ['src/package.json'], reached: 1 },
    });
    expect(JSON.parse(said.out).install).not.toHaveProperty('lockfile');
  });

  it('compares a pnpm lockfile that opens on its environment document', async () => {
    // pnpm 11 and later write the package manager they pinned as a first YAML
    // document; the install is the second. TanStack Query's lockfile is this
    // shape, and a bump in it is answered like any other.
    const { root, head } = checkout({ 'pnpm-lock.yaml': pnpmLock('1.3.0') });
    await writeTestCoverage(testCoverageFile(root), snapshot(head));

    writeFileSync(join(root, 'pnpm-lock.yaml'), pnpmLock('1.4.0'));
    process.chdir(root);

    await indexOutput({ cwd: root });
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).not.toContain('skipping nothing');
  });

  it('selects no test for an install it cannot compare, and says why', async () => {
    // No lockfile at the base, one in the tree: any package in it may have
    // moved, and nothing here can say which, so it adds no test and takes none
    // away from the record.
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    process.chdir(root);

    await indexOutput({ cwd: root });
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain('so no test was selected for it');
    expect(said.err).not.toContain('so imports chose');
    expect(said.err).toContain(`package-lock.json is not in the tree at ${head.slice(0, 12)}, where this install is compared from`);
  });
});

/**
 * A suite is recorded by being run, and the tree is often dirty when it runs:
 * bump, `yarn test`, then commit. The tests ran on the install on disk, not
 * the one the commit holds, so that install is what a later change is
 * compared from.
 */
describe('the install a recording ran on', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-install-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  const head = (root: string): string => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();

  /** The suite run at `root` as it stands: begun after the last write, as a runner says when each file began. */
  async function ran(root: string): Promise<void> {
    const run = snapshot(head(root));
    const start = Date.now() + 1_000;
    await landRun(testCoverageFile(root), { ...run, tests: run.tests.map((test) => ({ ...test, start })) }, root);
  }

  /** Commit `left-pad` 1.3.0 and the tests, and land a run at that commit the way a runner's teardown does. */
  async function recorded(): Promise<{ root: string; head: string }> {
    const tests = Object.fromEntries(snapshot('').tests.map((test) => [test.file, "import '../src/pad';\n"]));
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0'), ...tests });
    await landRun(testCoverageFile(root), snapshot(head), root);
    process.chdir(root);
    await indexOutput({ cwd: root });
    return { root, head };
  }

  it('skips every test when the install is the one the run was recorded over, bump uncommitted', async () => {
    const { root } = await recorded();
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    await ran(root);

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');
  });

  it('runs the tests that entered a bumped package when the bump came after a clean recording', async () => {
    const { root, head } = await recorded();
    expect(whatLanded((await readCommitRuns(testCoverageFile(root)))!.landings)).toMatchObject({ installed: {} });

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(`package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (left-pad)`);
  });

  it('runs the tests that entered a package bumped again after they passed over a first bump', async () => {
    const { root } = await recorded();
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    await ran(root);
    expect((await selectOutput({ cwd: root, format: 'plain' })).out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.5.0'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(`package-lock.json resolves 1 package differently than at ${head(root).slice(0, 12)} (left-pad)`);
  });

  it('skips every test once a bump is undone, since each passed on the install of the commit', async () => {
    const { root } = await recorded();
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    await ran(root);

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.3.0'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');
  });

  it('skips every test once a manifest beside a source is undone, since each passed beside the one of the commit', async () => {
    const manifest = (type: string) => JSON.stringify({ name: 'pad', type });
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0'), 'src/package.json': manifest('commonjs') });
    await landRun(testCoverageFile(root), snapshot(head), root);
    process.chdir(root);
    await indexOutput({ cwd: root });

    writeFileSync(join(root, 'src/package.json'), manifest('module'));
    const edited = await selectOutput({ cwd: root, format: 'plain' });
    expect(edited.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(edited.err).toContain('src/package.json moves what its importers load');
    await ran(root);

    writeFileSync(join(root, 'src/package.json'), manifest('commonjs'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');
  });

  it('skips every test once the bump they passed over is committed', async () => {
    const { root } = await recorded();
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    await ran(root);
    execFileSync('git', ['commit', '--quiet', '-am', 'the bump the suite ran on'], { cwd: root });
    await indexOutput({ cwd: root });

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');
  });

  it('compares from the commit when some test read there is placed on an assumption', async () => {
    // The runs at this commit observed `alpha` alone over the bump; `beta` is
    // read from the commit because nothing says where it ran, so nothing says
    // on which install either.
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0') });
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    const at = new Date().toISOString();
    writeFileSync(commitRunsFile(testCoverageFile(root)), JSON.stringify({
      commit: head,
      first: at,
      latest: at,
      runs: 1,
      files: ['test/alpha.test.ts'],
      installed: { 'package-lock.json': digestString(npmLock('1.4.0')) },
    }));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(`package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (left-pad)`);
  });
});

/** Two documents: the pinned package manager, then the install. */
function pnpmLock(version: string): string {
  return [
    '---',
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '',
    '  .:',
    '    configDependencies: {}',
    '    packageManagerDependencies:',
    '      pnpm:',
    '        specifier: 12.4.2',
    '        version: 12.4.2',
    '',
    'packages:',
    '',
    '  pnpm@12.4.2:',
    '    resolution: {integrity: sha512-CK3GYTGAJ1x8ntraOdzwjJxhrU5==}',
    '',
    'snapshots:',
    '',
    '  pnpm@12.4.2: {}',
    '',
    '---',
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '',
    '  .:',
    '    dependencies:',
    '      left-pad:',
    '        specifier: ^1.0.0',
    `        version: ${version}`,
    '',
    'packages:',
    '',
    `  left-pad@${version}:`,
    `    resolution: {integrity: sha512-${version}==}`,
    '',
    'snapshots:',
    '',
    `  left-pad@${version}: {}`,
    '',
  ].join('\n');
}
