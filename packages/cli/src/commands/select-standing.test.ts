import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { OperatorError } from '../exit.js';
import { selectOutput } from './select-command.js';
import { indexOutput } from './index-command.js';
import { checkout, NAMES, run, sources } from './select-standing.fixture.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * A run of what the skip list left stamps the journal at `HEAD`, while each
 * skipped test still stands on the text it last ran on. Read from the journal's
 * commit alone, it is skipped however much changed since. The runs recorded
 * beside the journal say where each test last ran; `landRun` lays both down.
 */
describe('a test that did not run at the journal commit', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-standing-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('runs where a file it entered changed after it last ran', async () => {
    const { root, P } = await partialRun();

    const said = await selectOutput({ cwd: root, format: 'plain' });

    // `near` ran at the journal's commit, after both edits; `far` last ran at P.
    // The landing at H re-cut `far`'s module over the edit, so `far` is no
    // longer recorded whole either; the runs record still says where it ran.
    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('skipping 1 of 1 test file recorded whole');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}, before the journal's commit`);
  });

  // The process stands in another checkout of the same history, clean: a
  // reading made there finds nothing changed and skips what `cwd` changed.
  it.each([
    ['a worktree', 'edited', ''],
    ['a worktree', 'clean', 'test/near.test.ts\n'],
    ['a clone', 'edited', ''],
    ['a clone', 'clean', 'test/near.test.ts\n'],
  ])('reads the checkout it was asked about, with the process in %s of it, when `cwd` is %s', async (other, tree, skipped) => {
    const { root } = await partialRun();
    // A side effect, so the edit is charged to the module's importers.
    if (tree === 'edited') writeFileSync(join(root, 'src/near.ts'), 'export const near = 2;\nglobalThis.touched = 1;\n');
    const elsewhere = join(mkdtempSync(join(tmpdir(), 'va-select-standing-other-')), 'other');
    if (other === 'a worktree') execFileSync('git', ['worktree', 'add', '--quiet', '--detach', elsewhere, 'HEAD'], { cwd: root });
    else execFileSync('git', ['clone', '--quiet', root, elsewhere]);
    process.chdir(elsewhere);

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe(skipped);
  });

  it('reads the change from the top of the checkout when `cwd` is a directory under it', async () => {
    const { root } = await partialRun();

    const said = await selectOutput({ cwd: join(root, 'test'), format: 'plain' });

    expect(said.out).toBe('test/near.test.ts\n');
  });

  it('reads the change from the top of the checkout when the process and `cwd` are both under it', async () => {
    const { root } = await partialRun();
    process.chdir(join(root, 'test'));

    const said = await selectOutput({ cwd: join(root, 'test'), format: 'plain' });

    expect(said.out).toBe('test/near.test.ts\n');
  });

  it('reads a test file a run at a newer commit ran only in part from where it last finished', async () => {
    // Everything runs at P; both modules change at H, where `near` runs whole
    // and `far` only in part, as under `-t`. The cases of `far` that run did
    // not execute last ran at P, so `far` still stands there, and the
    // selection reads it from P. It runs either way, as a file held in part does.
    const repo = checkout();
    const P = repo.commit(sources(1), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const H = repo.commit(sources(2), 'H');
    const atH = run(repo.root, H, NAMES);
    await landRun(repo.file, { ...atH, tests: atH.tests.map((test) => ({ ...test, complete: test.file !== 'test/far.test.ts' })) }, repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}, before the journal's commit`);
  });

  it('runs where the runs record does not say where it last ran, and says so', async () => {
    const { root, file } = await partialRun();
    // A record written without `standing`, as a worktree's first partial run
    // writes it: the record cannot say where `far` stood, so it is read from
    // where the runs at this commit started.
    const { standing: _, ...runs } = (await readCommitRuns(file))!;
    writeFileSync(commitRunsFile(file), `${JSON.stringify(runs, null, 2)}\n`);

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('the runs record beside the snapshot does not say where 1 test(s) last ran');
  });

  it('runs a test that ran on a bump the tree has undone, compared from where it ran', async () => {
    // P installs left-pad 1.3.0 and runs everything; C bumps it to 1.4.0 and
    // runs `near`, which imports it; the tree goes back to 1.3.0. `far` stands
    // at P, on the install the tree has again, and `near` ran on one it has not.
    const repo = checkout();
    const files = { ...sources(1, NAMES), 'src/near.ts': NEAR_PAD, 'package-lock.json': npmLock('1.3.0') };
    const P = repo.commit(files, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'package-lock.json'), npmLock('1.3.0'));

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}`);
  });

  it('holds no stand for a test that is no longer on disk, and names it', async () => {
    // `gone` runs at P and is deleted at H, where everything left runs. The
    // journal keeps its row and every run carries it in `standing`.
    const repo = checkout();
    const P = repo.commit(sources(1), 'P');
    await landRun(repo.file, run(repo.root, P, [...NAMES, 'gone']), repo.root);
    rmSync(join(repo.root, 'test/gone.test.ts'));
    const H = repo.commit(sources(2, NAMES), 'H');
    const [atP] = (await readCommitRuns(repo.file))!.landings;
    await landRun(repo.file, run(repo.root, H, NAMES), repo.root);
    expect((await readCommitRuns(repo.file))?.standing).toEqual([
      { commit: P, files: ['test/gone.test.ts'], installed: {}, texts: {}, first: atP!.first, latest: atP!.latest, runs: atP!.runs },
    ]);

    const said = await repo.select();

    expect(said.err).not.toContain('last ran at');
    expect(said.err).not.toContain(P.slice(0, 12));
    expect(said.err).toContain(`1 test file the runs record places before the journal's commit ${H.slice(0, 12)} is not on disk`);
    expect(said.err).toContain('test/gone.test.ts');
  });

  it('holds a stand for a test git does not list, because it is on disk', async () => {
    // `far` is ignored, as a generated test is: git lists nothing of it, and
    // it ran at P and entered `src/far.ts`, which changes at H.
    const repo = checkout();
    const P = repo.commit({ '.gitignore': 'test/far.test.ts\n', ...sources(1, NAMES) }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const H = repo.commit(sources(2, NAMES), 'H');
    await landRun(repo.file, run(repo.root, H, ['near']), repo.root);
    expect(repo.git('ls-files', 'test')).toBe('test/near.test.ts');

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}`);
  });

  it('holds a stand for a test nobody committed', async () => {
    const repo = checkout();
    const { 'test/far.test.ts': far, ...committed } = sources(1, NAMES);
    const P = repo.commit(committed, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const H = repo.commit({ 'src/far.ts': sources(2, NAMES)['src/far.ts']!, 'src/near.ts': sources(2, NAMES)['src/near.ts']! }, 'H');
    await landRun(repo.file, run(repo.root, H, ['near']), repo.root);
    writeFileSync(join(repo.root, 'test/far.test.ts'), far!);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
  });

  it('runs a test whose install moved since it ran, where the journal group moved nothing', async () => {
    // P installs left-pad 1.3.0 and runs everything; C installs 1.4.0 and runs
    // only `near`, which does not import it. The tree stays at 1.4.0, so the
    // bump is after `far` ran and before `near` did.
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'src/far.ts': FAR_PAD, 'package-lock.json': npmLock('1.3.0') }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}`);
  });

  it('selects no test for an install that cannot be compared since the test ran, and says why', async () => {
    // P holds no lockfile; C adds one and runs only `near`. The tree holds C's
    // lockfile, so the journal's install is unmoved, and `far`'s has nothing at P
    // to be compared against.
    const repo = checkout();
    const P = repo.commit(sources(1, NAMES), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    const at = P.slice(0, 12);
    expect(said.err).toContain(
      `1 test file last ran at ${at}, and package-lock.json is not in the tree at ${at}, where this install is compared from, so there is no install to compare it against and any package in it may have moved, so no test was selected for it.\n`,
    );
  });

  it('runs a test the record says ran code changed since, though its install cannot be compared', async () => {
    const repo = checkout();
    const P = repo.commit(sources(1, NAMES), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'src/far.ts': sources(2)['src/far.ts']!, 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('so no test was selected for it.\n');
  });

  it('runs a test that last ran before the suite\'s `before` moved, whatever its install says', async () => {
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'vitest.config.ts': 'export default { a: 1 };\n', 'variance.config.json': '{ "before": ["vitest.config.ts"] }\n' }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'vitest.config.ts': 'export default { a: 2 };\n', 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('moves it, so the test file that last ran there runs.\n');
  });

  it('runs only the test a moved `before` stands for, where the other ran after it and its install cannot be compared', async () => {
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'vitest.config.ts': 'export default { a: 1 };\n', 'variance.config.json': '{ "before": ["vitest.config.ts"] }\n' }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'vitest.config.ts': 'export default { a: 2 };\n' }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'D');

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('moves it, so the test file that last ran there runs.\n');
    expect(said.err).toContain(`package-lock.json is not in the tree at ${C.slice(0, 12)}`);
  });

  it('runs a test that last ran before a file the suite rests on moved, where the journal group moved nothing', async () => {
    // The repository rests on `vitest.config.ts`. `far` last ran at P, before
    // C moved it; the run at C ran `near` alone. The config moved for `far`,
    // from P, and not for `near`, from C.
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'vitest.config.ts': 'export default { a: 1 };\n', 'variance.config.json': '{ "before": ["vitest.config.ts"] }\n' }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'vitest.config.ts': 'export default { a: 2 };\n' }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(
      `every suite here rests on vitest.config.ts before any test imports it, through the \`before\` entry \`vitest.config.ts\`, and the diff from ${P.slice(0, 12)} moves it, so the test file that last ran there runs.\n`,
    );
  });

  it('runs a test that imports a file the install moved since it ran, at symbol, where the tree edits only a comment in it', async () => {
    // As above, in a suite that reads by export. `other` imports `far` and its
    // record enters only `src/other.ts`, so the import graph alone reaches it.
    // `src/far.ts` is the same at P and C, and the tree writes a comment in it:
    // the install charges it whole, so its importers are walked whole, not by
    // the exports the comment moved.
    const root = mkdtempSync(join(tmpdir(), 'va-select-standing-'));
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', precision: 'symbol' } } }));
    const repo = checkout(root);
    const names = [...NAMES, 'other'];
    const other = { 'test/other.test.ts': "import { far } from '../src/far.js';\nimport '../src/other.js';\n" };
    const P = repo.commit({ ...sources(1, names), ...other, 'src/far.ts': FAR_PAD, 'package-lock.json': npmLock('1.3.0') }, 'P');
    const file = testCoverageFile(root, { suite: 'unit' });
    await landRun(file, run(root, P, names), root);
    const C = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(file, run(root, C, ['near']), root);
    writeFileSync(join(root, 'src/far.ts'), `// a comment\n${FAR_PAD}`);

    const said = await repo.select();

    expect(said.err).toContain(`2 test files last ran at ${P.slice(0, 12)}`);
    expect(said.out).toBe('test/near.test.ts\n');
  });

  it.each([
    ['starts re-exporting a declared module', '', "export { paint } from './paint.js';\n"],
    ['stops re-exporting a declared module it deletes', "export { paint } from './paint.js';\n", ''],
    ['is declared itself and gains an export', '', 'export const more = 1;\n'],
  ])('runs a test that imports another name of a file that %s, at symbol', async (change, before, after) => {
    // `other` imports `far` and its record enters only `src/other.ts`, so the import graph alone reaches it.
    const root = mkdtempSync(join(tmpdir(), 'va-select-standing-'));
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', precision: 'symbol' } } }));
    const repo = checkout(root);
    const [names, far] = [[...NAMES, 'other'], sources(1, NAMES)['src/far.ts']!];
    const P = repo.commit({
      ...sources(1, names),
      'src/far.ts': far + before,
      'package.json': `{ "sideEffects": ["./src/${change.startsWith('is') ? 'far' : 'paint'}.ts"] }\n`,
      'src/paint.ts': 'export const paint = 1;\n',
      'test/other.test.ts': "import { far } from '../src/far.js';\nimport '../src/other.js';\n",
    }, 'P');
    await landRun(testCoverageFile(root, { suite: 'unit' }), run(root, P, names), root);
    writeFileSync(join(root, 'src/far.ts'), far + after);
    if (before !== '') rmSync(join(root, 'src/paint.ts'));

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('charges a package only to the group whose install it moved', async () => {
    // Both import left-pad. The bump from P to C is behind `far`, which ran at
    // P, and not behind `near`, which ran on it at C.
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'src/far.ts': FAR_PAD, 'src/near.ts': NEAR_PAD, 'package-lock.json': npmLock('1.3.0') }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
  });

  it('compares the install at the commit a test ran at, on another line of history', async () => {
    // `far` last ran at S, on a branch off P that installed left-pad 1.4.0.
    // HEAD is back on P's line at 1.3.0, as is the merge base with S, so only S
    // itself holds the install `far` ran on.
    const repo = checkout();
    const P = repo.commit({ ...sources(1, NAMES), 'src/far.ts': FAR_PAD, 'package-lock.json': npmLock('1.3.0') }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    repo.git('checkout', '--quiet', '-b', 'side');
    const S = repo.commit({ 'package-lock.json': npmLock('1.4.0') }, 'S');
    await landRun(repo.file, run(repo.root, S, ['far']), repo.root);
    repo.git('checkout', '--quiet', 'main');
    const H = repo.commit({ 'notes.txt': 'unrelated\n' }, 'H');
    const [atS] = (await readCommitRuns(repo.file))!.landings;
    await landRun(repo.file, run(repo.root, H, ['near']), repo.root);
    expect((await readCommitRuns(repo.file))?.standing).toEqual([
      { commit: S, files: ['test/far.test.ts'], installed: {}, texts: {}, first: atS!.first, latest: atS!.latest, runs: atS!.runs },
    ]);
    expect(repo.git('merge-base', S, H)).toBe(P);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${S.slice(0, 12)}`);
  });

  it('names the stand git cannot read, not the oldest one, and leaves the tests of that stand alone to the imports', async () => {
    const { root, file, P } = await partialRun();
    const gone = 'e'.repeat(40);
    const runs = (await readCommitRuns(file))!;
    const standing = [{ commit: P, files: ['test/far.test.ts'] }, { commit: gone, files: ['test/near.test.ts'] }];
    writeFileSync(commitRunsFile(file), `${JSON.stringify({ ...runs, landings: [], standing }, null, 2)}\n`);

    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).not.toContain('cannot read what changed since');
    expect(said.err).toContain(`where 1 test file last ran, to the tree, so imports chose whether it runs`);
    expect(said.err).toContain(`git could not diff ${gone.slice(0, 12)}, where 1 test(s) last ran, against`);
    expect(said.err).toContain(`commit ${gone.slice(0, 12)} is not in this checkout's object store. Fetch it with \`git fetch origin ${gone}\`, or check out every commit: \`fetch-depth: 0\` with \`filter: tree:0\` on \`actions/checkout\``);
  });

  it('refuses a runs record that is not JSON, by the file it read', async () => {
    const { root, file } = await partialRun();
    writeFileSync(commitRunsFile(file), '{');

    const refused = selectOutput({ cwd: root, format: 'plain' });

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toThrow(`the runs record at ${commitRunsFile(file)} is not JSON`);
    await expect(refused).rejects.toThrow(/tests that should run\.$/);
  });

  it('refuses a runs record that is there and cannot be read, rather than reading it as absent', async () => {
    const { root, file } = await partialRun();
    rmSync(commitRunsFile(file));
    mkdirSync(commitRunsFile(file));

    const refused = selectOutput({ cwd: root, format: 'plain' });

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toThrow(`the runs record at ${commitRunsFile(file)} could not be read`);
    await expect(refused).rejects.toThrow(/tests that should run\.$/);
  });

  it("runs, from a worktree that has not run, what the primary checkout's runs record says last ran before the journal's commit", async () => {
    // Spelled as git spells it, so the worktree finds the primary checkout's layer under the key it was written by.
    const { root, P } = await partialRun(realpathSync(mkdtempSync(join(tmpdir(), 'va-select-standing-'))));
    const worktree = join(mkdtempSync(join(tmpdir(), 'va-select-standing-worktree-')), 'worktree');
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', worktree, 'HEAD'], { cwd: root });
    process.chdir(worktree);
    await indexOutput({ cwd: worktree });

    const said = await selectOutput({ cwd: worktree, format: 'plain' });

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}, before the journal's commit`);
  });

  it("refuses the primary checkout's unreadable runs record from a worktree without telling it to delete that record", async () => {
    // Spelled as git spells it, so the worktree finds the primary checkout's layer under the key it was written by.
    const { root, file } = await partialRun(realpathSync(mkdtempSync(join(tmpdir(), 'va-select-standing-'))));
    writeFileSync(commitRunsFile(file), '{');
    const worktree = join(mkdtempSync(join(tmpdir(), 'va-select-standing-worktree-')), 'worktree');
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', worktree, 'HEAD'], { cwd: root });
    process.chdir(worktree);

    const refused = selectOutput({ cwd: worktree, format: 'plain' });

    await expect(refused).rejects.toThrow(`the runs record at ${commitRunsFile(file)} is not JSON`);
    await expect(refused).rejects.toThrow("tests that should run. It is another checkout's record, read here because this checkout holds none of its own.");
    await expect(refused).rejects.not.toThrow(/run the suite|delete it/i);
  });

  it('says a runs record that is not JSON went unread under `--diff`, and does not refuse', async () => {
    const { root, file } = await partialRun();
    writeFileSync(commitRunsFile(file), '{');
    const patch = join(mkdtempSync(join(tmpdir(), 'va-select-standing-patch-')), 'change.diff');
    writeFileSync(patch, '');

    const said = await selectOutput({ cwd: root, format: 'plain', diff: patch });

    expect(said.err).toContain(`the runs record at ${commitRunsFile(file)} is not JSON`);
    expect(said.err).toContain("so whether a test file last ran before the journal's commit is not said");
  });

  it('says a patch handed in is not read against where each test last ran', async () => {
    const { root, P } = await partialRun();
    const patch = join(mkdtempSync(join(tmpdir(), 'va-select-standing-patch-')), 'change.diff');
    writeFileSync(patch, '');

    const said = await selectOutput({ cwd: root, format: 'plain', diff: patch });

    expect(said.err).not.toContain(`last ran at ${P.slice(0, 12)}`);
    expect(said.err).toContain('1 test file last ran before the journal\'s commit');
    expect(said.err).toContain('a patch handed in with `--diff` is read as the whole change');
  });

  /** Every test runs at P; `far.ts` and `near.ts` change in H; only `near` runs at H. */
  async function partialRun(at?: string): Promise<{ root: string; file: string; P: string }> {
    const repo = checkout(at);
    const P = repo.commit(sources(1), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const H = repo.commit(sources(2), 'H');
    await landRun(repo.file, run(repo.root, H, ['near']), repo.root);
    expect(JSON.parse(readFileSync(commitRunsFile(repo.file), 'utf8'))).toMatchObject({
      commit: H,
      over: P,
      landings: [{ files: ['test/near.test.ts'] }],
      standing: [{ commit: P, files: ['test/far.test.ts'] }],
    });
    process.chdir(repo.root);
    await indexOutput({ cwd: repo.root });
    return { root: repo.root, file: repo.file, P };
  }
});

const NEAR_PAD = "import leftPad from 'left-pad';\n\nexport const near = leftPad('1', 2);\n";
const FAR_PAD = "import leftPad from 'left-pad';\n\nexport const far = leftPad('1', 2);\n";

function npmLock(version: string): string {
  return JSON.stringify(
    {
      name: 'fixture',
      lockfileVersion: 3,
      packages: {
        '': { name: 'fixture', dependencies: { 'left-pad': '^1.0.0' } },
        'node_modules/left-pad': {
          version,
          resolved: `https://registry.npmjs.org/left-pad/-/left-pad-${version}.tgz`,
          integrity: `sha512-${version}==`,
        },
      },
    },
    null,
    2,
  );
}
