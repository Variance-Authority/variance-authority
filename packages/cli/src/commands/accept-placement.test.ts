import { describe, expect, it } from 'vitest';
import { CANDIDATE, observation, recordingStore, reportOf } from './accept.fixture.js';
import { accept } from './accept.js';

/**
 * Where an accepted image is written, for a store that names it by path.
 *
 * `accept` never re-plans — it reads a report and the images beside it — so the
 * file, title and name have to arrive in the report or not at all. Losing them
 * here is silent and total: every accepted baseline is named off its id, the
 * next run looks at the path the template renders from the plan, finds nothing,
 * and reports `new`.
 */
describe('the placement an acceptance carries', () => {
  it('hands the store the file, title and name the run recorded', async () => {
    const { store, puts } = recordingStore();
    const baselineKey = { file: 'src/ui/shell/HatBar.stories.tsx', title: 'Shell/HatBar', name: 'Accepted' };

    await accept({
      report: reportOf([observation({ baselineKey })]),
      reportDir: '/reports',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(puts[0]?.[0]).toEqual({ subject: 'fixture:a', ...baselineKey });
  });

  it('hands the store the kind and the address the run stated, which a catalog files it by', async () => {
    const { store, puts } = recordingStore();
    const origin = { kind: 'route', address: 'https://shop.example/' } as const;

    await accept({
      report: reportOf([observation({ baselineKey: { name: 'index' }, origin })]),
      reportDir: '/reports',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(puts[0]?.[0]).toEqual({ subject: 'fixture:a', name: 'index', ...origin });
  });

  it('keys by the subject alone when the run recorded nothing more, rather than inventing a file', async () => {
    const { store, puts } = recordingStore();

    await accept({
      report: reportOf([observation({})]),
      reportDir: '/reports',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(puts[0]?.[0]).toEqual({ subject: 'fixture:a' });
  });
});
