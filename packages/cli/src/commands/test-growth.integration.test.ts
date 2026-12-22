// compass: variance-authority.reach
/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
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

it.each(cases)('grows checks for an admission decision that the recorded case reached', async (exported) => {
  const plan = replaying(exported);
  const root = await committedCheckout('variance-test-growth-', {
    'package.json': '{"name":"admission","private":true,"type":"module"}\n',
    'vitest.config.ts': `import { withTestSelection } from '@variance-authority/sense/vitest';
export default withTestSelection({ test: { include: ['src/*.test.ts'] } });\n`,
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
  const record = (expected: Record<string, string>) => {
    rmSync(reportPath, { force: true });
    const run = spawnSync(process.execPath, [
      join(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile.json=${reportPath}`,
    ], { cwd: root, env, encoding: 'utf8' });
    if (run.error) throw run.error;
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] };
    const results = report.testResults.flatMap((file) => file.assertionResults);
    expect(Object.fromEntries(results.map(({ title, status }) => [title, status]))).toEqual(expected);
    expect(run.status, run.stderr).toBe(Object.values(expected).includes('failed') ? 1 : 0);
    return results;
  };
  const covering = (...where: string[]): Covering =>
    JSON.parse(variance('covering', '--file', source, ...where, '--format', 'json')) as Covering;
  const names = (answer: Covering) => answer.tests?.map(({ name }) => name).sort();

  const reached = () => {
    const answer = covering('--function', 'admit');
    expect(answer).toMatchObject({ file: source, target: { function: 'admit' } });
    expect(answer.grain).toBeUndefined();
    return names(answer);
  };

  try {
    record({ [existing]: plan.baseline.end });
    variance('index');
    expect(reached()).toEqual([...plan.baseline.reached].sort());
    expect(variance('grow', '--file', source, '--function', 'admit')).toContain(existing);

    await writeFile(join(root, source), wrong);
    const priorReach = covering('--function', 'admit');
    expect(priorReach).toMatchObject({ ran: { stands: [{ text: 'other', region: 'changed', other: [source] }] } });
    expect(names(priorReach)).toEqual([...plan.baseline.reached].sort());

    const beforeChangedRun = covering('--line', '2');
    expect(beforeChangedRun).toMatchObject({
      gap: { reason: 'stale', remedy: 'record' },
      written: [{ startLine: 2, endLine: 2 }],
      ran: { stands: [{ text: 'other', region: 'changed', other: [source] }] },
    });
    expect(names(beforeChangedRun)).toEqual(plan.beforeChangedRun);

    record({ [existing]: plan.beforeGrowth.end });
    const afterChangedRun = covering('--function', 'admit');
    expect(afterChangedRun).toMatchObject({ frame: 'recorded', ran: { stands: [{ text: 'held' }] } });
    expect(afterChangedRun.grain).toBeUndefined();
    expect(names(afterChangedRun)).toEqual(plan.beforeGrowth.reached);

    const added = plan.added.map(({ name, input, expected }) =>
      `it(${JSON.stringify(name)}, () => expect(admit(${input.cut}, ${input.cheap})).toBe(${expected}));`);
    await writeFile(join(root, test), initialTest + added.join('\n') + '\n');
    const changed = Object.fromEntries(plan.added.map(({ name, end }) => [name, end]));
    const challenged = record({ [existing]: plan.beforeGrowth.end, ...changed });
    for (const { name } of plan.added) {
      expect(challenged.find(({ title }) => title === name)?.failureMessages.join('\n')).toMatch(/expected true to be false/i);
    }

    await writeFile(join(root, source), original);
    const restored = Object.fromEntries(plan.restored.tests.map(({ name, end }) => [name, end]));
    record({ [existing]: plan.baseline.end, ...restored });
    expect(reached()).toEqual([...plan.restored.reached].sort());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);
