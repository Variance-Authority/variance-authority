import { describe, expect, it } from 'vitest';
import { handover, lapsed, verdict } from './agent-label.mjs';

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

  describe('and whether `agent:done` goes on', () => {
    const judged = [...finished, check('alignment', NEVER, 'pass')];
    const WROTE = '2026-12-11T05:43:00Z';
    const at = (when: string) => Date.parse(when);

    it('does on a green head with the verdict on it, however lately CodeRabbit wrote', () => {
      expect(handover(labelled, judged, { alignment: 'passed', wrote: '2026-12-11T06:10:30Z' }, at('2026-12-11T06:11:00Z'))).toEqual({
        done: true,
        reason: "#7: every check but 'site' passed.",
      });
    });

    it('does not on a red one, and names what failed', () => {
      const red = [...finished, check('alignment', NEVER, 'fail')];
      expect(handover(labelled, red, { wrote: WROTE }, at('2026-12-11T06:11:00Z'))).toEqual({ done: false, reason: '#7: alignment did not pass.' });
    });

    it('does not over a failed verdict newer than the status on the head', () => {
      expect(handover(labelled, judged, { alignment: 'failed', wrote: WROTE }, at('2026-12-11T07:00:00Z')).done).toBe(false);
    });

    it('does not over a failed verdict whose status was never posted', () => {
      const { done, reason } = handover(labelled, finished, { alignment: 'failed', wrote: WROTE }, at('2026-12-11T07:00:00Z'));
      expect({ done, reason }).toEqual({ done: false, reason: "#7: CodeRabbit's Alignment verdict is failed." });
    });

    it('does not while the verdict is still due, counted from what CodeRabbit last wrote', () => {
      const { done, reason } = handover(labelled, finished, { wrote: '2026-12-11T06:08:00Z' }, at('2026-12-11T06:12:00Z'));
      expect(done).toBe(false);
      expect(reason).toContain('run this again after 2026-12-11T06:13:00.000Z');
    });

    it('does on a head the verdict never came to, and says to name it', () => {
      const { done, reason } = handover(labelled, finished, { wrote: '2026-12-11T06:08:00Z' }, at('2026-12-11T06:14:00Z'));
      expect(done).toBe(true);
      expect(reason).toContain("the Alignment gate gave no verdict: report it as missing, never as skipped");
    });

    it('does not where a push landed between the checks it read and the verdict', () => {
      const moved = { ...labelled, headRefOid: 'older' };
      expect(handover(moved, judged, { head: 'newer', alignment: 'passed', wrote: WROTE }, at('2026-12-11T06:11:00Z'))).toEqual({
        done: false,
        reason: '#7: a push landed while this was read: run it again once its checks finish.',
      });
    });

    it('does not on a draft', () => {
      expect(handover({ ...labelled, isDraft: true }, judged, { alignment: 'passed', wrote: WROTE }, at('2026-12-11T06:11:00Z')).done).toBe(false);
    });
  });

  describe('and whether `agent:done` comes off', () => {
    const over = pull([], { labels: ['agent:done'] });

    it('does when a check fails after the handover, CodeRabbit\'s Alignment among them', () => {
      expect(lapsed(over, [...finished, check('alignment', NEVER, 'fail')])).toEqual({
        release: true,
        reason: "#7: alignment did not pass: 'agent:done' comes off.",
      });
    });

    it('does not for `site`, nor while a check runs', () => {
      expect(lapsed(over, [...finished, check('site', '2026-12-11T06:20:00Z', 'fail'), check('suite', null)]).release).toBe(false);
    });

    it('leaves a merged pull request alone', () => {
      const merged = pull([], { labels: ['agent:done'], state: 'MERGED' });
      expect(lapsed(merged, [check('alignment', NEVER, 'fail')]).release).toBe(false);
    });
  });
});
