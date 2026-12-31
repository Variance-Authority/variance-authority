import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';
import { presentationImpact } from './report-html-subjects.js';

describe('presentation impact on the page', () => {
  it('names the side that supplied no presentation reading as a change', () => {
    const html = presentationImpact([{
      subject: 'story:underwriter',
      verdict: 'unchanged',
      because: 'no pixels differ',
      changedPixels: 0,
      signals: { presentation: { verdict: 'changed', because: 'the baseline supplied no presentation reading' } },
      regions: [],
    }]);

    expect(html).toContain('<span class="mark warn">changed</span>the baseline supplied no presentation reading');
    expect(html).not.toContain('incomparable');
  });
});

describe('the card of a changed subject whose render has no defect', () => {
  const card = (entry: object): string | undefined =>
    /<article class="subject".*?<\/article>/su.exec(reportHtml(reportOf({ observations: [entry] as never })))?.[0];

  it('says the render was read with no baseline compared, and shows no green mark', () => {
    const inspected = card({ ...CHANGED, findings: [] });

    expect(inspected).toContain('0 defects read from this render, with no baseline compared');
    expect(inspected).not.toContain('mark ok');
  });

  it('says nothing about defects when nothing inspected the render', () => {
    expect(card(CHANGED)).toContain('story:');
    expect(card(CHANGED)).not.toContain('defect');
  });
});
