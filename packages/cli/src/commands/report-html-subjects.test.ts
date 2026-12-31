import { describe, expect, it } from 'vitest';
import { card } from './report-html-fixture.js';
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
  it('says the render was read with no baseline compared, and shows no green mark', () => {
    const inspected = card({ findings: [] });

    expect(inspected).toContain('0 defects read from this render, with no baseline compared');
    expect(inspected).not.toContain('mark ok');
  });

  it('says nothing about defects when nothing inspected the render', () => {
    expect(card()).toContain('story:');
    expect(card()).not.toContain('defect');
  });
});
