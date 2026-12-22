/// <depends path="../../../sense/src/test-selection/vitest.ts" />
/// <depends path="../../../sense/src/test-selection/jest.ts" />
/// <depends path="../bin.ts" />
/// <depends path="../../../sense/src/test-selection/suite-selection.ts" />
import { execFile } from 'node:child_process';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, delimiter, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { expect, onTestFinished } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import { runReviewShell, stepNamed } from '../../../../tools/variance-action-review-steps.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import { git } from './review-fixture.js';
import cases from './__fixtures__/review-action-selection.cases.json' with { type: 'json' };

// Test plan: tools/tla-test-plans/review-action-selection.json

const run = promisify(execFile);
const cli = join(repository, 'packages/cli/dist/bin.js');
const runners = {
  Vitest: {
    program: 'node_modules/vitest/vitest.mjs',
    args: 'run --maxWorkers 1 --reporter=json --outputFile',
    config: 'vitest.config.mts',
    wrapper: "import { withTestSelection } from '@variance-authority/sense/vitest';\nexport default withTestSelection({}, { suite: 'unit' });\n",
    extension: 'ts',
    source: (value: number) => `export function value() {\n  return ${value};\n}\n`,
    test: (name: string) => `import { expect, it } from 'vitest';\nimport { value } from '../src/${name}';\n`,
  },
  Jest: {
    program: 'node_modules/jest/bin/jest.js',
    args: '--runInBand --watchman=false --json --outputFile',
    config: 'jest.config.cjs',
    wrapper: "const { withTestSelection } = require('@variance-authority/sense/jest');\nmodule.exports = withTestSelection({ transform: {} }, { suite: 'unit' });\n",
    extension: 'js',
    source: (value: number) => `exports.value = function value() {\n  return ${value};\n};\n`,
    test: (name: string) => `const { value } = require('../src/${name}');\n`,
  },
};
const files = ['affected', 'other'] as const;

function outputOf(output: string, key: string): string {
  const prefix = key + '=';
  const lines = output.split('\n');
  const start = lines.findIndex((line) => line.startsWith(prefix) || line.startsWith(key + '<<'));
  if (start < 0) return '';
  // The cache path is a multiline value. Its first line gives the layer.
  return lines[start].startsWith(prefix) ? lines[start].slice(prefix.length) : lines[start + 1];
}

type Runner = (typeof runners)[keyof typeof runners];

function testProject(runner: Runner) {
  const sources = files.map((name) => [`src/${name}.${runner.extension}`, runner.source(1)]);
  const tests = files.map((name) => [`test/${name}.test.${runner.extension}`,
    runner.test(name) + `it('${name}', () => expect(value()).toBeGreaterThan(0));\n`]);
  return committedCheckout('variance-review-action-selection-', {
    '.gitignore': 'node_modules\n.fixture-cache\n',
    'package.json': '{"name":"review-action-fixture","private":true}\n',
    'variance.config.json': '{"suites":{"unit":{"kind":"unit","carry":"actions-cache"}}}\n',
    [runner.config]: runner.wrapper,
    ...Object.fromEntries([...sources, ...tests]),
  });
}

replays('Vitest selects for $event with $restored recording', cases, (question) => reviewed(runners.Vitest, question));
replays('Jest selects for $event with $restored recording', cases, (question) => reviewed(runners.Jest, question));

