import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestInfo } from '@playwright/test';
import type { Suite } from '@playwright/test/reporter';
import { closeStage, openStage, startedByPath } from '@variance-authority/sense/journal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { varianceCompletedFixtures } from './completed.js';
import { createExecutionRecorder } from './execution.js';
import { asSeen } from './execution.fixture.js';
import { attemptedFiles } from './playwright-answers.js';
import { withTestSelection } from './with-test-selection.js';

// The worker's half and the reporter's, called in one process, where the record
// can see them. `started.chromium.test.ts` runs both over real Playwright.
vi.mock('./preconditions.js', async (original) => ({
  ...(await original<typeof import('./preconditions.js')>()),
  enterDescribes: async () => 1,
}));

let root: string;
let stage: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-playwright-started-')));
  stage = join(root, '.run');
  vi.stubEnv('PW_TEST_SOURCE_TRANSFORM', undefined);
  vi.stubEnv('PW_TEST_SOURCE_TRANSFORM_SCOPE', undefined);
  vi.stubEnv('VARIANCE_AUTHORITY_EXECUTION_STAGE', undefined);
  openStage(stage);
});
afterEach(async () => {
  await closeStage(stage);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** One attempt, through the fixture every spec gets: it starts `program`, and is of a test `declared` in one file and run by `loaded`. */
async function attempted(program: string, declared: string, loaded = declared): Promise<void> {
  const [fixture] = varianceCompletedFixtures.varianceCompleted as unknown as readonly [
    (args: object, use: () => Promise<void>, testInfo: TestInfo) => Promise<void>,
  ];
  const recorder = createExecutionRecorder({ root, cacheRoot: join(root, 'cache'), coverageFile: join(root, 'coverage.bin') }, asSeen);
  await fixture({ varianceRecorder: recorder }, async () => void spawnSync(process.execPath, [join(root, program)]), {
    project: { name: 'chromium' }, config: { projects: [] }, titlePath: ['a.spec.ts', 'pays'], testId: 'pays', retry: 0,
    status: 'passed', expectedStatus: 'passed', duration: 1, file: join(root, declared), _requireFile: join(root, loaded),
  } as unknown as TestInfo);
}

const held = async (ran: readonly string[] = []) => Object.fromEntries(
  [...await startedByPath(stage, root, ran)].map(([file, seen]) => [file, seen.map(({ program }) => program)]));

describe('what a Playwright worker says its specs started', () => {
  it('is said for the file that declares the test and the one that ran it', async () => {
    vi.stubEnv('TEST_WORKER_INDEX', '0');
    withTestSelection({});
    await attempted('server.mjs', 'shared.ts', 'a.spec.ts');
    expect(await held()).toEqual({ 'shared.ts': ['server.mjs'], 'a.spec.ts': ['server.mjs'] });
  });

  it('is not said by the main process, which loads the specs and runs none', async () => {
    vi.stubEnv('TEST_WORKER_INDEX', undefined);
    withTestSelection({});
    await attempted('server.mjs', 'a.spec.ts');
    expect(await held()).toEqual({});
  });
});

describe('the attempts a worker owes an answer for', () => {
  const owed = (status: string, ...steps: readonly string[]) => {
    const file = { type: 'file', location: { file: '/repo/a.spec.ts' } };
    const test = { location: { file: '/repo/a.spec.ts' }, parent: file, results: [{ status, steps: steps.map((title) => ({ title })) }] };
    return attemptedFiles({ allTests: () => [test] } as unknown as Suite);
  };

  it('are the ones that ran, one that skipped itself in a hook or its body among them', () => {
    expect(owed('passed', 'Before Hooks', 'After Hooks')).toEqual(['/repo/a.spec.ts']);
    expect(owed('skipped', 'Before Hooks', 'After Hooks')).toEqual(['/repo/a.spec.ts']);
  });

  it('are none where the test was skipped by its text, whether or not it ended the tests before it', () => {
    expect(owed('skipped')).toEqual([]);
    expect(owed('skipped', 'After Hooks')).toEqual([]);
  });
});
