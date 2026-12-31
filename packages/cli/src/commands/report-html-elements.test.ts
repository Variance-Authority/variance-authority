import { expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

it('gives the message of each diagnostic in the tooltip of the mark that counts them', () => {
  const html = reportHtml(
    reportOf({
      observations: [
        {
          ...CHANGED,
          diagnostics: [
            { severity: 'warn', code: 'host-chosen-font', message: 'the machine picks the typeface of `sans-serif`' },
            { severity: 'warn', code: 'unverified-fonts', message: 'inter.woff2 did not load' },
          ],
        },
      ],
    }),
  );

  // The mark is on the row in the list and on the card.
  expect([...html.matchAll(/title="([^"]*)">2 diag</g)].map(([, title]) => title)).toEqual(
    Array(2).fill('the machine picks the typeface of `sans-serif`\ninter.woff2 did not load'),
  );
});

it('lists each cause of one subject, and counts the others in the heading', () => {
  const [region] = CHANGED.regions;
  const regions = ['Toggle', 'Badge'].map((component) => ({ ...region!, component }));
  const html = reportHtml(reportOf({ observations: [{ ...CHANGED, regions }] }));

  expect([...html.matchAll(/class="cause" [^>]*><span class="name"><code>(\w+)</g)].map(([, name]) => name)).toEqual([
    'Toggle',
    'Badge',
  ]);
  expect(html).toContain('+1 more');
});
