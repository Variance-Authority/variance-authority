import { resolve } from 'node:path';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import type { TestInfo } from '@playwright/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExecutionRecorder } from './execution.js';
import type { ExecutionRecording } from './execution-recording.js';
import { INSTRUMENTATION, inRoot, instrumented, pageReporting } from './execution.fixture.js';
import { workerLanding } from './worker-landing.js';

const OWNER = 'tests/checkout.spec.ts';

/** The attempt a worker of `project` starts, under a configuration that names `projects`. */
const attempt = (root: string, project = '', projects = [project]) => ({
  file: resolve(root, OWNER), testId: 'adds', retry: 0, project: { name: project },
  config: { projects: projects.map((name) => ({ name, testDir: resolve(root, 'tests'), testMatch: '**/*.spec.ts', testIgnore: [], grep: /.*/, grepInvert: null })) },
}) as unknown as TestInfo;

/** The recorder of the worker that starts `attempt`, as the fixture makes it. */
const worker = ({ project, config }: TestInfo, recording: ExecutionRecording) =>
  createExecutionRecorder(recording, undefined, undefined, workerLanding(project, config.projects));

describe('a Playwright worker that records without the reporter', () => {
  beforeEach(() => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { ran: ['adds', 'removes'], declares: 2, whole: true },
    { ran: ['adds'], declares: 2, whole: false },
    // A session of the additive helper names no test, so nothing says the worker reached the others.
    { ran: [undefined], declares: 1, whole: false },
  ])('records a spec of $declares whole: $whole, once it ran $ran', async ({ ran, declares, whole }) => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      const recorder = worker(attempt(root), { root, cacheRoot, coverageFile });
      recorder.declares(attempt(root), declares);
      for (const name of ran) {
        const subject = name === undefined ? undefined : { name, id: name };
        await recorder.note(pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [] }] }), OWNER, subject);
        recorder.mark(OWNER, true, subject);
      }
      await recorder.close();

      expect((await readTestCoverage(coverageFile)).tests.map(({ file, complete }) => ({ file, complete }))).toEqual([{ file: OWNER, complete: whole }]);
    });
  });

  it('leaves a spec that two projects run incomplete, whichever worker merges last', async () => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      for (const project of ['desktop', 'mobile']) {
        const started = attempt(root, project, ['desktop', 'mobile']);
        const recorder = worker(started, { root, cacheRoot, coverageFile });
        recorder.declares(started, 1);
        const subject = { name: 'adds', id: project, project };
        await recorder.note(pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [] }] }), OWNER, subject);
        recorder.mark(OWNER, true, subject);
        await recorder.close();
      }

      expect((await readTestCoverage(coverageFile)).tests).toMatchObject([{ file: OWNER, complete: false }]);
    });
  });
});
