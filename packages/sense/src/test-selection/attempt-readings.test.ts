import { afterEach, describe, expect, it, vi } from 'vitest';
import { native } from '../addon.js';
import { retriedReadings } from './attempt-readings.js';
import type { ObservedCase } from './observed.js';

const journal = { instrumentation: 'fixture', modules: [] };
const once = (id: string): ObservedCase => ({ file: 'a.spec.ts', name: 'clicks', id, stopped: false, journal });
const twice = (id: string): ObservedCase => ({
  ...once(id),
  tries: [{ journal, stopped: true }, { journal, stopped: false }],
});

/** The cases and their attempts `observed` hands the addon's lay, by the ids the case index gives them. */
function laid(observed: readonly ObservedCase[]): unknown {
  const addon = native()!;
  const lay = vi.spyOn(addon, 'attemptReadings');
  retriedReadings(observed, new Map());
  return lay.mock.calls[0]![1];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the attempts of a retried case that shares its name with another, as `repeatEach` copies do', () => {
  it('are laid under the id the case index gives that copy, not the first copy', () => {
    expect(laid([once('r0'), twice('r1')])).toEqual([
      { id: 'a.spec.ts > clicks#1', attempts: ['a.spec.ts > clicks\u00001', 'a.spec.ts > clicks\u00002'] },
    ]);
  });

  it('are laid apart for each copy that retried', () => {
    expect(laid([twice('r0'), twice('r1')])).toEqual([
      { id: 'a.spec.ts > clicks', attempts: ['a.spec.ts > clicks\u00001', 'a.spec.ts > clicks\u00002'] },
      { id: 'a.spec.ts > clicks#1', attempts: ['a.spec.ts > clicks\u00001#1', 'a.spec.ts > clicks\u00002#1'] },
    ]);
  });
});
