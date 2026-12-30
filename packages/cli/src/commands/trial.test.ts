import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../parse.js';
import type { ParsedTrial } from '../trial-args.js';
import type { Gh } from './gh.js';
import { git } from './review-fixture.js';
import { ownRecord } from './suite-record.js';
import { runTrial } from './trial.js';

const DAY = 86_400_000;
const ago = (days: number): string => new Date(Date.now() - days * DAY).toISOString();
const row = (pull: number) => ({
  format: 1, version: '1.0.0', suite: 'unit', pull, at: ago(1),
  selection: { skip: [] }, ran: { 'a.test.ts': 1 }, failed: [],
});

async function project() {
  const cwd = await mkdtemp(join(tmpdir(), 'va-trial-'));
  git(cwd, ['init', '-q']);
  await writeFile(join(cwd, 'variance.config.json'), '{"suites":{"unit":{"kind":"unit"}}}\n');
  git(cwd, ['add', '-A']);
  git(cwd, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'first']);
  let printed = '';
  const trial = async (words: readonly string[], exec?: Gh, env: NodeJS.ProcessEnv = {}) => {
    await runTrial(parseArgs(['trial', ...words]) as ParsedTrial, { out: (text) => { printed += text; }, err: () => {} }, { cwd, env, ...(exec === undefined ? {} : { exec }) });
    return printed;
  };
  return { cwd, trial };
}

describe('variance trial', () => {
  it.each([
    [['trial'], 'needs select, keep or report'],
    [['trial', 'keep'], 'needs --row'],
    [['trial', 'keep', '--row', 'a', '--suite', 'unit'], 'takes no --suite'],
    [['trial', 'keep', '--row', 'a'], 'needs --exit-code'],
    [['trial', 'keep', '--row', 'a', '--exit-code', ''], 'needs --exit-code'],
    [['trial', 'select', '--row', 'a', '--exit-code', '0'], 'takes no --exit-code'],
    [['trial', 'report', '--exit-code', '0'], 'takes no --exit-code'],
    [['trial', 'report', '--since', '3 weeks ago'], 'takes days or weeks'],
    [['trial', 'report', 'row.json'], 'row.json'],
  ])('refuses %j', (words, why) => {
    expect(() => parseArgs(words)).toThrow(why);
  });

  it('says why a run whose tests left no record is not counted, and never that nothing failed', async () => {
    const { cwd, trial } = await project();
    await trial(['select', '--suite', 'unit', '--row', 'out/row.json']);
    expect(await trial(['keep', '--row', 'out/row.json', '--exit-code', '1'])).toContain('this run is not counted, because the tests left no record of this run');
    const kept = JSON.parse(await readFile(join(cwd, 'out/row.json'), 'utf8')) as Record<string, unknown>;
    expect(kept).not.toHaveProperty('failed');
    expect(kept).toHaveProperty('unread');
  });

  it.each([
    ['VARIANCE_AUTHORITY_GRAIN', 'case'],
    ['VARIANCE_AUTHORITY_AT_DISTANCE', '0-1'],
    ['VARIANCE_AUTHORITY_BUDGET', '15'],
  ])('refuses to count a run %s=%s would narrow further, and keeps no row', async (name, value) => {
    const { cwd, trial } = await project();
    await expect(trial(['select', '--suite', 'unit', '--row', 'row.json'], undefined, { [name]: value })).rejects.toThrow(`${name}=${value}`);
    await expect(readFile(join(cwd, 'row.json'))).rejects.toThrow('ENOENT');
  });

  it('keeps why a record nothing can read stopped the selection and the count', async () => {
    const { cwd, trial } = await project();
    const record = await ownRecord(cwd, 'unit');
    await mkdir(dirname(record), { recursive: true });
    await writeFile(record, 'not a record');
    await writeFile(commitRunsFile(record), 'not a list of runs');
    await trial(['select', '--suite', 'unit', '--row', 'row.json']);
    expect(JSON.parse(await readFile(join(cwd, 'row.json'), 'utf8'))).toMatchObject({ refused: expect.stringMatching(/./u) });
    await trial(['keep', '--row', 'row.json', '--exit-code', '1']);
    const kept = JSON.parse(await readFile(join(cwd, 'row.json'), 'utf8')) as Record<string, unknown>;
    expect(kept).toMatchObject({ unread: expect.stringContaining(commitRunsFile(record)) });
    expect(kept).not.toHaveProperty('failed');
  });

  it.each([
    ['{}', 'holds no row of a selection trial'],
    ['{"format":1', 'could not be read as a row of a selection trial'],
  ])('refuses a file that is no row: %s', async (text, why) => {
    const { cwd, trial } = await project();
    await writeFile(join(cwd, 'other.json'), text);
    await expect(trial(['keep', '--row', 'other.json', '--exit-code', '0'])).rejects.toThrow(why);
  });

  it('asks which suite to report on where no config names one', async () => {
    const { cwd, trial } = await project();
    await rm(join(cwd, 'variance.config.json'));
    await expect(trial(['report'])).rejects.toThrow('`trial report` needs --suite');
  });

  it('refuses to report when every downloaded row is unreadable, and says why the first was', async () => {
    const { trial } = await project();
    const exec: Gh = async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ artifacts: [{ expired: false, created_at: ago(1), workflow_run: { id: 1 } }] }) };
      const into = args[args.indexOf('--dir') + 1]!;
      await mkdir(into, { recursive: true });
      await writeFile(join(into, 'row.json'), '{}');
      return { stdout: '' };
    };
    await expect(trial(['report'], exec)).rejects.toThrow(/none of the 1 rows could be read\. The first: .*holds no row of a selection trial/u);
  });

  it('downloads the rows of the window, and says which expired or could not be read', async () => {
    const { trial } = await project();
    const listed = [
      { id: 1, expired: false, created_at: ago(1) }, { id: 2, expired: false, created_at: ago(2) },
      { id: 3, expired: true, created_at: ago(3) }, { id: 4, expired: false, created_at: ago(20) },
    ].map(({ id, ...one }) => ({ ...one, workflow_run: { id } }));
    const asked: string[] = [];
    const exec: Gh = async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ artifacts: listed }) };
      const run = args[2]!;
      asked.push(run);
      if (run === '2') throw new Error('gone');
      const into = args[args.indexOf('--dir') + 1]!;
      await mkdir(into, { recursive: true });
      await writeFile(join(into, 'row.json'), JSON.stringify(row(Number(run))));
      return { stdout: '' };
    };
    const report = await trial(['report'], exec);
    expect(asked).toEqual(['1', '2']);
    expect(report).toContain('1 pull request, 1 run');
    expect(report).toContain('1 more expired on GitHub');
    expect(report).toContain('1 more could not be read');
  });

  it('says what keeps a row when the window holds none', async () => {
    const { trial } = await project();
    await expect(trial(['report', '--since', '1w'], async () => ({ stdout: '{"artifacts":[]}' }))).rejects.toThrow('no run of the last 1w kept an artifact named variance-trial-unit');
  });
});
