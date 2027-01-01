#!/usr/bin/env node
//
// A tick in the docket accepts, in the name of whoever ticked it.
//
// A tick arrives as `issue_comment`, on the default branch: outside the pull
// request's cache scope, and on no check of its head. So the job it starts
// accepts nothing. `answer` decides whether the tick counts, replaces the box
// with a record of who ticked it, and reruns the job that wrote the box. A rerun
// replays its event with no inputs, so the record is the one thing that reaches
// it, and `read` finds it there and tells the action to accept.
//
// A tick that does not count is logged and writes nothing. No SDK and no
// dependency, for the reason `post-comment.mjs` gives.
//
// Usage:
//   node tick.mjs answer
//   node tick.mjs read --marker <string>

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { forge, PER_PAGE } from '../forge.mjs';
import { BOX, box, boxIn } from './box.mjs';
import { signOffBots } from './sign-off.mjs';

/** Seconds between two looks at a run still going. */
const POLL_SECONDS = Number(process.env.VARIANCE_TICK_POLL_SECONDS ?? 15);

const WRITERS = new Set(['admin', 'write']);
const RECORD = /<!-- variance-accepted by=([A-Za-z0-9_-]+(?:\[bot\])?) head=([0-9a-f]{40}) run=(\d+) attempt=(\d+) -->/;

const record = (by, head, run, attempt) =>
  `Accepted by ${by} on \`${head.slice(0, 7)}\`; the check is running again. <!-- variance-accepted by=${by} head=${head} run=${run} attempt=${attempt} -->`;

const note = (message) => console.log(`variance: ${message}`);
const warn = (message) => console.log(`::warning::variance: ${message}`);

function fail(message) {
  console.log(`::error::variance: ${message}`);
  process.exit(2);
}

const { request, graphql, commentPages } = forge();

const event = () => JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));

/**
 * Why this event is not the box of a bot's comment being ticked, if it is not.
 *
 * Only somebody with write access can edit a bot's comment, and GitHub keeps who
 * did in its edit history, but `answer` still asks whether they may accept: the
 * author's type is all this event proves.
 */
function notATick({ action, changes, comment, issue }) {
  if (action !== 'edited' || !issue?.pull_request) return 'not an edit on a pull request';
  if (comment?.user?.type !== 'Bot') return 'not a comment a bot wrote';
  const before = boxIn(changes?.body?.from);
  const after = boxIn(comment.body);
  if (!before || !after || before.head !== after.head || before.job !== after.job) return 'no box changed';
  if (before.ticked || !after.ticked) return 'the box did not go from unticked to ticked';
  return undefined;
}

async function currentHead(number, head) {
  const pull = await request('GET', `pulls/${number}`);
  return pull.state === 'open' && pull.head.sha === head;
}

/** The run once it has stopped, since a rerun is refused while it goes. The job's `timeout-minutes` bounds this. */
async function finished(run) {
  let state = await request('GET', `actions/runs/${run}`);
  while (state.status !== 'completed') {
    note(`waiting for run ${run} to finish.`);
    await sleep(POLL_SECONDS * 1000);
    state = await request('GET', `actions/runs/${run}`);
  }
  return state;
}

/** The job called `name` in the run's latest attempt, which lists every job in the run. */
async function latestJob(run, name) {
  for (let page = 1; ; page += 1) {
    const { jobs } = await request('GET', `actions/runs/${run}/jobs?per_page=${PER_PAGE}&page=${page}`);
    const found = jobs.find((candidate) => candidate.name === name);
    if (found || jobs.length < PER_PAGE) return found;
  }
}

/**
 * Why `sender` may not accept, if they may not. A person needs write access; a bot
 * needs the project to name it, since an app that can edit a comment was given
 * that for its own work and not for this.
 */
async function mayNot({ login, type }) {
  if (type === 'Bot') {
    if ((await signOffBots(graphql)).includes(login)) return undefined;
    return `@${login} is a bot that \`signOff\` in the default branch's variance.config.json does not name`;
  }
  const { permission } = await request('GET', `collaborators/${login}/permission`);
  return WRITERS.has(permission) ? undefined : `@${login} has ${permission} access, not write`;
}

async function answer() {
  const payload = event();
  const reason = notATick(payload);
  if (reason) return note(`nothing to accept: ${reason}.`);

  const by = payload.sender.login;
  const number = payload.issue.number;
  const { head, job } = boxIn(payload.comment.body);
  const stale = `the box belongs to ${head.slice(0, 7)}, and the pull request has moved on or closed; nothing accepted.`;

  if (!(await currentHead(number, head))) return note(stale);
  const refused = await mayNot(payload.sender);
  if (refused) return note(`${refused}; nothing accepted.`);

  const { run_id: run, name } = await request('GET', `actions/jobs/${job}`);
  for (;;) {
    const state = await finished(run);
    if (!(await currentHead(number, head))) return note(stale);
    const comment = await request('GET', `issues/comments/${payload.comment.id}`);
    const still = boxIn(comment.body);
    if (!still?.ticked || still.head !== head || still.job !== job) return note('the box is no longer ticked; nothing accepted.');

    // A job has a new id in each attempt, and a second box in this run may have
    // started one since this box was written.
    const latest = await latestJob(run, name);
    if (!latest) throw new Error(`run ${run} has no job ${name} to rerun`);

    await request('PATCH', `issues/comments/${comment.id}`, {
      body: comment.body.replace(BOX, record(by, head, run, state.run_attempt)),
    });
    try {
      await request('POST', `actions/jobs/${latest.id}/rerun`);
      console.log(`::notice::variance: accepted by @${by} on ${head.slice(0, 7)}; run ${run} is running again.`);
      return undefined;
    } catch (error) {
      // The record names an attempt that will not follow it, and says something
      // that did not happen. A run going again is another box's rerun, won first.
      await request('PATCH', `issues/comments/${comment.id}`, { body: comment.body });
      if ((await request('GET', `actions/runs/${run}`)).status === 'completed') throw error;
    }
  }
}

