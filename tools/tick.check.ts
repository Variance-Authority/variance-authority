import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderComment } from '@variance-authority/cli';
import { describe, expect, it } from 'vitest';
import { box, checkedOut, docket, edited, github, HEAD, JOB, MARKER, OLD, rerun, RUN, tick } from './tick.fake.js';

/**
 * A tick in the docket accepts in the name of whoever ticked it.
 *
 * A tick arrives as `issue_comment`, on the default branch, outside the pull
 * request's cache scope and its check. So the tick job only decides, and hands
 * over: it leaves a record in the comment and reruns the job that wrote the box.
 * The rerun is the pull request's own run, replayed, and the record is the one
 * thing that reaches it.
 *
 * Driven as the runner drives it, a process against a GitHub API, here a local
 * one holding one pull request, one comment and one run.
 */

describe('a tick', () => {
  it('leaves a record naming the person and reruns the job that wrote the box', async () => {
    const repo = await github({ attempt: 2 });

    const { code, out } = await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(code).toBe(0);
    expect(out).toContain('accepted by @ana');
    expect(repo.comment.body).toContain('Accepted by ana');
    expect(repo.comment.body).toContain(`<!-- variance-accepted by=ana head=${HEAD} run=${RUN} attempt=2 -->`);
    expect(repo.comment.body).not.toContain('variance-tick');
    expect(repo.calls).toContain(rerun);
  });

  it('counts for somebody the API calls an admin', async () => {
    const repo = await github({ permission: 'admin' });

    await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(repo.calls).toContain(rerun);
  });

  it('waits for the run to finish, because a rerun is refused while it goes', async () => {
    const repo = await github({ statuses: ['in_progress', 'in_progress', 'completed'] });

    await tick(repo, ['answer'], edited(repo, docket(' ')));

    const asked = repo.calls.filter((call) => call === `GET /repos/o/r/actions/runs/${RUN}`);
    expect(asked).toHaveLength(3);
    expect(repo.calls.indexOf(rerun)).toBeGreaterThan(repo.calls.lastIndexOf(asked[0]!));
  });

  it('reruns nothing when the box was unticked during that wait', async () => {
    const repo = await github({ statuses: ['in_progress', 'completed'] });
    const event = edited(repo, docket(' '));
    repo.comment = { ...repo.comment, body: docket(' ') };

    const { out } = await tick(repo, ['answer'], event);

    expect(out).toContain('no longer ticked');
    expect(repo.calls).not.toContain(rerun);
  });

  it('reruns the job as the run knows it now, after another box in that run started a new attempt', async () => {
    const repo = await github({ attempt: 2, latestJob: 66 });

    const { code } = await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(code).toBe(0);
    expect(repo.calls).toContain('POST /repos/o/r/actions/jobs/66/rerun');
  });

  it('finds the job past the first page of a crowded run', async () => {
    const repo = await github({ crowded: true });

    const { code } = await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(code).toBe(0);
    expect(repo.calls).toContain(rerun);
  });

  it('accepts nothing on a push that landed during that wait', async () => {
    const repo = await github({ pushed: OLD });

    await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(repo.calls).not.toContain(rerun);
    expect(repo.calls.filter((call) => call.startsWith('PATCH'))).toEqual([]);
  });

  it('keeps a login with an underscore, which a managed account has', async () => {
    const repo = await github();

    await tick(repo, ['answer'], edited(repo, docket(' '), { login: 'ana_acme', type: 'User' }));
    const { outputs } = await tick(repo, ['read', '--marker', MARKER], {
      pull_request: { number: 7, title: 'Move a button', head: { sha: HEAD } },
    }, { GITHUB_RUN_ID: String(RUN), GITHUB_RUN_ATTEMPT: '2', VARIANCE_TICK_JOB: '56' });

    expect(outputs).toContain('ticked by @ana_acme');
  });

  it('accepts nothing for somebody without write access, and says why', async () => {
    for (const permission of ['read', 'triage', 'none']) {
      const repo = await github({ permission });

      const { code, out } = await tick(repo, ['answer'], edited(repo, docket(' '), { login: 'eve', type: 'User' }));

      expect(code).toBe(0);
      expect(out).toContain('@eve');
      expect(out).toContain(permission);
      expect(repo.calls).not.toContain(rerun);
      expect(repo.calls.filter((call) => call.startsWith('PATCH'))).toEqual([]);
    }
  });

  it('counts only a box going from unticked to ticked', async () => {
    const unticking = await github({ comment: { id: 9, body: docket(' '), user: { type: 'Bot' } } });
    await tick(unticking, ['answer'], edited(unticking, docket('x')));
    expect(unticking.calls).toEqual([]);

    const leftAlone = await github();
    await tick(leftAlone, ['answer'], edited(leftAlone, docket('x').replace('tick the box', 'a word')));
    expect(leftAlone.calls).toEqual([]);

    const noBox = await github();
    await tick(noBox, ['answer'], edited(noBox, `${MARKER}\n`));
    expect(noBox.calls).toEqual([]);
  });

  it('counts only on a comment a bot wrote', async () => {
    const spoofed = await github({ comment: { id: 9, body: docket('x'), user: { type: 'User' } } });
    await tick(spoofed, ['answer'], edited(spoofed, docket(' ')));
    expect(spoofed.calls).toEqual([]);
  });

  it('accepts nothing against a head the pull request has left', async () => {
    const repo = await github({ comment: { id: 9, body: docket('x', OLD), user: { type: 'Bot' } } });

    const { out } = await tick(repo, ['answer'], edited(repo, docket(' ', OLD)));

    expect(out).toContain(OLD.slice(0, 7));
    expect(repo.calls).not.toContain(rerun);
  });
});

