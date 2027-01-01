import { describe, expect, it } from 'vitest';
import { accept, formatAcceptance } from './accept.js';
import { CANDIDATE, observation, recordingStore, reportOf } from './accept.fixture.js';

const fresh = observation({ subject: 'page:new', verdict: 'new', because: 'no baseline' });
const moved = observation({ subject: 'page:changed', verdict: 'changed' });
const ignored = observation({ subject: 'page:ignored', verdict: 'ignored', because: 'an ignore rule covers it' });
const same = observation({ subject: 'page:same', verdict: 'unchanged', because: 'identical' });

const all = (observations: Parameters<typeof reportOf>[0], includeChanged?: boolean) => {
  const { store, puts } = recordingStore();
  const run = accept({
    report: reportOf(observations),
    reportDir: '/reports',
    store,
    subjects: [],
    all: true,
    ...(includeChanged === undefined ? {} : { includeChanged }),
    read: async () => CANDIDATE,
  });
  return { run, written: () => puts.map(([key]) => key.subject) };
};

describe('accept --all', () => {
  it('accepts nothing when a subject changed, and gives the new and the changed count', async () => {
    const { run, written } = all([fresh, { ...fresh, subject: 'page:new-2' }, moved, same]);

    await expect(run).rejects.toThrow(/2 new subject\(s\) and 1 changed subject\(s\)/);
    await expect(run).rejects.toThrow(/--all --include-changed/);
    expect(written()).toEqual([]);
  });

  it('accepts the new and the changed with --include-changed, and counts them apart', async () => {
    const { run, written } = all([fresh, moved, same], true);

    const text = formatAcceptance(await run);
    expect(written()).toEqual(['page:new', 'page:changed']);
    expect(text).toContain('accepted 2 subject(s) (1 new, 1 replacing a baseline), 1 already the baseline');
    expect(text).toContain('[accepted] page:new (new) — ');
    expect(text).toContain('[accepted] page:changed (changed) — ');
  });

  it('accepts a run of new subjects alone', async () => {
    const { run, written } = all([fresh, same]);

    expect(formatAcceptance(await run)).toContain('accepted 1 subject(s) (1 new, 0 replacing a baseline)');
    expect(written()).toEqual(['page:new']);
  });

  it('leaves the baseline of an ignored difference, and says so', async () => {
    const { run, written } = all([fresh, ignored]);

    const text = formatAcceptance(await run);
    expect(written()).toEqual(['page:new']);
    expect(text).toContain('1 ignored difference(s) left');
    expect(text).toContain('--include-changed');
  });

  it('replaces the baseline of an ignored difference with --include-changed', async () => {
    const { run, written } = all([ignored], true);

    await run;
    expect(written()).toEqual(['page:ignored']);
  });
});