/**
 * Who ticked for the attempt before this one, in the comment carrying `marker`.
 *
 * Only that attempt's record counts, so re-running a job by hand accepts nothing,
 * and only a bot's comment, since anybody can paste a record into their own.
 */
async function tickedBy(number, head, marker) {
  const run = process.env.GITHUB_RUN_ID;
  const attempt = String(Number(process.env.GITHUB_RUN_ATTEMPT) - 1);
  for await (const comments of commentPages(number)) {
    for (const comment of comments) {
      if (comment.user?.type !== 'Bot' || !comment.body?.includes(marker)) continue;
      const found = RECORD.exec(comment.body);
      if (found && found[2] === head && found[3] === run && found[4] === attempt) return found[1];
    }
  }
  return undefined;
}

const WORKFLOWS = `query ($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    head: object(expression: "HEAD") { oid }
    object(expression: "HEAD:.github/workflows") {
      ... on Tree { entries { name object { ... on Blob { text } } } }
    }
  }
}`;

const UNANSWERED =
  'When this check ran, the default branch had no workflow that listens for the tick. ' +
  'Ticking the box does nothing until one is merged: ' +
  '[add `variance-tick.yml`](https://variance-authority.dev/docs/placement#the-whole-job).';

/**
 * Whether no workflow on the default branch, the one GitHub runs a tick from,
 * listens to a comment.
 *
 * A workflow that names `issue_comment` counts as listening, whatever it does,
 * since it may answer through a workflow it calls. So does one whose text GitHub
 * does not give. A query that fails throws, and so does a token that sees no
 * commit there: not knowing is not an absence.
 */
async function nobodyListens() {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split('/');
  const { data, errors } = await graphql(WORKFLOWS, { owner, name });
  if (errors || !data.repository.head) throw new Error(`GitHub answered ${JSON.stringify(errors ?? data)}`);
  const files = (data.repository.object?.entries ?? []).filter((entry) => /\.ya?ml$/.test(entry.name));
  return files.every((file) => file.object?.text?.includes('issue_comment') === false);
}

/** The box for `job` on `head`, and under it a sentence when nothing would answer a tick. */
async function offer(head, job) {
  const line = box(head, job);
  try {
    return (await nobodyListens()) ? `${line}\n\n${UNANSWERED}` : line;
  } catch (error) {
    note(`could not read the default branch's workflows, so the box does not say whether one answers it: ${error.message}`);
    return line;
  }
}

/**
 * The commit this job checked out, `undefined` when git cannot say. A store the
 * cache keeps needs no git, so its job may run in a container where git does not
 * trust the checkout, or has none. A store in git fails at its commit there.
 */
function checkedOut() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return undefined;
  }
}

async function read() {
  const flag = process.argv.indexOf('--marker');
  const marker = flag < 0 ? undefined : process.argv[flag + 1];
  if (!marker) fail('tick.mjs read needs --marker.');

  const { pull_request: pull } = event();
  const job = process.env.VARIANCE_TICK_JOB;
  const output = (key, value) => appendFileSync(process.env.GITHUB_OUTPUT, `${key}<<__variance__\n${value}\n__variance__\n`);
  if (job) output('box', await offer(pull.head.sha, job));
  if (Number(process.env.GITHUB_RUN_ATTEMPT) < 2) return;

  try {
    const by = await tickedBy(pull.number, pull.head.sha, marker);
    if (!by) return;
    // The images accepted here are the ones this checkout renders. By default it
    // is the merge the run tests, which a rerun keeps. A branch checked out by its
    // name is at its newest commit, and nobody ticked that one.
    const at = checkedOut();
    if (at === undefined) {
      note('git could not name the commit this job checked out, so it was not compared with the one that was ticked.');
    } else if (at !== pull.head.sha && at !== process.env.GITHUB_SHA) {
      return note(`the box belongs to ${pull.head.sha.slice(0, 7)}, and this job checked out ${at.slice(0, 7)}; nothing accepted.`);
    }
    output('accept', 'true');
    output('by', by);
    output('intent', `${pull.title} — accepted: ticked by @${by}`);
    console.log(`::notice::variance: accepting: ticked by @${by}`);
  } catch (error) {
    warn(`could not read the docket, so this run only compares: ${error.message}`);
  }
}

const command = process.argv[2];
if (command === 'answer') await answer().catch((error) => fail(`the tick was not answered: ${error.message}`));
else if (command === 'read') await read();
else fail(`tick.mjs takes answer or read, not ${command}.`);
