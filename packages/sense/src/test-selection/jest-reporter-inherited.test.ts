import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { CASE_DIRECTORY_VARIABLE, CONTINUATIONS_VARIABLE, RUN_DIRECTORY_VARIABLE, STORY_DIRECTORY_VARIABLE } from './jest.js';
import SelectionReporter from './jest-reporter.js';
import storyRuns from './story-run.cjs';

const VARIABLES = [CASE_DIRECTORY_VARIABLE, CONTINUATIONS_VARIABLE, STORY_DIRECTORY_VARIABLE];
// The reporter also publishes its own run to the workers it starts.
const before = { ...process.env };
const temporary: string[] = [];

afterEach(async () => {
  for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name];
  Object.assign(process.env, before);
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

it('hands its workers no case scope of a run it was started inside, under the loads recipe', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-inherited-'));
  temporary.push(root);
  await writeFile(resolve(root, 'package.json'), '{"name":"fixture","private":true}\n');
  // What an outer Jest run recording cases leaves in the environment of a Jest it starts.
  process.env[CASE_DIRECTORY_VARIABLE] = resolve(root, 'outer-cases');
  process.env[CONTINUATIONS_VARIABLE] = '1';
  process.env[STORY_DIRECTORY_VARIABLE] = resolve(root, 'outer-stories');

  const reporter = new SelectionReporter(undefined, {
    root,
    coverageFile: resolve(root, 'coverage.bin'),
    preconditions: [],
    mode: 'loads',
  });
  reporter.onRunStart({ numTotalTestSuites: 1 });

  expect(VARIABLES.map((name) => process.env[name])).toEqual([undefined, undefined, undefined]);
});


it('publishes the story directory and a cycle before Jest starts its workers', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-inherited-'));
  temporary.push(root);
  process.env['VARIANCE_AUTHORITY_STORY'] = '1';
  const reporter = new SelectionReporter(undefined, { root, coverageFile: resolve(root, 'coverage.bin'), preconditions: [] });

  reporter.onRunStart({ numTotalTestSuites: 1 });
  const runDirectory = process.env[RUN_DIRECTORY_VARIABLE];
  expect(process.env[STORY_DIRECTORY_VARIABLE]).toBe(resolve(root, 'coverage.stories'));
  expect(storyRuns.storyRunOf(runDirectory)).toEqual(expect.any(String));

  delete process.env[STORY_DIRECTORY_VARIABLE];
  await reporter.onRunComplete([], { testResults: [] });
  expect(storyRuns.storyRunOf(runDirectory)).toBeUndefined();
});
