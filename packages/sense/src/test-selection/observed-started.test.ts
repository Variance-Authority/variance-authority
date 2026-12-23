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
  it('adds what each worker saw, and a server that watches nothing leaves them standing', () => {
    const [joined] = joinObservations([
      [subject({ startedPrograms: [CLI] })],
      [subject({ startedPrograms: [INLINE] })],
      [subject({})],
    ]);
    expect(joined?.startedPrograms).toEqual([CLI, INLINE]);
  });

  it('says nobody watched a file one source could not, whichever is joined first, whatever the others saw', () => {
    const [seen, unwatched] = [[subject({ startedPrograms: [CLI] })], [subject({ startedPrograms: 'unwatched' })]];
    expect([joinObservations([seen, unwatched]), joinObservations([unwatched, seen])].map(([joined]) => joined?.startedPrograms)).toEqual(['unwatched', 'unwatched']);
  });

  it('says a watched file started none, and says nothing of one nobody watched', () => {
    expect(joinObservations([[subject({ startedPrograms: [] })]])[0]?.startedPrograms).toEqual([]);
    expect(joinObservations([[subject({})]])[0]).not.toHaveProperty('startedPrograms');
  });
});
