import { describe, expect, it } from 'vitest';
import { createAbsentStore, type Approval, type HistoryStore } from '@variance-authority/history';
import { parseArgs } from '../parse.js';
import { accept, formatAcceptance } from './accept.js';
import { CANDIDATE, observation, recordingStore, reportOf } from './accept.fixture.js';

describe('recording that somebody accepted', () => {
  function approvingStore(): { store: HistoryStore; approved: Approval[][] } {
    const approved: Approval[][] = [];
    return {
      approved,
      store: {
        ...createAbsentStore(),
        async approve(approvals) {
          approved.push([...approvals]);
        },
      },
    };
  }

  const RUN = { id: 'github-9-1', commit: 'abc123' };

  it('records one approval per subject it promoted, against the run that proposed it', async () => {
    // The row a run cannot write. Every observation a run records is unapproved —
    // acceptance happens later, by somebody who looked — so without this a
    // component that changed in every run of a quarter reports as never having
    // changed.
    const { store } = recordingStore();
    const { store: history, approved } = approvingStore();

    const result = await accept({
      report: { ...reportOf([observation({})]), run: RUN },
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
      history,
      project: 'shop',
      now: () => '2026-08-10T12:00:00.000Z',
    });

    expect(approved).toEqual([
      [{ project: 'shop', subject: 'fixture:a', run: 'github-9-1', at: '2026-08-10T12:00:00.000Z' }],
    ]);
    expect(result.approvals).toEqual({ recorded: 1 });
  });

  it('takes who accepted from --by, and leaves it absent without one', () => {
    expect(parseArgs(['accept', '--all', '--by', 'ana'])).toMatchObject({ command: 'accept', by: 'ana' });
    expect(parseArgs(['accept', '--all'])).not.toHaveProperty('by');
  });

  it('names who accepted on every row, when the caller knows', async () => {
    // A forge knows who ticked a box. The row is where "who approved this" is
    // asked, so the name belongs on it rather than in a line of a log.
    const { store } = recordingStore();
    const { store: history, approved } = approvingStore();

    await accept({
      report: { ...reportOf([observation({})]), run: RUN },
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
      history,
      project: 'shop',
      by: 'ana',
      now: () => '2026-08-10T12:00:00.000Z',
    });

    expect(approved.flat().map((row) => row.by)).toEqual(['ana']);
  });

  it('records nothing, and says so, for a report that cannot name its run', async () => {
    // An id invented here would attach somebody's approval to a build that never
    // happened, and no later query could tell the two apart.
    const { store } = recordingStore();
    const { store: history, approved } = approvingStore();

    const result = await accept({
      report: reportOf([observation({})]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
      history,
      project: 'shop',
    });

    expect(approved).toEqual([]);
    expect(result.accepted).toHaveLength(1);
    expect(result.approvals?.because).toContain('does not say which run produced it');
  });

  it('keeps a promoted baseline when the record refuses the acceptance', async () => {
    // The image is already on disk. Failing the command would leave a caller
    // retrying into a run where every subject is already the baseline, recording
    // nothing at all — so the failure is a sentence rather than an exception.
    const { store } = recordingStore();
    const history: HistoryStore = {
      ...createAbsentStore(),
      async approve() {
        throw new Error('connection refused');
      },
    };

    const result = await accept({
      report: { ...reportOf([observation({})]), run: RUN },
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
      history,
      project: 'shop',
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.approvals?.because).toContain('connection refused');
    expect(formatAcceptance(result)).toContain('history:');
  });

  it('approves only what it promoted, not what was already the baseline', async () => {
    // A subject that was already the baseline was approved by whoever made it
    // one. Re-approving it under this run's id would attach a decision to a build
    // that never proposed the change.
    const { store } = recordingStore();
    const { store: history, approved } = approvingStore();

    await accept({
      report: {
        ...reportOf([observation({}), observation({ subject: 'fixture:b', verdict: 'unchanged' })]),
        run: RUN,
      },
      reportDir: '/repo/out',
      store,
      subjects: [],
      all: true,
      includeChanged: true,
      read: async () => CANDIDATE,
      history,
      project: 'shop',
      now: () => '2026-08-10T12:00:00.000Z',
    });

    expect(approved[0]?.map((approval) => approval.subject)).toEqual(['fixture:a']);
  });
});
