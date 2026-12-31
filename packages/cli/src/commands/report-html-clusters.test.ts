import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

const CUT = { ...CHANGED, subject: 'story:cut', truncated: { regions: 3, pixels: 40 } };
const OTHER = { ...CHANGED.regions[0]!, fingerprint: 'v1:00000000000000000000000000000000' };
const MIXED = { ...CHANGED, subject: 'story:mixed', regions: [CHANGED.regions[0]!, OTHER] };

describe('the card of a shape in a subject whose region list was cut short', () => {
  it('offers no command and says what the run did not record, not that something moved', () => {
    const html = reportHtml(reportOf({ observations: [CUT] }));

    expect(html).toContain('<span class="settles none"');
    expect(html).not.toContain('accept --shape');
    expect(html).not.toContain('something else also moved');
    expect(html).toContain('Accept each subject here by name: the run did not record every region.');
    expect(html).toContain('title="--shape will not settle it: the run did not record every region."');
  });

  it('gives each reason when the subjects differ in it', () => {
    const html = reportHtml(reportOf({ observations: [CUT, MIXED] }));

    expect(html).toContain(
      'Accept each subject here by name: something else also moved, or the run did not record every region.',
    );
    expect(html).toContain('title="--shape will not settle it: the run did not record every region."');
    expect(html).toContain('title="--shape will not settle it: something else also moved."');
  });
});
