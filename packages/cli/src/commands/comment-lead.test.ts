import { describe, expect, it } from 'vitest';
import type { NotObserved, ObservationRecord } from '@variance-authority/report';
import { EXIT_CLEAN, exitFor } from '../exit.js';
import { renderComment } from './comment.js';
import type { CliRunReport } from './run-report.js';

/** The heading over subjects with no baseline: what it calls them, and what it claims was compared. */

const observed = (subject: string, verdict: ObservationRecord['verdict']): ObservationRecord =>
  ({ subject, verdict, because: 'stated', changedPixels: verdict === 'changed' ? 9 : 0, regions: [] });

const reportOf = (observations: readonly ObservationRecord[], notObserved: readonly NotObserved[] = []): CliRunReport => ({
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
  retention: 'durable',
  observations,
  notObserved,
});

const render = (report: CliRunReport): string => renderComment({ project: 'shop', report });

describe('the heading over NEW subjects', () => {
  it('says nothing was compared, over a check that passes, when no subject had a baseline', () => {
    // No baseline is not a change. The heading must not call it one, and without
    // a comment a subject nobody accepted would be visible nowhere on the pull request.
    const onlyNew = reportOf([observed('story:a', 'new'), observed('story:b', 'new')]);

    expect(exitFor(onlyNew)).toBe(EXIT_CLEAN);
    expect(render(onlyNew)).toContain('## Visual variance in project `shop` — 2 subject(s) NEW, nothing was compared\n');
    expect(render(onlyNew)).not.toContain('need review');
  });

  it('says nothing was compared when the rest were left out, which says nothing about their baselines', () => {
    const unreached: NotObserved = { subject: 'story:b', kind: 'unreached', because: 'nothing it loads changed' };

    expect(render(reportOf([observed('story:a', 'new')], [unreached]))).toContain('1 subject(s) NEW, nothing was compared\n');
  });

  it('says no change needs review, not that nothing does, when the NEW subject can be accepted', () => {
    const captured: ObservationRecord = { ...observed('story:a', 'new'), images: { after: 'a.after.png' } };
    const body = renderComment({ project: 'shop', report: reportOf([captured, observed('story:b', 'unchanged')]), toAccept: 'tick the box' });

    expect(body).toContain('To accept: tick the box');
    expect(body).toContain('## Visual variance in project `shop` — 1 subject(s) NEW, no change to review\n');
  });

  it('counts NEW apart from what needs review', () => {
    expect(render(reportOf([observed('story:a', 'new'), observed('story:b', 'changed')]))).toContain(
      '## Visual variance in project `shop` — 1 subject(s) need review, 1 subject(s) NEW\n',
    );
  });
});
