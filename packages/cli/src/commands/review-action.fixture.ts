/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
/// <depends path="../../test/fixtures/recorded/jest.config.cjs" />
/// <depends path="../bin.ts" />
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { expect, onTestFinished } from 'vitest';
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import { git } from './review-fixture.js';

/** A project with two sources and two tests, and the review action's own steps run over it as GitHub runs them. */

const run = promisify(execFile);
const cli = join(repository, 'packages/cli/dist/bin.js');
export const runners = {
  Vitest: {
    program: 'node_modules/vitest/vitest.mjs',
    args: 'run --maxWorkers 1 --reporter=json --outputFile',
    config: 'vitest.config.mts',
    recorded: 'vitest.config.mjs',
    extension: 'ts',
    source: (value: number) => `export function value() {\n  return ${value};\n}\n`,
    test: (name: string) => `import { expect, it } from 'vitest';\nimport { value } from '../src/${name}';\n`,
    readText: `import { readFileSync } from 'node:fs';\n`,
  },
  Jest: {
    program: 'node_modules/jest/bin/jest.js',
    args: '--runInBand --watchman=false --json --outputFile',
    config: 'jest.config.cjs',
    recorded: 'jest.config.cjs',
    extension: 'js',
    source: (value: number) => `exports.value = function value() {\n  return ${value};\n};\n`,
    test: (name: string) => `const { value } = require('../src/${name}');\n`,
    readText: `const { readFileSync } = require('node:fs');\n`,
  },
};
const files = ['affected', 'other'] as const;
const pathKey = 'suite-unit-path';

export type Runner = (typeof runners)[keyof typeof runners];

/** The review action's steps by name, and the shell that runs one. The test hands them over, because they live in `tools/`. */
export interface ReviewSteps {
  readonly stepNamed: (name: string) => { readonly run?: string | undefined; readonly env?: Readonly<Record<string, string>> | undefined };
  readonly runReviewShell: (run: string, env: NodeJS.ProcessEnv, cwd?: string) => { readonly status: number; readonly printed: string; readonly stderr: string };
}

export function outputOf(output: string, key: string): string {
  const prefix = key + '=';
  const lines = output.split('\n');
  const start = lines.findIndex((line) => line.startsWith(prefix) || line.startsWith(key + '<<'));
  if (start < 0) return '';
  // The cache path is a multiline value. Its first line gives the layer.
  return lines[start]!.startsWith(prefix) ? lines[start]!.slice(prefix.length) : lines[start + 1]!;
}

/** The checkout, its mainline environment, and what runs in it. `extra` adds files to the first commit, or replaces them. */
export async function reviewProject({ stepNamed, runReviewShell }: ReviewSteps, runner: Runner, extra: Readonly<Record<string, string>> = {}) {
  const sources = files.map((name) => [`src/${name}.${runner.extension}`, runner.source(1)]);
  const tests = files.map((name) => [`test/${name}.test.${runner.extension}`,
    runner.test(name) + `it('${name}', () => expect(value()).toBeGreaterThan(0));\n`]);
  const root = await committedCheckout('variance-review-action-', {
    '.gitignore': 'node_modules\n.fixture-cache\n',
    'package.json': '{"name":"review-action-fixture","private":true}\n',
    'variance.config.json': '{"suites":{"unit":{"kind":"unit","carry":"actions-cache"}}}\n',
    [runner.config]: readFileSync(join(repository, 'packages/cli/test/fixtures/recorded', runner.recorded), 'utf8'),
    ...Object.fromEntries([...sources, ...tests]),
    ...extra,
  });
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const program = join(repository, runner.program);
  const scratch = join(root, '.fixture-cache');
  const cache = join(scratch, 'cache');
  const eventPath = join(scratch, 'event.json');
  await mkdir(scratch);
  await writeFile(eventPath, JSON.stringify({ repository: { default_branch: 'main' } }));
  const { VARIANCE_AUTHORITY_BUDGET: _budget, ...envNoSelectionOverrides } = process.env;
  const mainline: NodeJS.ProcessEnv = {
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

  return {
    root,
    scratch,
    cache,
    eventPath,
    mainline,

    /** Runs the whole suite on the mainline and moves its record to where the host would hold it. */
    async recordMainline(): Promise<string> {
      await run(process.execPath, [program, ...runner.args.split(' '), join(scratch, 'mainline.json')], { cwd: root, env: mainline });
      const layer = outputOf(await cachePlan('save', mainline), pathKey);
      expect(layer, 'mainline has a record to save').not.toBe('');
      const saved = join(scratch, 'archive');
      await rename(layer, saved);
      return saved;
    },

    /** What `carry restore` prints for `host`, once the record at `saved` stands where it says; '' restores none. */
    async restored(host: NodeJS.ProcessEnv, saved: string): Promise<string> {
      const restore = await cachePlan('restore', host);
      if (saved !== '') {
        const destination = outputOf(restore, pathKey);
        expect(destination, 'carry restores the named suite').not.toBe('');
        await cp(saved, destination, { recursive: true, filter: (file) => basename(file) !== '.work' });
      }
      return restore;
    },

    /** The action's step `name` as its shell runs it, with `given` for the expressions GitHub would fill in, and the outputs it wrote. */
    async step(name: string, host: NodeJS.ProcessEnv, given: Readonly<Record<string, string>>) {
      const inputs: Readonly<Record<string, string>> = {
        'inputs.command': 'variance',
        'inputs.suite': 'unit',
        'inputs.test': `"$NODE" "$RUNNER_PROGRAM" ${runner.args} "$RUNNER_REPORT"`,
        'inputs.selection': 'on',
        ...given,
      };
      const step = stepNamed(name);
      const filled = Object.entries(step.env ?? {}).map(([key, expression]) => {
        const value = inputs[expression.replace(/^\$\{\{ (.*?) \}\}$/u, '$1')];
        if (value === undefined) throw new Error(`No fixture value for ${expression}`);
        return [key, value];
      });
      const output = join(scratch, name.replaceAll(/\W/gu, '-'));
      await writeFile(output, '');
      const ended = runReviewShell(step.run, {
        ...host, NODE: process.execPath, RUNNER_PROGRAM: program, RUNNER_REPORT: join(scratch, 'tests.json'), RUNNER_TEMP: scratch,
        PATH: join(repository, 'node_modules/.bin') + delimiter + process.env['PATH'],
        ...Object.fromEntries(filled), GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(scratch, 'summary.md'),
      }, root);
      return { ...ended, output: await readFile(output, 'utf8') };
    },

    /** The test files the runner's own report says it ran, by the name of the source each tests. */
    async ran(): Promise<readonly string[]> {
      const report: { readonly testResults: readonly { readonly name: string }[] } = JSON.parse(await readFile(join(scratch, 'tests.json'), 'utf8'));
      return report.testResults.map(({ name }) => basename(name, `.test.${runner.extension}`));
    },
  };
}
