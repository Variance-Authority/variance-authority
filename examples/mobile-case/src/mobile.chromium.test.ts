import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUILD, reviewed, runMobileCase } from '../scripts/run-case.mjs';

const BROWSER_AVAILABLE = (() => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\nexamples/mobile-case: every case skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

interface Observed {
  readonly subject: string;
  readonly verdict: string;
}

const verdicts = (run: { readonly observations: readonly Observed[] }) =>
  Object.fromEntries(run.observations.map(({ subject, verdict }) => [subject, verdict]));

describe.skipIf(!BROWSER_AVAILABLE)('a checkout page reviewed on a desktop and two phone profiles', () => {
  let run: Awaited<ReturnType<typeof runMobileCase>>;

  beforeAll(async () => {
    run = await runMobileCase();
  }, 120_000);

  it('finds the same page unchanged on every device', () => {
    expect(verdicts(run.again)).toEqual({
      'checkout-desktop': 'unchanged',
      'checkout-pixel-7': 'unchanged',
      'checkout-pixel-7-landscape': 'unchanged',
    });
  });

  it('reports a lost touch rule on the phones and not on the desktop', () => {
    expect(verdicts(run.changed)).toEqual({
      'checkout-desktop': 'unchanged',
      'checkout-pixel-7': 'changed',
      'checkout-pixel-7-landscape': 'changed',
    });
  });

  it('leaves the other phone waiting when one phone is approved in Tribunal', async () => {
    const decisions = await reviewed(async (url: string) => {
      const build = `${url}/review/builds/${BUILD}`;
      const read = async () =>
        (await (await fetch(build)).json()) as {
          readonly subjects: readonly { readonly subject: string; readonly decision: unknown; readonly baselineVersion: string | null }[];
        };
      const phone = (await read()).subjects.find(({ subject }) => subject === 'checkout-pixel-7');
      const approved = await fetch(`${build}/subjects/${encodeURIComponent('checkout-pixel-7')}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved', by: 'reviewer', baselineVersion: phone?.baselineVersion ?? undefined }),
      });
      expect(await approved.text()).not.toContain('error');
      expect(approved.status).toBe(200);
      return Object.fromEntries((await read()).subjects.map(({ subject, decision }) => [subject, decision !== null]));
    });

    expect(decisions).toEqual({
      'checkout-desktop': false,
      'checkout-pixel-7': true,
      'checkout-pixel-7-landscape': false,
    });
  }, 60_000);
});
