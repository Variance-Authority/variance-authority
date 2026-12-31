import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf } from './report-html-fixture.js';

/** The card of the one subject in {@link CHANGED}, without the rest of the page. */
function card(over: object = {}): string {
  const html = reportHtml(reportOf({ observations: [{ ...CHANGED, ...over }] }));
  return /<article class="subject".*?<\/article>/s.exec(html)![0];
}

/** What a reader sees on the row of one component, its markup left out. */
function row(html: string, component: string): string | undefined {
  return [...html.matchAll(/<li>.*?<\/li>/gs)]
    .map(([item]) => item.replace(/<[^>]*>/g, ' ').replace(/[^\S\n]+/g, ' ').trim())
    .find((item) => item.split(' ')[1] === component);
}

describe('the components a changed subject lists', () => {
  const html = card({
    moved: [
      {
        component: 'Panel',
        bands: ['geometry', 'token'],
        cause: true,
        grew: { width: 0, height: 36 },
        changed: [
          { property: 'padding-top', from: ['12px'], to: ['30px'] },
          { property: 'font-family', from: [], to: ['"Inter" <b>'] },
        ],
      },
      { component: 'Footer', bands: ['geometry'], cause: false },
      { component: 'Badge', bands: ['geometry'], cause: true, presence: 'added' },
    ],
  });

  it('names the property that was edited, with its value before and after', () => {
    expect(row(html, 'Panel')).toBe(
      'cause Panel geometry, token; box 0 × +36 px padding-top 12px → 30px\n' +
        'font-family (not declared) → &quot;Inter&quot; &lt;b&gt;',
    );
  });

  it('marks a component that only moved with the cause', () => {
    expect(row(html, 'Footer')).toBe('collateral Footer geometry');
  });

  it('says a component appeared, and not the band it is counted in', () => {
    expect(row(html, 'Badge')).toBe('cause Badge added');
  });

  it('names an element that was removed, before the values that changed', () => {
    const html = card({
      moved: [
        {
          component: 'Profile',
          bands: ['a11y'],
          cause: true,
          elements: [{ presence: 'removed', kind: 'heading', label: 'Your <profile>' }],
          changed: [{ property: 'gap', from: ['8px'], to: ['4px'] }],
        },
      ],
    });

    expect(row(html, 'Profile')).toBe(
      'cause Profile a11y heading &quot;Your &lt;profile&gt;&quot; removed\ngap 8px → 4px',
    );
  });

  it('adds nothing where the run compared no components, or found none that differ', () => {
    expect(card({ moved: [] })).toBe(card());
    expect(card()).not.toContain('>components<');
  });
});
