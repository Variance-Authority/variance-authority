import { describe, expect, it } from 'vitest';
import { INSTRUMENTATION_ID } from '../instrument/index.js';
import { joinObservations, type ObservedSubject } from './observed.js';

const subject = (extra: Partial<ObservedSubject>): ObservedSubject => ({
  owner: 'tests/checkout.spec.ts',
  complete: true,
  journal: { instrumentation: INSTRUMENTATION_ID, modules: [] },
  ...extra,
});
const CLI = { caller: 'tests/run.ts', program: 'src/cli.js' };
const INLINE = { caller: 'tests/checkout.spec.ts', program: null };

describe('a joined subject says which programs its test file started', () => {
  it('adds what each worker saw, each start once, and a server that watches nothing leaves them standing', () => {
    const [joined] = joinObservations([
      [subject({ startedPrograms: [CLI] })],
      [subject({ startedPrograms: [INLINE, CLI] })],
      [subject({})],
    ]);
    expect(joined?.startedPrograms).toEqual([CLI, INLINE]);
  });

  it('says a watched file started none, and says nothing of one nobody watched', () => {
    expect(joinObservations([[subject({ startedPrograms: [] })]])[0]?.startedPrograms).toEqual([]);
    expect(joinObservations([[subject({})]])[0]).not.toHaveProperty('startedPrograms');
  });

  it('cannot say once one of its processes could not be watched', () => {
    const [joined] = joinObservations([[subject({ startedPrograms: [CLI] })], [subject({ startedPrograms: 'unwatchable' })]]);
    expect(joined?.startedPrograms).toBe('unwatchable');
  });
});