async function reviewed(runner: Runner, { event, restored }: (typeof cases)[number]['question']) {
  const root = await testProject(runner);
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const program = join(repository, runner.program);
  const scratch = join(root, '.fixture-cache');
  const cache = join(scratch, 'cache');
  const eventPath = join(scratch, 'event.json');
  await mkdir(scratch);
  await writeFile(eventPath, JSON.stringify({ repository: { default_branch: 'main' } }));
  const { VARIANCE_AUTHORITY_LOCAL: _local, VARIANCE_AUTHORITY_BUDGET: _budget, ...envNoSelectionOverrides } = process.env;
  const mainline = {
    ...envNoSelectionOverrides,
    CI: 'true',
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_EVENT_PATH: eventPath,
    GITHUB_REF: 'refs/heads/main',
    GITHUB_SHA: git(root, ['rev-parse', 'HEAD']),
    GITHUB_RUN_ID: '1',
    GITHUB_RUN_ATTEMPT: '1',
    VARIANCE_AUTHORITY_CACHE: cache,
  };

  const cachePlan = async (direction: 'save' | 'restore', env: NodeJS.ProcessEnv) =>
    (await run(process.execPath, [cli, 'carry', direction, '--format', 'github'], { cwd: root, env })).stdout;
  const pathKey = 'suite-unit-path';
  let savedPath = '';
  if (restored === 'mainline') {
    await run(process.execPath, [program, ...runner.args.split(' '), join(scratch, 'mainline.json')], { cwd: root, env: mainline });
    const layer = outputOf(await cachePlan('save', mainline), pathKey);
    expect(layer, 'mainline has a record to save').not.toBe('');
    savedPath = join(scratch, 'archive');
    await rename(layer, savedPath);
  }

  if (event === 'pull_request') git(root, ['checkout', '-qb', 'change']);
  await writeFile(join(root, `src/affected.${runner.extension}`), runner.source(2));
  git(root, ['commit', '-qam', 'change the affected source']);

  const host = {
    ...mainline, GITHUB_EVENT_NAME: event, GITHUB_RUN_ID: '2', GITHUB_SHA: git(root, ['rev-parse', 'HEAD']),
    ...(event === 'pull_request' ? { GITHUB_REF: 'refs/pull/1/merge', GITHUB_BASE_REF: 'main' } : {}),
  };
  const restore = await cachePlan('restore', host);
  if (savedPath !== '') {
    const destination = outputOf(restore, pathKey);
    expect(destination, 'carry restores the named suite').not.toBe('');
    await cp(savedPath, destination, { recursive: true, filter: (file) => basename(file) !== '.work' });
  }

  const reportFile = join(scratch, 'tests.json');
  const inputs: Readonly<Record<string, string>> = {
    'inputs.command': 'variance',
    'inputs.suite': 'unit',
    'inputs.test': `"$NODE" "$RUNNER_PROGRAM" ${runner.args} "$RUNNER_REPORT"`,
    'steps.carry.outputs.pushed-key': outputOf(restore, 'pushed-key'),
  };
  const env = {
    ...host, NODE: process.execPath, RUNNER_PROGRAM: program, RUNNER_REPORT: reportFile,
    PATH: join(repository, 'node_modules/.bin') + delimiter + process.env['PATH'],
  };
  const runStep = (name: string, output: string) => {
    const step = stepNamed(name);
    const filled = Object.entries(step.env ?? {}).map(([name, expression]) => {
      const key = expression.replace(/^\$\{\{ (.*?) \}\}$/u, '$1');
      if (inputs[key] === undefined) throw new Error(`No fixture value for ${expression}`);
      return [name, inputs[key]];
    });
    return runReviewShell(step.run, { ...env, ...Object.fromEntries(filled), GITHUB_OUTPUT: output }, root);
  };

  const takeOutput = join(root, '.fixture-cache', 'take');
  const take = runStep("set the mainline's record aside", takeOutput);
  expect(take.status, take.stderr).toBe(0);
  if (restored === 'mainline') {
    const aside = outputOf(await readFile(takeOutput, 'utf8'), 'against-unit');
    expect(aside, 'carry kept the mainline record for review').not.toBe('');
  }
  const testOutput = join(root, '.fixture-cache', 'test');
  const { status, stderr } = runStep('run the tests', testOutput);
  expect(status, stderr).toBe(0);
  expect(outputOf(await readFile(testOutput, 'utf8'), 'exit-code'), stderr).toBe('0');
  const report: { readonly testResults: readonly { readonly name: string }[] } = JSON.parse(await readFile(reportFile, 'utf8'));
  const ran = report.testResults.map(({ name }) => relative(join(root, 'test'), name));
  return {
    files: distinct(ran.map((file) => basename(file, `.test.${runner.extension}`))),
    outcome: stderr.includes('selected 1 of 2') ? 'selected' : 'full',
  };
}
