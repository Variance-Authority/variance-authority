// compass: variance-authority.reach
/// <depends path="../../../sense/src/test-selection/vitest.ts" />
/// <depends path="../bin.ts" />
/// <depends path="../../../sense/src/test-selection/suite-selection.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/test-growth.cases.json' with { type: 'json' };
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import type { Covering } from './covering.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/TestGrowth.tla */

const source = 'src/admit.ts';
const test = 'src/admit.test.ts';
const existing = 'admits zero and cheap';
const original = 'export function admit(cut: number, cheap: boolean) {\n  return cut === 0 && cheap;\n}\n';
const wrong = original.replace('&&', '||');
const initialTest = `import { expect, it } from 'vitest';
import { admit } from './admit.js';
it('${existing}', () => expect(admit(0, true)).toBe(true));
`;

const grown = [
  { name: 'refuses zero cut without cheap', input: { cut: 0, cheap: false }, expected: false },
  { name: 'refuses cheap with a nonzero cut', input: { cut: 1, cheap: true }, expected: false },
];

replays('grows checks for an admission decision that the recorded case reached', cases, async () => {
  const root = await committedCheckout('variance-test-growth-', {
    'package.json': '{"name":"admission","private":true,"type":"module"}\n',
    'vitest.config.ts': `import { withTestSelection } from '@variance-authority/sense/vitest';\nexport default withTestSelection({ test: { include: ['src/*.test.ts'] } });\n`,
    [source]: original,
    [test]: initialTest,
  });
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VARIANCE_AUTHORITY_|VITEST)/u.test(key))),
    VARIANCE_AUTHORITY_CACHE: join(root, '.variance'),
    NO_COLOR: '1',
  };
  const variance = (...args: string[]) => execFileSync(process.execPath, [join(repository, 'packages/cli/dist/bin.js'), ...args], { cwd: root, env, encoding: 'utf8' });
  const reportPath = join(root, '.variance', 'run.json');
  const record = () => {
    rmSync(reportPath, { force: true });
    const run = spawnSync(process.execPath, [
      join(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile.json=${reportPath}`,
    ], { cwd: root, env, encoding: 'utf8' });
    if (run.error) throw run.error;
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] };
    const results = report.testResults.flatMap((file) => file.assertionResults);
    expect(run.status, run.stderr).toBe(results.some(({ status }) => status === 'failed') ? 1 : 0);
    const only = (name: string) => {
      const named = results.filter(({ title }) => title === name);
      expect(named, name).toHaveLength(1);
      return named[0]!;
    };
    return { count: results.length, end: (name: string) => only(name).status, failure: (name: string) => only(name).failureMessages.join('\n') };
  };
  const covering = (...where: string[]): Covering =>
    JSON.parse(variance('covering', '--file', source, ...where, '--format', 'json')) as Covering;
  const names = ({ tests }: Covering) => {
    if (tests === undefined) throw new Error('covering named no list of tests');
    return distinct(tests.map(({ name }) => name));
  };

  const reached = () => {
    const answer = covering('--function', 'admit');
    expect(answer).toMatchObject({ file: source, target: { function: 'admit' } });
    expect(answer.grain).toBeUndefined();
    return names(answer);
  };

  try {
    const first = record();
    expect(first.count).toBe(1);
    variance('index');
    const baseline = { end: first.end(existing), reached: reached() };
    expect(variance('grow', '--file', source, '--function', 'admit')).toContain(existing);

    await writeFile(join(root, source), wrong);
    const priorReach = covering('--function', 'admit');
    expect(priorReach).toMatchObject({ ran: { stands: [{ text: 'other', region: 'changed', other: [source] }] } });
    expect(names(priorReach)).toEqual(baseline.reached);

    const beforeChangedRun = covering('--line', '2');
    expect(beforeChangedRun).toMatchObject({
      gap: { reason: 'stale', remedy: 'record' },
      written: [{ startLine: 2, endLine: 2 }],
      ran: { stands: [{ text: 'other', region: 'changed', other: [source] }] },
    });

    const mutated = record();
    const afterChangedRun = covering('--function', 'admit');
    expect(afterChangedRun).toMatchObject({ frame: 'recorded', ran: { stands: [{ text: 'held' }] } });
    expect(afterChangedRun.grain).toBeUndefined();
    const beforeGrowth = { end: mutated.end(existing), reached: names(afterChangedRun) };

    const written = grown.map(({ name, input, expected }) =>
      `it(${JSON.stringify(name)}, () => expect(admit(${input.cut}, ${input.cheap})).toBe(${expected}));`);
    await writeFile(join(root, test), initialTest + written.join('\n') + '\n');
    const challenged = record();
    expect(challenged.count).toBe(3);
    expect(challenged.end(existing)).toBe(beforeGrowth.end);
    const added = distinct(grown.map((one) => ({ ...one, end: challenged.end(one.name) })));
    for (const { name } of grown) expect(challenged.failure(name)).toMatch(/expected true to be false/i);

    await writeFile(join(root, source), original);
    const restored = record();
    expect(restored.count).toBe(3);
    expect(restored.end(existing)).toBe(baseline.end);
    const tests = distinct(grown.map(({ name }) => ({ name, end: restored.end(name) })));
    return {
      added, baseline, beforeChangedRun: names(beforeChangedRun), beforeGrowth, restored: { reached: reached(), tests },
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);
