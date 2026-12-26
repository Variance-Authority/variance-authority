#!/usr/bin/env node
//
// A merge that broke the main branch comes with the pull request that reverts it,
// and one revert is open at a time, because merging it changes what the next run
// shows. GitHub makes the revert. Nothing is merged, approved or skipped here.
//
// The search takes minutes, and merges and people do not wait for it, so everything
// here is read once `variance culprit` has answered, and never before.
//
// Usage:
//   node revert.mjs <file that holds what `culprit --format json` printed>

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { forge, PER_PAGE } from '../forge.mjs';
import { body, conflict, isRevert, revertBranch, stopped } from './decision.mjs';

const { GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_STEP_SUMMARY } = process.env;
const { GITHUB_REF_NAME: branch, GITHUB_EVENT_NAME: event, GITHUB_RUN_ID, GITHUB_RUN_NUMBER, GITHUB_WORKFLOW_REF } = process.env;
const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
const waits =
  process.env.OWN_TOKEN === 'true'
    ? "Its checks start once somebody with write access approves them, because the workflow's own token opened it."
    : undefined;

const say = (message) => {
  console.log(`variance: ${message}`);
  appendFileSync(GITHUB_STEP_SUMMARY, `${message}\n\n`);
};

function fail(message) {
  console.log(`::error::variance: ${message}`);
  process.exit(2);
}

const refused = (method, url, why) =>
  fail(
    `${method} ${url} was refused: ${why}. The token needs \`actions: read\`, \`contents: write\` and ` +
      "`pull-requests: write`. The workflow's own token also needs the repository setting " +
      '"Allow GitHub Actions to create and approve pull requests".',
  );
const { request, graphql } = forge({ fail, refused });

function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trim();
  } catch (error) {
    return fail(`git ${args[0]} failed: ${error.stderr || error.message}`);
  }
}

/** Whether the workflow has passed on the branch since this run started. */
async function passesAgain() {
  const [, workflow] = /\.github\/workflows\/([^@]+)@/.exec(GITHUB_WORKFLOW_REF);
  const query = new URLSearchParams({ branch, event, status: 'success', per_page: '1' });
  const { workflow_runs: [latest] } = await request('GET', `actions/workflows/${workflow}/runs?${query}`);
  return latest !== undefined && latest.run_number > Number(GITHUB_RUN_NUMBER);
}

/** The pull request that merged `merge` into the branch. A commit can be in others, merged elsewhere. */
async function mergedBy(merge) {
  const pulls = await request('GET', `commits/${merge}/pulls`);
  return pulls.find(({ merged_at, base }) => merged_at !== null && base.ref === branch);
}

/** Every pull request that reverts `pull`, open or not. GitHub finds one by its branch after the branch is gone. */
const revertsOf = (pull) =>
  request('GET', `pulls?${new URLSearchParams({ state: 'all', head: `${GITHUB_REPOSITORY.split('/')[0]}:${revertBranch(pull)}` })}`);

/** The address of an open pull request that reverts any merge, or undefined. */
async function openRevert() {
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({ state: 'open', base: branch, per_page: String(PER_PAGE), page: String(page) });
    const pulls = await request('GET', `pulls?${query}`);
    const found = pulls.find(isRevert(GITHUB_REPOSITORY));
    if (found !== undefined || pulls.length < PER_PAGE) return found?.html_url;
  }
}

const REVERT_PULL_REQUEST = `mutation ($id: ID!, $body: String!) {
  revertPullRequest(input: { pullRequestId: $id, body: $body }) { revertPullRequest { url } }
}`;

/** Asks GitHub for the revert of one merge unless something stops it. Answers the address of the revert that is open after it. */
async function revert({ commit: merge, text }, open) {
  const short = merge.slice(0, 12);
  const pull = await mergedBy(merge);
  const reverts = pull === undefined ? [] : await revertsOf(pull);
  const [tag] = git('tag', '--contains', merge, '--sort=creatordate').split('\n');
  const why = stopped({ short, branch, pull, reverts, open, tag: tag || undefined });
  if (why !== undefined) {
    say(why);
    return open;
  }

  const { data, errors } = await graphql(REVERT_PULL_REQUEST, { id: pull.node_id, body: body({ run, branch, pull, merge, text, waits }) });
  if (errors !== undefined) {
    const message = errors.map((error) => error.message).join('; ');
    say(conflict(message, short) ?? refused('The revert of', pull.html_url, message));
    return open;
  }
  const { url } = data.revertPullRequest.revertPullRequest;
  say(`${url} reverts ${short}, and waits for a person.${waits === undefined ? '' : ` ${waits}`}`);
  return url;
}

function answer() {
  try {
    return JSON.parse(readFileSync(process.argv[2], 'utf8'));
  } catch {
    return fail('`variance culprit` gave no answer that can be read, so nothing is known about the break. What it printed is above.');
  }
}

const { verdicts, ran } = answer();
const report = [...verdicts.map(({ text }) => text), ran].map((text) => text.trimEnd()).join('\n\n');
console.log(report);
appendFileSync(GITHUB_STEP_SUMMARY, `\`\`\`\n${report}\n\`\`\`\n\n`);

const merges = verdicts.filter(({ kind }) => kind === 'commit');
if (await passesAgain()) {
  say(`\`${branch}\` passes again, so nothing is reverted.`);
} else {
  if (merges.length > 0) git('fetch', '--quiet', '--force', 'origin', 'refs/tags/*:refs/tags/*');
  let open = merges.length > 0 ? await openRevert() : undefined;
  for (const merge of merges) open = await revert(merge, open);
  if (verdicts.some(({ kind }) => kind === 'undecided')) say('`variance culprit` could not decide every failure, so a person has to look at the ones it lists as undecided.');
  else if (merges.length === 0) say(`No merge broke \`${branch}\`, so nothing is reverted.`);
}
