import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_REVIEW } from '../exit.js';
import { culpritFixture } from './culprit.fixture.js';
import { failuresOf } from './culprit-runs.js';

const { history, ask, temporary } = culpritFixture();

const TOTAL = 'test/total.mjs';
const OTHER = 'test/other.mjs';
const FAILS = 'process.exit(1);\n';
const failed = { file: TOTAL, name: 'adds', ended: 'failed' };
const note = (n: number) => ({ [`notes/${n}.md`]: String(n) });
/** Fails on the run `nth` names, counted from 0 as files of a folder, and passes on the others. */
const failsOn = (dir: string, nth: number) =>
  `import { readdirSync, writeFileSync } from 'node:fs';\nconst run = readdirSync(${JSON.stringify(dir)}).length;\nwriteFileSync(${JSON.stringify(dir)} + '/' + run, '');\nif (run === ${nth}) process.exit(1);\n`;
const at = (commits: readonly string[], place: number) => commits[place]!.slice(0, 12);

describe('a failure `culprit` gives no verdict on', () => {
  it.each([['the merge the search named', 0, 1], ['the tree before it', 1, 1]])('wavers on %s', async (_, nth, place) => {
    const made = await history({ [TOTAL]: '' }, [{ [TOTAL]: failsOn(await temporary(), nth) }, { [TOTAL]: FAILS }]);
    const { code, out } = await ask(made, [failed]);

    expect(out).toContain(`undecided: ${TOTAL} fails every run at ${at(made.commits, 2)} and passed 1 of 2 runs at ${at(made.commits, place)}`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it.each([['the tree before the named merge', '1', 1], ['the tree of the named merge', '2', 2]])('has no setup a second time on %s', async (_, marked, place) => {
    const dir = await temporary();
    const setup = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';\nconst at = readFileSync('at', 'utf8');\nif (at === '${marked}' && existsSync(${JSON.stringify(dir)} + '/seen')) process.exit(1);\nif (at === '${marked}') writeFileSync(${JSON.stringify(dir)} + '/seen', '');\n`;
    const made = await history({ [TOTAL]: '', at: '0', 'setup.mjs': setup }, [{ at: '1' }, { at: '2', [TOTAL]: FAILS }, { at: '3' }, { at: '4' }]);
    const { code, out } = await ask(made, [failed], { setup: `"${process.execPath}" setup.mjs` });

    expect(out).toContain(`started failing with ${at(made.commits, 2)} change 2, and --setup failed at ${at(made.commits, place)} when it was tried again`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('ran beside more files than one command holds', async () => {
    // Linux takes six megabytes of arguments at the most, and macOS one.
    const beside = Array.from({ length: 8000 }, (_, n) => ({ file: `test/${'x'.repeat(900)}${n}.mjs`, name: 'stands', ended: 'passed' }));
    const { code, out } = await ask(await history({ [TOTAL]: '' }, [note(1)]), [failed, ...beside]);

    expect(out).toContain(`undecided: ${TOTAL} passes alone (3 of 3 runs), and the 8000 files it ran with are too many for one command`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('fails beside files that fail without it', async () => {
    const made = await history({ [TOTAL]: '', [OTHER]: FAILS }, [note(1)]);
    const { code, out } = await ask(made, [failed, { file: OTHER, name: 'stands', ended: 'passed' }]);

    expect(out).toContain('fails beside the 1 file it ran with (3 of 3 runs), which fails without it too');
    expect(code).toBe(EXIT_REVIEW);
  });
});

describe('a run `culprit` reads', () => {
  it('has one entry for a file that failed in two of its records', async () => {
    const made = await history({ [TOTAL]: '' }, [{ [TOTAL]: FAILS }]);
    const { code, out } = await ask(made, [failed], { shard: [{ ...failed, name: 'subtracts' }] });

    expect(out.match(/fails with it/gu)).toHaveLength(1);
    expect(out).toContain('    failed: adds\n    failed: subtracts\n');
    expect(code).toBe(EXIT_CLEAN);
  });

  it('is measured from the last green commit this clone holds', async () => {
    const made = await history({ [TOTAL]: '' }, [{ [TOTAL]: FAILS }]);
    const { out } = await ask(made, [failed], { greens: ['0'.repeat(40), made.commits[0]!] });

    expect(out).toContain(`commit: ${at(made.commits, 1)} change 1`);
  });

  it.each([
    ['did not fail', { facts: { conclusion: 'success' } }, 'run 9 did not fail: its conclusion is success'],
    ['tested a pull request', { facts: { event: 'pull_request' } }, 'run 9 tested a pull request merged with its base, and `culprit` reads the runs of a branch, such as a push to main: `gh run view 9 --log-failed` prints what failed'],
    ['tested a pull request of the repository its URL names', { id: 'https://github.com/acme/shop/actions/runs/9', facts: { event: 'pull_request' } }, '`gh run view 9 --log-failed --repo acme/shop` prints what failed'],
    ['failed on a commit this clone lacks', { facts: { head_sha: 'a'.repeat(40) } }, 'this clone does not hold aaaaaaaaaaaa'],
    ['has no green run this clone holds', { greens: ['0'.repeat(40)] }, 'no green run of the same workflow stands before run 9'],
    ['cannot be made ready', { setup: 'exit 1' }, '--setup failed on'],
    ['cannot be read from GitHub', { down: 'api' }, '`gh api actions/runs/9` failed: HTTP 502'],
    ['kept artifacts that hold no record', { unrecorded: true }, 'run 9 kept no record in its artifacts named variance-shard-*'],
    ['kept only records its commit declares no suite for', { unrecorded: true, undeclared: [failed] }, 'run 9 kept no record in its artifacts named variance-shard-*'],
    ['kept only the records of a restored cache', { unrecorded: true, leftover: [failed] }, 'run 9 failed, and no test failed in its records named `variance-shard-*` (passed over 1 made at another commit): give'],
    ["holds a shard's record it cannot read beside one that failed", { truncated: true }, 'variance-shard-unit-1/key/suites/unit/coverage.bin cannot be read: not a variance-authority test coverage artifact'],
    ['has artifacts that do not download', { down: 'run' }, 'run 9 kept no artifact named variance-shard-*: `gh run download 9` failed: HTTP 502'],
    ['names a command there is none of', { run: ['no-such-program-here', '{files}'] }, '`no-such-program-here` could not be started'],
  ])('is refused when it %s', async (_, over, why) => {
    await expect(ask(await history({ [TOTAL]: '' }, [{ [TOTAL]: FAILS }]), [failed], over)).rejects.toThrow(why);
  });

  it('is refused when its records name no file that failed', async () => {
    const made = await history({ [TOTAL]: '' }, [note(1)]);
    await expect(ask(made, [{ ...failed, ended: 'passed' }])).rejects.toThrow('run 9 failed, and no test failed in its records named `variance-shard-*`');
  });

  it('is refused when it still goes and no record it has names a file that failed', async () => {
    const made = await history({ [TOTAL]: '' }, [note(1)]);
    await expect(ask(made, [{ ...failed, ended: 'passed' }], { facts: { conclusion: null } })).rejects.toThrow('run 9 still goes, and no test failed in the records named `variance-shard-*` it has so far');
  });

  it('is refused when it still goes, nothing of it has failed and it was given no records', async () => {
    const made = await history({ [TOTAL]: '' }, [note(1)]);
    const jobs = [{ conclusion: 'success', steps: [{ conclusion: 'success' }] }, { conclusion: null }];
    await expect(ask(made, [], { records: undefined, run: [process.execPath, TOTAL], facts: { conclusion: null }, jobs })).rejects.toThrow('run 9 still goes, and no job of it has failed so far');
  });

  it('is refused when git cannot read the commit it failed on', async () => {
    const red = '0'.repeat(40);
    const run = { id: '9', red, green: red, greenRun: '3', merges: [] };
    await expect(failuresOf(await temporary(), run, 'variance-shard-*', async () => ({ stdout: '' }))).rejects.toThrow('git could not read 000000000000, the commit run 9 failed on');
  });

  it('is refused when its tree does not hold the file that failed', async () => {
    await expect(ask(await history({ 'a.txt': '' }, [note(1)]), [failed])).rejects.toThrow(`${TOTAL} failed in run 9, and the tree of`);
  });
});
