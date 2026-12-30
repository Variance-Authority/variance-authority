import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../parse.js';
import type { ParsedTrial } from '../trial-args.js';
import type { Gh } from './gh.js';
import { git } from './review-fixture.js';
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
    [['trial'], 'needs run or report'],
    [['trial', 'keep'], 'not `keep`'],
    [['trial', 'run'], 'needs a command to run, after `--`'],
    [['trial', 'run', '--since', '4w', '--', 'npx', 'jest'], 'takes no --since'],
    [['trial', 'report', '--since', '3 weeks ago'], 'takes days or weeks'],
    [['trial', 'report', 'row.json'], 'row.json'],
  ])('refuses %j', (words, why) => {
    expect(() => parseArgs(words)).toThrow(why);
  });

  it('asks which suite to report on where no config names one', async () => {
    const { cwd, trial } = await project();
    await rm(join(cwd, 'variance.config.json'));
    await expect(trial(['report'])).rejects.toThrow('`trial report` needs --suite');
  });

  it.each([
    ['holds another shape', '{}', /holds no row of a selection trial/u],
    ['is not JSON', 'not a row', /could not be read as a row of a selection trial/u],
    ['is not there', undefined, /ENOENT/u],
  ])('refuses to report when the one downloaded row %s, and says why', async (_what, text, why) => {
    const { trial } = await project();
    const exec: Gh = async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ artifacts: [{ expired: false, created_at: ago(1), workflow_run: { id: 1 } }] }) };
      const into = args[args.indexOf('--dir') + 1]!;
      if (text === undefined) return { stdout: '' };
      await mkdir(into, { recursive: true });
      await writeFile(join(into, 'row.json'), text);
      return { stdout: '' };
    };
    const refusal = trial(['report'], exec);
    await expect(refusal).rejects.toThrow('none of the 1 rows could be read. The first: ');
    await expect(refusal).rejects.toThrow(why);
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
    await expect(trial(['report', '--since', '1w'], async () => ({ stdout: '{"artifacts":[]}' }))).rejects.toThrow(/no run of the last 1w kept an artifact named variance-trial-unit\. .*`test` input starts with `variance trial run`/u);
  });
});
