import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

const ASKED = 'Decide whether each change is intended: if it is, accept it; if not, fix the code and run again.';

describe('what the page asks of its reader', () => {
  it('asks whether each change is intended before the first subject, and says what to do with either answer', () => {
    const [before] = reportHtml(reportOf({ observations: [CHANGED] })).split('<article class="subject"');

    expect(before).toContain(ASKED);
  });

  it('says to accept on a run that keeps no baselines, where accepting can still record the approval', () => {
    expect(reportHtml(reportOf({ retention: 'ephemeral', observations: [CHANGED] }))).toContain(ASKED);
  });

  it('says to accept when one change can be accepted and another did not reproduce alone', () => {
    const refused = { ...CHANGED, subject: 'story:refused', alone: { reproduced: false, because: 'it follows another subject' } };

    expect(reportHtml(reportOf({ observations: [CHANGED, refused] }))).toContain(ASKED);
  });

  it.each([
    ['did not reproduce alone', { observations: [{ ...CHANGED, alone: { reproduced: false, because: 'it follows another subject' } }] }],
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

  it('asks nothing when two readings of the only changed subject disagreed', () => {
    const unstable = { ...CHANGED, unstable: { because: 'two readings disagreed', components: [], bands: [] } };

    expect(reportHtml(reportOf({ observations: [unstable] }))).not.toContain('Decide whether');
  });

  it.each(['unchanged', 'ignored', 'new'] as const)('asks nothing when the only subject is %s', (verdict) => {
    const html = reportHtml(reportOf({ observations: [{ ...CHANGED, verdict }] }));

    expect(html).toContain('data-status="clean"');
    expect(html).not.toContain('intended');
  });
});

describe('what the report says of a difference nobody is asked about again', () => {
  it('says a person accepted a green subject, and names no rule for it', () => {
    const accepted = {
      subject: 'story:clock', verdict: 'ignored' as const, because: 'accepted', changedPixels: 9, regions: [],
      signals: { accepted: 'changed' as const },
    };
    const html = reportHtml(reportOf({ observations: [accepted] }));

    expect(html).toContain('accepted on this pull request');
    expect(html).not.toContain('did not record which rule');
  });
});
