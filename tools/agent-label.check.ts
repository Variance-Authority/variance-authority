import { describe, expect, it } from 'vitest';
import { verdict } from './agent-label.mjs';

/**
 * `agent:debugging` says a session is working on a pull request. The session
 * that put it on is not there when the head's checks finish, so the label comes
 * off then by itself when they passed, unless a cycle put it on again after
 * they finished: that one read them and is still at work. A red head is what
 * does reach a session, so it keeps the label. The checks are `gh pr checks`'s,
 * sorted into its buckets.
 */
describe('whether `agent:debugging` comes off', () => {
  const NEVER = '0001-01-01T00:00:00Z';
  const check = (name: string, completedAt: string | null, bucket = completedAt ? 'pass' : 'pending') => ({
    name,
    bucket,
    completedAt: completedAt ?? NEVER,
  });
  const suite = (workflow: string | null, status = 'COMPLETED', running: string[] = []) => ({
    status,
    checkRuns: { nodes: running.map((name) => ({ name, status: 'IN_PROGRESS' })) },
    app: { slug: workflow ? 'github-actions' : 'coderabbitai' },
    workflowRun: workflow ? { workflow: { name: workflow } } : null,
  });
  const done = [suite('check'), suite('variance'), suite(null)];
  const pull = (labelled: string[], { labels = ['agent:debugging'], state = 'OPEN', suites = done } = {}) => ({
    number: 7,
    state,
    labels: { nodes: labels.map((name) => ({ name })) },
    timelineItems: { nodes: labelled.map((createdAt) => ({ createdAt, label: { name: 'agent:debugging' } })) },
    commits: { nodes: [{ commit: { checkSuites: { nodes: suites } } }] },
  });
  const labelled = pull(['2026-12-11T05:35:00Z']);
  const finished = [check('check', '2026-12-11T06:10:00Z'), check('CodeRabbit', '2026-12-11T05:40:00Z', 'skipping')];

  it('comes off once every check but `site` passed after the label went on', () => {
    expect(verdict(labelled, finished).release).toBe(true);
  });

  it('stays on a red head, which is what reaches a session', () => {
    expect(verdict(labelled, [...finished, check('suite', '2026-12-11T06:00:00Z', 'fail')]).reason).toBe(
      '#7: suite did not pass, which is what reaches a session: it stays.',
    );
  });

  it('stays on a head whose check was cancelled', () => {
    expect(verdict(labelled, [...finished, check('suite', '2026-12-11T06:00:00Z', 'cancel')]).release).toBe(false);
  });

  it('does not wait for `site`, nor for the workflow run that carries it', () => {
    const carrying = pull(['2026-12-11T05:35:00Z'], { suites: [suite('check'), suite('variance', 'IN_PROGRESS', ['site']), suite(null)] });
    expect(verdict(carrying, [...finished, check('site', null)]).release).toBe(true);
  });

  it('stays while a check is still running', () => {
    expect(verdict(labelled, [...finished, check('suite (unit 1/3)', null)]).reason).toBe('#7: suite (unit 1/3) still running: it stays.');
  });

  it('stays while a workflow run on the head has not finished, before its jobs have checks', () => {
    const early = pull(['2026-12-11T05:35:00Z'], { suites: [suite('check', 'IN_PROGRESS'), suite('variance'), suite(null)] });
    expect(verdict(early, finished).reason).toBe("#7: the 'check' workflow is still running: it stays.");
  });

  it('does not wait for an app that left its suite queued', () => {
    expect(verdict(pull(['2026-12-11T05:35:00Z'], { suites: [...done, suite(null, 'QUEUED')] }), finished).release).toBe(true);
  });

  it('stays when a cycle put it on again after the checks finished', () => {
    expect(verdict(pull(['2026-12-11T05:35:00Z', '2026-12-11T07:00:00Z']), finished).release).toBe(false);
  });

  it('stays on a head nothing but `site` has checked yet', () => {
    expect(verdict(labelled, [check('site', null)]).release).toBe(false);
    expect(verdict(labelled, []).release).toBe(false);
  });

  it('stays when its timeline holds no event putting the label on', () => {
    expect(verdict(pull([]), finished).release).toBe(false);
  });

  it('leaves a pull request without the label, or a closed one, alone', () => {
    expect(verdict(pull([], { labels: ['agent:done'] }), finished).release).toBe(false);
    expect(verdict(pull(['2026-12-11T05:35:00Z'], { state: 'MERGED' }), finished).release).toBe(false);
  });

  it('says why, with both times', () => {
    expect(verdict(labelled, finished).reason).toBe(
      "#7: every check but 'site' passed by 2026-12-11T06:10:00Z, after 'agent:debugging' went on at 2026-12-11T05:35:00Z: it comes off.",
    );
  });
});
