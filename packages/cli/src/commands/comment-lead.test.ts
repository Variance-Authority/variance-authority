import { describe, expect, it } from 'vitest';
import type { NotObserved, ObservationRecord } from '@variance-authority/report';
import { EXIT_CLEAN, EXIT_REVIEW, exitFor } from '../exit.js';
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

  it('claims nothing is left to do only over a check that passes', () => {
    // A report that never says what it skipped fails the check, whatever its verdicts.
    const { notObserved: _, ...silent } = reportOf([observed('story:a', 'new'), observed('story:b', 'unchanged')]);

    expect(exitFor(silent)).toBe(EXIT_REVIEW);
    expect(render(silent)).toContain('## Visual variance in project `shop` — 1 subject(s) NEW\n');
  });

  it('counts NEW apart from what needs review', () => {
    expect(render(reportOf([observed('story:a', 'new'), observed('story:b', 'changed')]))).toContain(
      '## Visual variance in project `shop` — 1 subject(s) need review, 1 subject(s) NEW\n',
    );
  });
});

describe('the reason over NEW subjects', () => {
  const FIRST_RUN = 'no baseline under this renderer; nothing to compare against';
  const unseen = reportOf(
    ['story:a', 'story:b'].map((subject) => ({ ...observed(subject, 'new'), because: FIRST_RUN, images: { after: 'after.png' } })),
  );

  it('is what the run found on a first run, and says how to accept', () => {
    const body = renderComment({ project: 'shop', report: unseen, toAccept: 'tick the box' });

    expect(body.split(`**new** — 2 subject(s): ${FIRST_RUN}`)).toHaveLength(3);
    expect(body).toContain('To accept: tick the box');
  });

  const LOST = 'the cache returned no baselines; run the workflow on main with accept';
  const firstScreen = (body: string): string => body.slice(0, body.indexOf('<details>'));

  it('gives the first screen to what the caller says when the baselines are lost', () => {
    const body = renderComment({ project: 'shop', report: unseen, lostBaselines: LOST });

    expect(firstScreen(body)).toContain(`— 2 subject(s) NEW, nothing was compared\n\n${LOST}\n`);
    expect(firstScreen(body)).not.toContain(FIRST_RUN);
  });

  it('keeps what a subject said beside its reason, in the fold', () => {
    const noted = `${FIRST_RUN}; the collection of this subject reported tokens.css was not read`;
    const report = reportOf([{ ...observed('story:a', 'new'), because: noted }]);

    expect(renderComment({ project: 'shop', report, lostBaselines: LOST })).toContain(`**new** — 1 subject: ${noted}`);
  });

  it('says the baselines are lost beside a change that another shard found', () => {
    const report = reportOf([observed('story:a', 'new'), observed('story:b', 'changed')]);
    const lead = firstScreen(renderComment({ project: 'shop', report, lostBaselines: LOST }));

    expect(lead).toContain(LOST);
    expect(lead).toContain('**changed** — 1 subject: stated');
  });

  it('says the baselines are lost when the shard that lost them observed nothing', () => {
    const report = reportOf([observed('story:b', 'changed')]);

    expect(firstScreen(renderComment({ project: 'shop', report, lostBaselines: LOST }))).toContain(LOST);
  });

  it('is a comment even over a run that observed nothing, because the check is red', () => {
    const body = renderComment({ project: 'shop', report: reportOf([]), lostBaselines: LOST });

    expect(body).toContain(`this run cannot claim a clean result\n\n${LOST}`);
  });
});

describe('a subject that logged an error, which holds the check red whatever its verdict', () => {
  const sheet = 'stylesheet "https://cdn.example/tokens.css" is cross-origin; its rules were not collected';
  const logging = (subject: string, severity: 'error' | 'warn', ...messages: readonly string[]): ObservationRecord => ({
    ...observed(subject, 'unchanged'),
    diagnostics: messages.map((message) => ({ severity, code: 'unreadable-stylesheet', message })),
  });

  it('is named above the fold with its messages, and counted by the heading', () => {
    const report = reportOf([logging('story:a', 'error', sheet, 'the page threw')]);
    const body = render(report);

    expect(exitFor(report)).toBe(EXIT_REVIEW);
    expect(body).toContain('## Visual variance in project `shop` — 1 subject(s) logged an error\n');
    expect(body.slice(0, body.indexOf('<details>'))).toContain(`- \`${sheet}; the page threw\` — 1 subject: \`story:a\``);
  });

  it('shares one line with every subject that logged the same, and says how many it does not name', () => {
    const body = render(reportOf(['a', 'b', 'c', 'd', 'e'].map((id) => logging(`story:${id}`, 'error', sheet))));

    expect(body).toContain(`- \`${sheet}\` — 5 subject(s): \`story:a\`, \`story:b\`, \`story:c\` and 2 other subject(s) not listed`);
  });

  it('is counted beside a NEW one, over a heading that does not say there is nothing left to do', () => {
    expect(render(reportOf([observed('story:a', 'new'), logging('story:b', 'error', sheet)]))).toContain(
      '## Visual variance in project `shop` — 1 subject(s) logged an error, 1 subject(s) NEW\n',
    );
  });

  it('is left out when it logged a warning only, as the exit code leaves it out', () => {
    const report = reportOf([observed('story:a', 'new'), logging('story:b', 'warn', sheet)]);

    expect(exitFor(report)).toBe(EXIT_CLEAN);
    expect(render(report)).toBe(render(reportOf([observed('story:a', 'new'), observed('story:b', 'unchanged')])));
  });
});

describe('the step that accepts, where a pull request keeps its own accepts', () => {
  const failed: NotObserved = { subject: 'story:b', kind: 'failed', because: 'it never became ready' };
  const bodyOver = (subject: ObservationRecord, into: 'baseline' | 'pull-request'): string =>
    renderComment({ project: 'shop', report: reportOf([{ ...subject, images: { after: 'a.after.png' } }], [failed]), toAccept: 'tick the box', into });

  it.each([
    ['a rule settled', observed('story:a', 'ignored')],
    ['only the base re-stamps', { ...observed('story:a', 'unchanged'), signals: { document: 'unchanged', snapshot: 'unrecorded' } } as const],
  ])('is not offered over a subject %s, where it would record nothing', (_, subject) => {
    expect(bodyOver(subject, 'baseline')).toContain('To accept: tick the box');
    expect(bodyOver(subject, 'pull-request')).not.toContain('To accept');
  });

  it('is offered over a changed subject', () => {
    expect(bodyOver(observed('story:a', 'changed'), 'pull-request')).toContain('To accept: tick the box');
  });
});
