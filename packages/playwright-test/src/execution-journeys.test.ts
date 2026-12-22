/**
 * A worker whose run names heads: each test's journey is minted with the
 * address a head reports back to, for its browser contexts to carry.
 */

import { resolve } from 'node:path';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { channelTo, JOURNEY_COOKIE, RETURN_COOKIE } from '@variance-authority/wire';
import { describe, expect, it } from 'vitest';
import { INSTRUMENTATION, asSeen, inRoot, instrumented, pageReporting } from './execution.fixture.js';
import { createExecutionRecorder } from './execution.js';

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
    ['whole once every head served a journey after it', ['api', 'tax'], ['api', 'tax'], true],
    ['incomplete while one head served none after it', ['api', 'tax'], ['api'], false],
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
      if (after !== undefined) recorder.uncarried(owner)();
      for (const head of after ?? []) await serve(head);
      await recorder.note(pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [0] }] }), owner);
      recorder.mark(owner, true);
      await recorder.close();

      expect((await readTestCoverage(coverageFile)).tests[0]!.complete).toBe(complete);
    });
  });
});

describe('a worker whose service has no address a cookie can be scoped to', () => {
  it.each(['', 'localhost:3000', undefined])('mints nothing for %j', async (origin) => {
    const recorder = createExecutionRecorder({ heads: ['pricing'] }, asSeen);
    try {
      expect(await recorder.join('checkout.spec.ts', origin)).toBeUndefined();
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
