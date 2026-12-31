import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

const ASKED = 'Decide whether each change is intended: if it is, accept it; if not, fix the code and run again.';

describe('what the page asks of its reader', () => {
  it('asks whether each change is intended before the first subject, and says what to do with either answer', () => {
    const [before] = reportHtml(reportOf({ observations: [CHANGED] })).split('<article class="subject"');

    expect(before).toContain(ASKED);
  });

  it.each([
    ['did not reproduce alone', { observations: [{ ...CHANGED, alone: { reproduced: false, because: 'it follows another subject' } }] }],
    ['was compared by a run that keeps no baselines', { retention: 'ephemeral' as const, observations: [CHANGED] }],
    [
      'did not reproduce alone, beside a new subject that can be accepted',
      {
        observations: [
          { ...CHANGED, alone: { reproduced: false, because: 'it follows another subject' } },
          { ...CHANGED, subject: 'story:new', verdict: 'new' as const },
        ],
      },
    ],
  ])('does not say to accept a change that %s', (_, over) => {
    const html = reportHtml(reportOf(over));

    expect(html).toContain('Decide whether each change is intended: if it is not, fix the code and run again.');
    expect(html).not.toContain('accept it');
  });

  it.each(['unchanged', 'ignored', 'new'] as const)('asks nothing when the only subject is %s', (verdict) => {
    const html = reportHtml(reportOf({ observations: [{ ...CHANGED, verdict }] }));

    expect(html).toContain('data-status="clean"');
    expect(html).not.toContain('intended');
  });
});
