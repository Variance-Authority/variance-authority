import { describe, expect, it } from 'vitest';
import { CHANGED, card, reportHtml, reportOf } from './report-html-fixture.js';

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

describe.each([
  ['did not reproduce by itself', { alone: { reproduced: false, because: 'it follows another subject' } }],
  ['read two ways', { unstable: { because: 'two readings disagreed', components: [], bands: [] } }],
])('the page of a change that %s, which `accept` refuses', (_, over) => {
  const REFUSED = { ...CHANGED, subject: 'story:refused', ...over };

  it('offers it neither by shape nor by name', () => {
    const html = reportHtml(reportOf({ observations: [REFUSED, { ...REFUSED, subject: 'story:refused-too' }] }));

    expect(html).toContain('<span class="settles none"');
    expect(html).not.toContain('variance accept');
    expect(html).not.toContain('by name');
    expect(html).toContain('No subject here can be accepted: accept would refuse the change in each.');
  });

  it('offers the shape for the subject `accept` keeps, and counts only that one', () => {
    const html = reportHtml(reportOf({ observations: [CHANGED, REFUSED] }));

    expect(html).toContain('>1<em> of 2 subjects can be accepted with this change</em>');
    expect(html).toContain(`variance accept --shape ${CHANGED.regions[0]!.fingerprint}`);
    expect(html).toContain('variance accept story:toggle');
    expect(html).not.toContain('variance accept story:refused');
    expect(html).toContain('title="--shape will not settle it: accept would refuse the change."');
  });

  it('says to accept by name only the subjects `accept` would take', () => {
    const html = reportHtml(reportOf({ observations: [MIXED, REFUSED] }));

    expect(html).toContain(
      'Accept each subject here by name, except 1 where accept would refuse the change: something else also moved.',
    );
  });

  it('keeps the commands that find out why', () => {
    expect(card(over)).not.toContain('variance accept');
    expect(card(over)).toContain('variance again story:toggle');
    expect(card(over)).toContain('variance alone story:toggle');
    expect(card()).toContain('variance accept story:toggle');
  });
});
