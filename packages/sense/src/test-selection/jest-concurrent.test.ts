import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { RUN_DIRECTORY_VARIABLE } from './jest.js';
import concurrentCases from './jest-concurrent.cjs';
import { pendingJourneyDirectory } from './jest-journey-artifact.js';
import SelectionReporter from './jest-reporter.js';

// The reporter publishes its own run to the workers it starts.
const before = { ...process.env };
const temporary: string[] = [];

afterEach(async () => {
  for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name];
  Object.assign(process.env, before);
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function scratch(): Promise<string> {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-concurrent-'));
  temporary.push(root);
  return root;
}

it('reads back the concurrent cases of each file, those of every project that ran it, and nothing of a file that declared none', async () => {
  const run = resolve(await scratch(), '.run');
  expect(concurrentCases.readConcurrent(run)).toEqual(new Map());

  concurrentCases.writeConcurrent(run, 'first', 'test/a.test.ts', new Set(['at once one']));
  concurrentCases.writeConcurrent(run, 'second', 'test/a.test.ts', new Set(['at once one', 'at once two']));
  concurrentCases.writeConcurrent(run, 'third', 'test/b.test.ts', new Set());

  expect(concurrentCases.readConcurrent(run)).toEqual(new Map([['test/a.test.ts', new Set(['at once one', 'at once two'])]]));
});

it('refuses a run whose concurrent cases it cannot list for a reason other than none being written', async () => {
  const run = resolve(await scratch(), '.run');
  await writeFile(concurrentCases.concurrentDirectory(run), '');

  expect(() => concurrentCases.readConcurrent(run)).toThrow(expect.objectContaining({ code: 'ENOTDIR' }));
});

it.each(['journeyFile', 'coverageFile'] as const)('leaves no concurrent cases behind a run that records a %s', async (record) => {
  const root = await scratch();
  await writeFile(resolve(root, 'package.json'), '{"name":"fixture","private":true}\n');
  const file = resolve(root, record === 'journeyFile' ? 'journeys.bin' : 'coverage.bin');
  const reporter = new SelectionReporter(undefined, record === 'journeyFile' ? { root, journeyFile: file } : { root, coverageFile: file, preconditions: [] });
  reporter.onRunStart({ numTotalTestSuites: 0 });
  const run = process.env[RUN_DIRECTORY_VARIABLE]!;
  concurrentCases.writeConcurrent(run, 'stamp', resolve(root, 'test/a.test.ts'), new Set(['at once one']));

  await reporter.onRunComplete(new Set(), { testResults: [] });

  expect(existsSync(concurrentCases.concurrentDirectory(run))).toBe(false);
  if (record === 'journeyFile') expect(existsSync(pendingJourneyDirectory(file))).toBe(true);
});