describe('a tick on a pull request already closed', () => {
  it('accepts nothing, though the head has not moved', async () => {
    const repo = await github({ state: 'closed' });

    await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(repo.calls).not.toContain(rerun);
    expect(repo.comment.body).not.toContain('Accepted by');
  });
});

describe('a tick that loses the race for the rerun', () => {
  it('waits for the rerun that beat it, and writes the attempt it really follows', async () => {
    // Two rows' dockets ticked at once: both find the run finished, and one rerun wins.
    const repo = await github({ statuses: ['completed', 'in_progress', 'completed'], refusals: 1 });

    await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(repo.calls.filter((call) => call === rerun)).toHaveLength(2);
    expect(repo.comment.body).toContain('variance-accepted by=ana');
  });

  it('puts the box back when the rerun is refused for good, so the comment claims nothing', async () => {
    const repo = await github({ refusals: 1 });

    const { code } = await tick(repo, ['answer'], edited(repo, docket(' ')));

    expect(code).toBe(2);
    expect(repo.comment.body).toContain(box('x'));
    expect(repo.comment.body).not.toContain('Accepted by');
  });
});

describe('the run a tick restarted', () => {
  const pull = { pull_request: { number: 7, title: 'Move a button', head: { sha: HEAD } } };
  const record = (attempt: number, head = HEAD, run = RUN) =>
    `${MARKER}\n\nAccepted by ana on \`aaaaaaa\`. <!-- variance-accepted by=ana head=${head} run=${run} attempt=${attempt} -->\n`;
  const env = (attempt: number) => ({ GITHUB_RUN_ID: String(RUN), GITHUB_RUN_ATTEMPT: String(attempt), VARIANCE_TICK_JOB: '56' });
  const read = ['read', '--marker', MARKER];

  it('accepts on the record the attempt before it left, and names the person', async () => {
    const repo = await github({ comment: { id: 9, body: record(1), user: { type: 'Bot' } } });

    const { out, outputs } = await tick(repo, read, pull, env(2));

    expect(outputs).toContain('accept<<__variance__\ntrue\n');
    expect(outputs).toContain('intent<<__variance__\nMove a button — accepted: ticked by @ana\n');
    expect(outputs).toContain('by<<__variance__\nana\n');
    expect(out).toContain('accepting: ticked by @ana');
  });

  it('says so, rather than concluding there was no tick, when the comments outrun what it reads', async () => {
    const repo = await github({ endless: true });

    const { out, outputs } = await tick(repo, read, pull, env(2));

    expect(outputs).not.toContain('accept<<');
    expect(out).toContain('could not read the docket');
  });

  it('accepts nothing on a re-run with no record for the attempt before it', async () => {
    const repo = await github({ comment: { id: 9, body: record(1), user: { type: 'Bot' } } });

    expect((await tick(repo, read, pull, env(3))).outputs).not.toContain('accept<<');
  });

  it('accepts nothing on a record of another head, another run, or a comment no bot wrote', async () => {
    for (const comment of [
      { id: 9, body: record(1, OLD), user: { type: 'Bot' } },
      { id: 9, body: record(1, HEAD, 78), user: { type: 'Bot' } },
      { id: 9, body: record(1), user: { type: 'User' } },
    ]) {
      const repo = await github({ comment });

      expect((await tick(repo, read, pull, env(2))).outputs).not.toContain('accept<<');
    }
  });

  it('accepts nothing when the job checked out a commit that was not ticked', async () => {
    const repo = await github({ comment: { id: 9, body: record(1), user: { type: 'Bot' } } });

    // The branch was checked out by its name, and has a push that came after the tick.
    const { out, outputs } = await tick(repo, read, pull, { ...env(2), GITHUB_SHA: OLD });

    expect(outputs).not.toContain('accept<<');
    expect(out).toContain(`the box belongs to ${HEAD.slice(0, 7)}, and this job checked out ${checkedOut.slice(0, 7)}; nothing accepted.`);
  });

  it('accepts when git does not trust the checkout, as in a container job, and says the commit was not checked', async () => {
    const repo = await github({ comment: { id: 9, body: record(1), user: { type: 'Bot' } } });

    const untrusted = { GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GIT_CONFIG_NOSYSTEM: '1', HOME: join(tmpdir(), 'va-tick-no-home') };
    const { out, outputs } = await tick(repo, read, pull, { ...env(2), ...untrusted });
    expect(out).toContain('dubious ownership');
    expect(outputs).toContain('accept<<');
    expect(out).toContain('git could not name the commit this job checked out, so it was not compared with the one that was ticked.');
  });

  it('accepts when the job checked out the branch, on the commit that was ticked', async () => {
    const repo = await github({ comment: { id: 9, body: record(1, checkedOut), user: { type: 'Bot' } } });
    const onBranch = { pull_request: { ...pull.pull_request, head: { sha: checkedOut } } };

    expect((await tick(repo, read, onBranch, { ...env(2), GITHUB_SHA: OLD })).outputs).toContain('accept<<');
  });

  const offered = `box<<__variance__\n- [ ] Accept this change <!-- variance-tick head=${HEAD} job=56 -->\n`;

  it('asks GitHub one question on a first attempt, and offers a box bound to its head and job', async () => {
    const repo = await github();

    const { outputs } = await tick(repo, read, pull, env(1));

    expect(repo.calls).toEqual(['POST /graphql']);
    expect(outputs).toBe(`${offered}__variance__\n`);
  });

  it('says beside the box that no workflow on the default branch listens for the tick', async () => {
    const check = 'on: pull_request\n';
    for (const workflows of [null, {}, { 'variance.yml': check }, { 'variance.yml': check, 'notes.md': 'issue_comment' }]) {
      const repo = await github({ workflows });

      const { code, outputs } = await tick(repo, read, pull, env(1));

      expect(code).toBe(0);
      expect(outputs).toContain(`${offered}\nWhen this check ran, the default branch had no workflow`);
      expect(outputs).toContain('https://variance-authority.dev/docs/placement#the-whole-job');
    }
  });

  it('offers the box alone when any workflow listens to a comment, or GitHub does not say', async () => {
    const other = { 'bot.yaml': 'on: [issue_comment]\n' };
    for (const workflows of [other, { 'large.yml': null }, 'unreadable', 'refused', 'down'] as const) {
      const repo = await github({ workflows });

      const { code, outputs } = await tick(repo, read, pull, env(1));

      expect(code).toBe(0);
      expect(outputs).toBe(`${offered}__variance__\n`);
    }
  });

  it('offers no box when the job has no id to rerun', async () => {
    const repo = await github();

    const { outputs } = await tick(repo, read, pull, { ...env(1), VARIANCE_TICK_JOB: '' });

    expect(outputs).not.toContain('box<<');
  });

  it('writes a box that survives the docket and that the answer recognises, with the sentence under it', async () => {
    const repo = await github({ workflows: null });
    const { outputs } = await tick(repo, read, pull, { ...env(1), VARIANCE_TICK_JOB: String(JOB) });
    const offer = /^box<<__variance__\n([^]*?)\n__variance__$/m.exec(outputs)?.[1] ?? '';
    const before = renderComment({
      project: 'tribunal',
      toAccept: `tick the box below.\n\n${offer}`,
      report: {
        runVersion: 1,
        at: '2026-08-01T10:00:00.000Z',
        identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
        retention: 'durable',
        observations: [{ subject: 'story:a', verdict: 'changed', because: 'pixels differ', changedPixels: 9, regions: [], images: { after: 'a.png' } }],
        notObserved: [],
      },
    });

    expect(before).toContain('When this check ran, the default branch had no workflow');
    repo.comment.body = before.replace('- [ ]', '- [x]');
    await tick(repo, ['answer'], edited(repo, before));

    expect(repo.calls).toContain(rerun);
  });
});
