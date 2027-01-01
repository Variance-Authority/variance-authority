import { describe, expect, it } from 'vitest';
import { arrivalReason, awaitArrival } from './arrival.js';

/** A clock that moves only when something sleeps, and a page that is loading at the given readings. */
function page(...pending: readonly boolean[]) {
  let at = 0;
  let readings = 0;
  return {
    clock: { now: () => at, sleep: async (ms: number) => void (at += ms) },
    read: () => ({ pending: pending[readings++] ?? pending.at(-1) ?? false, final: false, readings }),
  };
}

describe('awaitArrival', () => {
  it('returns once nothing has been loading for two readings in a row', async () => {
    const { clock, read } = page(true, false, true, false, false, true);

    expect(await awaitArrival(read, { ...clock, pollMs: 10 })).toMatchObject({ pending: false, readings: 5, waitedMs: 40 });
  });

  it('returns what is still loading when the limit is reached', async () => {
    const { clock, read } = page(true);

    expect(await awaitArrival(read, { ...clock, pollMs: 10, timeoutMs: 30 })).toMatchObject({ pending: true, waitedMs: 30 });
  });

  it('reads once when nothing can start loading, and when it is given no time', async () => {
    const { clock, read } = page(true);

    expect(await awaitArrival(() => ({ pending: false, final: true }), clock)).toMatchObject({ waitedMs: 0 });
    expect(await awaitArrival(read, { ...clock, timeoutMs: 0 })).toMatchObject({ pending: true, readings: 1 });
  });
});

describe('arrivalReason', () => {
  const finding = { subjectId: 'route:home', kind: '@defer block', waitedMs: 12.4, finished: 'it holds none' };

  it('names what is loading, five at most, and counts the rest', () => {
    const reason = arrivalReason({ ...finding, loading: ['a', 'b', 'c', 'd', 'e', 'f'] });

    expect(reason).toContain('`route:home` was still waiting');
    expect(reason).toContain('6 @defer block(s) had not resolved after 12ms — a; b; c; d; e; and 1 more.');
  });

  it('says the page has finished when nothing is loading', () => {
    expect(arrivalReason({ ...finding, loading: [] })).toContain('declared as a loading-state capture, and it holds none.');
  });
});
