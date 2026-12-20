// compass: variance-authority.reach
/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import cases from './__fixtures__/test-growth.cases.json' with { type: 'json' };
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import type { Covering } from './covering.js';

/** @spec TLA+ ./__fixtures__/TestGrowth.tla */

const source = 'src/admit.ts';
const test = 'src/admit.test.ts';
const existing = 'admits zero and cheap';
const original = 'export function admit(cut: number, cheap: boolean) {\n  return cut === 0 && cheap;\n}\n';
const wrong = original.replace('&&', '||');
const initialTest = `import { expect, it } from 'vitest';
import { admit } from './admit.js';
it('${existing}', () => expect(admit(0, true)).toBe(true));
`;

it.each(cases)('grows checks for an admission decision that the recorded case reached', async (plan) => {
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
  const reached = () => {
    const answer = JSON.parse(variance('covering', '--file', source, '--function', 'admit', '--format', 'json')) as Covering;
    expect(answer).toMatchObject({ file: source, target: { function: 'admit' } });
    expect(answer.grain, JSON.stringify(answer)).toBeUndefined();
    return answer.tests?.map(({ name }) => name).sort();
  };

  try {
    record({ [existing]: plan.baseline.end });
    variance('index');
    expect(reached()).toEqual([...plan.baseline.reached].sort());
    expect(variance('grow', '--file', source, '--function', 'admit')).toContain(existing);

    await writeFile(join(root, source), wrong);
    record({ [existing]: plan.beforeGrowth });

    const added = plan.added.map(({ name, input, expected }) =>
      `it(${JSON.stringify(name)}, () => expect(admit(${input.cut}, ${input.cheap})).toBe(${expected}));`);
    await writeFile(join(root, test), initialTest + added.join('\n') + '\n');
    const changed = Object.fromEntries(plan.added.map(({ name, end }) => [name, end]));
    const challenged = record({ [existing]: plan.beforeGrowth, ...changed });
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
