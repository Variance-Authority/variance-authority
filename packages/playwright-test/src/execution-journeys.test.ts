/**
 * A worker whose run names heads: each test's journey is minted with the
 * address a head reports back to, for its browser contexts to carry.
 */

import { resolve } from 'node:path';
import type { TestInfo } from '@playwright/test';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { closeStage, foldStage, openStage } from '@variance-authority/sense/journal';
import { channelTo, JOURNEY_COOKIE, RETURN_COOKIE } from '@variance-authority/wire';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { INSTRUMENTATION, asSeen, inRoot, instrumented, pageReporting } from './execution.fixture.js';
import { createExecutionRecorder } from './execution.js';

/** The head `api` serves one request of `journey`, and tells `home` that it began and what it ran. */
async function served(home: string, journey: string, modules: readonly object[]): Promise<void> {
  const service = channelTo(new URL(home).origin, journey)!;
  const told = { version: 1, instrumentation: INSTRUMENTATION, head: 'api', scope: 'journey' };
  await service.deliver('journeys', { ...told, opened: 1, modules: [] });
  await service.deliver('journeys', { ...told, settled: 1, modules });
}

describe('a worker whose run names heads', () => {
  it('mints one journey and its way home, scoped to the origin', async () => {
    const recorder = createExecutionRecorder({ heads: ['api'] }, asSeen);
    try {
      const joined = await recorder.join('checkout.spec.ts', 'http://localhost:3000');

      expect(joined!.cookies.map(({ name, url }) => [name, url])).toEqual([
        [JOURNEY_COOKIE, 'http://localhost:3000'],
        [RETURN_COOKIE, 'http://localhost:3000'],
      ]);
      expect(joined!.cookies[0]!.value).toBe(joined!.journey);
      expect(joined!.cookies[1]!.value).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);
    } finally {
      await recorder.close();
    }
  });

  it.each([
    ['incomplete, though every head served a journey after it', ['api', 'tax'], ['api', 'tax'], false],
    ['whole when it made no such call', ['api', 'tax'], undefined, true],
  ])('takes a spec that called without a journey as %s', async (_, heads, after, complete) => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      const owner = 'tests/checkout.spec.ts';
      const recorder = createExecutionRecorder({ root, cacheRoot, coverageFile, heads }, asSeen);
      const { cookies, journey } = (await recorder.join(owner, 'http://localhost:3000'))!;
      const service = channelTo(new URL(cookies[1]!.value).origin, journey)!;
      const serve = (head: string): Promise<void> =>
        service.deliver('journeys', { version: 1, instrumentation: INSTRUMENTATION, head, scope: 'journey', opened: 1, settled: 1, modules: [] });

      for (const head of heads) await serve(head);
      if (after !== undefined) recorder.doubt(owner, 'a request left');
      for (const head of after ?? []) await serve(head);
      await recorder.note(pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [0] }] }), owner);
      recorder.mark(owner, true);
      await recorder.close();

      expect((await readTestCoverage(coverageFile)).tests[0]!.complete).toBe(complete);
    });
  });

  it('takes a spec for incomplete when the worker that called without a journey had nothing else to tell of it', async () => {
    await inRoot(async (root) => {
      const stage = resolve(root, 'stage');
      openStage(stage);
      onTestFinished(() => closeStage(stage));
      const { cacheRoot, id } = await instrumented(root);
      const owner = 'tests/checkout.spec.ts';
      const worker = () => createExecutionRecorder({ root, cacheRoot, coverageFile: resolve(root, 'coverage.bin'), heads: ['api'] }, asSeen);

      const asks = worker();
      asks.doubt(owner, 'a request left');
      asks.mark(owner, true);
      await asks.close();
      const opens = worker();
      const { cookies, journey } = (await opens.join(owner, 'http://localhost:3000'))!;
      await served(cookies[1]!.value, journey, [{ id, hits: [0], shared: [] }]);
      opens.mark(owner, true);
      await opens.close();

      const { subjects } = await foldStage(stage);
      expect(subjects.map((subject) => [subject.owner, subject.complete])).toEqual([[owner, false]]);
    });
  });

  it('takes every spec of a worker that itself called without a journey for incomplete, one it began later too', async () => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      const recorder = createExecutionRecorder({ root, cacheRoot, coverageFile, heads: ['api'] }, asSeen);
      const specs = ['tests/cart.spec.ts', 'tests/checkout.spec.ts'];
      for (const [at, spec] of specs.entries()) {
        if (at === 1) recorder.doubt(undefined, 'a `request` context called');
        const { cookies, journey } = (await recorder.join(spec, 'http://localhost:3000'))!;
        await served(cookies[1]!.value, journey, [{ id, hits: [0], shared: [] }]);
        recorder.declares({ file: resolve(root, spec), testId: spec, retry: 0 } as TestInfo, 1);
        recorder.mark(spec, true);
      }
      await recorder.close();

      const { tests } = await readTestCoverage(coverageFile);
      expect(tests.map(({ file, complete }) => [file, complete])).toEqual(specs.map((spec) => [spec, false]));
    });
  });

  it('says once as it closes which specs it doubts, and the first cause of each', async () => {
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    onTestFinished(() => said.mockRestore());
    await inRoot(async (root) => {
      const recorder = createExecutionRecorder({ root, coverageFile: resolve(root, 'coverage.bin'), heads: ['api'] }, asSeen);
      recorder.doubt('tests/cart.spec.ts', 'a request left');
      recorder.doubt('tests/cart.spec.ts', 'a request left');
      recorder.doubt('tests/cart.spec.ts', 'a socket opened');
      recorder.doubt(undefined, 'a context opened');
      expect(said).not.toHaveBeenCalled();
      await recorder.close();
    });
    const lines = said.mock.calls.map(([line]) => String(line)).filter((line) => line.includes('incomplete'));
    expect(lines).toEqual([
      'variance-authority: tests/cart.spec.ts is recorded as incomplete and runs next time: a request left (and 1 more)\n',
      'variance-authority: every spec of this worker is recorded as incomplete and runs next time: a context opened\n',
    ]);
  });

  it.each([
    ['incomplete when a worker asked for something between its tests, and none of them opened a page', true, false],
    ['whole when that worker asked for nothing', false, true],
  ])('takes a spec split over two workers for %s', async (_, between, complete) => {
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    onTestFinished(() => said.mockRestore());
    await inRoot(async (root) => {
      const stage = resolve(root, 'stage');
      openStage(stage);
      onTestFinished(() => closeStage(stage));
      const { cacheRoot, id } = await instrumented(root);
      const owner = 'tests/checkout.spec.ts';
      const worker = () => createExecutionRecorder({ root, cacheRoot, coverageFile: resolve(root, 'coverage.bin'), heads: ['api'] }, asSeen);

      const opens = worker();
      const own = (await opens.join(owner, 'http://localhost:3000'))!;
      await served(own.cookies[1]!.value, own.journey, [{ id, hits: [0], shared: [] }]);
      opens.mark(owner, true);
      await opens.close();
      const hooked = worker();
      if (between) {
        const { cookies, journey } = (await hooked.join(undefined, 'http://localhost:3000'))!;
        await served(cookies[1]!.value, journey, [{ id, hits: [1], shared: [] }]);
      }
      hooked.declares({ file: resolve(root, owner), testId: 'b2', retry: 0 } as TestInfo, 2);
      hooked.mark(owner, true);
      await hooked.close();

      const { subjects } = await foldStage(stage);
      expect(subjects.map((subject) => [subject.owner, subject.complete])).toEqual([[owner, complete]]);
      expect(said.mock.calls.some(([line]) => String(line).includes(`${owner} is recorded as incomplete`))).toBe(!complete);
    });
  });

  it('charges what a head ran for a test to that case, and not to the next one of its spec', async () => {
    await inRoot(async (root) => {
      const stage = resolve(root, 'stage');
      openStage(stage);
      onTestFinished(() => closeStage(stage));
      const { cacheRoot, id } = await instrumented(root);
      const recorder = createExecutionRecorder({ root, cacheRoot, coverageFile: resolve(root, 'coverage.bin'), heads: ['api'] }, asSeen);
      for (const [region, name] of ['adds', 'pays'].entries()) {
        const { cookies, journey } = (await recorder.join('tests/cart.spec.ts', 'http://localhost:3000', { id: name, name }))!;
        await served(cookies[1]!.value, journey, [{ id, hits: [region], shared: [] }]);
      }
      await recorder.close();

      const { cases } = await foldStage(stage);
      expect(cases!.map((one) => [one.id, one.journal.modules[0]!.hits])).toEqual([['adds', [0]], ['pays', [1]]]);
    });
  });

  it('charges what a head ran between two tests to every spec', async () => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      const specs = ['tests/cart.spec.ts', 'tests/checkout.spec.ts'];
      const recorder = createExecutionRecorder({ root, cacheRoot, coverageFile, heads: ['api'] }, asSeen);
      const serve = async (owner: string | undefined, modules: readonly object[]): Promise<void> => {
        const { cookies, journey } = (await recorder.join(owner, 'http://localhost:3000'))!;
        await served(cookies[1]!.value, journey, modules);
      };

      for (const spec of specs) await serve(spec, [{ id, hits: [1], shared: [] }]);
      await serve(undefined, [{ id, hits: [0], shared: [] }]);
      for (const spec of specs) recorder.mark(spec, true);
      await recorder.close();

      const { tests, modules } = await readTestCoverage(coverageFile);
      expect(tests.map(({ file, complete }) => [file, complete])).toEqual(specs.map((spec) => [spec, true]));
      expect(modules[0]!.blocks.map((block) => block.testFiles).slice(0, 2)).toEqual([specs, specs]);
    });
  });

  it('believes no spec whole over a request still open between two tests, whatever another such journey settled', async () => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const { cacheRoot, id } = await instrumented(root);
      const owner = 'tests/cart.spec.ts';
      const recorder = createExecutionRecorder({ root, cacheRoot, coverageFile, heads: ['api'] }, asSeen);
      const tells = async (account: object): Promise<void> => {
        const { cookies, journey } = (await recorder.join(undefined, 'http://localhost:3000'))!;
        await channelTo(new URL(cookies[1]!.value).origin, journey)!
          .deliver('journeys', { version: 1, instrumentation: INSTRUMENTATION, head: 'api', scope: 'journey', modules: [], ...account });
      };

      await tells({ opened: 1 });
      await tells({ settled: 1 });
      await recorder.note(pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [0] }] }), owner);
      recorder.mark(owner, true);
      // The driver waits seconds for an open request, so its clock runs a second a look.
      let now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 1_000));
      onTestFinished(() => clock.mockRestore());
      await recorder.close();

      expect((await readTestCoverage(coverageFile)).tests[0]!.complete).toBe(false);
    });
  });
});

describe('a worker whose service has no address a cookie can be scoped to', () => {
  it.each([
    ['', 'was given ""'],
    ['localhost:3000', 'was given "localhost:3000"'],
    [undefined, 'was given none'],
  ])('mints nothing for %j, and says once which address it had', async (origin, says) => {
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    onTestFinished(() => said.mockRestore());
    const recorder = createExecutionRecorder({ heads: ['pricing'] }, asSeen);
    try {
      expect(await recorder.join('checkout.spec.ts', origin)).toBeUndefined();
      expect(await recorder.join('cart.spec.ts', origin)).toBeUndefined();
      expect(said.mock.calls).toEqual([[expect.stringContaining(says)]]);
    } finally {
      await recorder.close();
    }
  });
});

describe('a worker whose run names no heads', () => {
  it('mints nothing, so no context is given a cookie', async () => {
    const recorder = createExecutionRecorder({}, asSeen);
    try {
      expect(await recorder.join('checkout.spec.ts', 'http://localhost:3000')).toBeUndefined();
    } finally {
      await recorder.close();
    }
  });
});
