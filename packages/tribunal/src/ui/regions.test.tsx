import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SubjectView } from '../review.js';
import { RegionOverlay, RegionTable } from './regions.js';

const ONE: SubjectView = {
  subject: 'home',
  verdict: 'changed',
  because: 'only its colour changed',
  changedPixels: 86,
  size: { width: 200, height: 100 },
  regions: [{ x: 20, y: 10, width: 40, height: 20, pixels: 86, where: 'main', cause: false }],
  has: { before: true, after: true, diff: true },
  approvable: true,
  decision: null,
};

describe('the role a region is given', () => {
  it('is none when no component owns it, on the picture or in its row', () => {
    const picture = renderToStaticMarkup(<RegionOverlay focus={0} subject={ONE} />);
    const row = renderToStaticMarkup(
      <RegionTable subject={ONE} focus={null} onFocus={() => {}} onJump={() => {}} />,
    );

    expect(picture).toContain('unattributed — main');
    expect(row).toContain('<span class="va-region-where">main</span>');
  });

  it('is collateral in the row of a component that is not a cause', () => {
    const moved: SubjectView = { ...ONE, regions: ONE.regions.map((region) => ({ ...region, component: 'Badge' })) };
    const row = renderToStaticMarkup(
      <RegionTable subject={moved} focus={null} onFocus={() => {}} onJump={() => {}} />,
    );

    expect(row).toContain('<span class="va-region-where">collateral · main</span>');
  });
});
