import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

const ASKED = 'Decide whether each change is intended: if it is, accept it; if not, fix the code and run again.';

describe('what the page asks of its reader', () => {
  it('asks whether each change is intended before the first subject, and says what to do with either answer', () => {
    const [before] = reportHtml(reportOf({ observations: [CHANGED] })).split('<article class="subject"');

    expect(before).toContain(ASKED);
  });

  it.each(['unchanged', 'ignored', 'new'] as const)('asks nothing when the only subject is %s', (verdict) => {
    const html = reportHtml(reportOf({ observations: [{ ...CHANGED, verdict }] }));

    expect(html).toContain('data-status="clean"');
    expect(html).not.toContain('intended');
  });
});
