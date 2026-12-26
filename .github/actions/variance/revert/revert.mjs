#!/usr/bin/env node
//
// A merge that broke the main branch comes with the pull request that reverts it.
//
// `variance culprit` has already run the failed tests on both sides of the merge
// it names. That takes minutes, and merges and people do not wait for it, so
// everything here is read once the search has ended, and never before: whether
// the branch passes again, whether the revert exists, and what the revert lands on.
//
// The branch is named after the merge, and GitHub finds a pull request by its
// branch after the branch is gone. So a second red run finds the first one's
// revert, and a revert that a person closed is never opened again. Two jobs of
// one run can name the same merge at once: GitHub takes one pull request of a
// branch, and the job that comes second finds the first one's.
//
// Nothing is merged, approved or skipped here. Every merge that gets no revert
// has its reason in the log and in the job's summary. No SDK and no dependency,
// for the reason `post-comment.mjs` gives.
//
// Usage:
//   node revert.mjs <file that holds what `culprit --format json` printed>

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { forge } from '../forge.mjs';

const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_STEP_SUMMARY, RUNNER_TEMP } = process.env;
const { GITHUB_REF_NAME: branch, GITHUB_EVENT_NAME: event, GITHUB_RUN_ID, GITHUB_RUN_NUMBER, GITHUB_WORKFLOW_REF } = process.env;
const OWN_TOKEN = process.env.OWN_TOKEN === 'true';
const APPROVAL =
  "Its checks start once somebody with write access approves them, because the workflow's own token opened it.";

const say = (message) => {
  console.log(`variance: ${message}`);
  appendFileSync(GITHUB_STEP_SUMMARY, `${message}\n\n`);
};

function fail(message) {
  console.log(`::error::variance: ${message}`);
  process.exit(2);
}

const refused = (method, url, status) =>
  fail(
    `${method} ${url} was refused: ${status}. The token needs \`actions: read\`, \`contents: write\` and ` +
      "`pull-requests: write`. The workflow's own token also needs the repository setting " +
      '"Allow GitHub Actions to create and approve pull requests".',
  );
const { request } = forge({ fail, refused });
/** The same request, thrown when GitHub does not take it, for a caller that asks why. */
const { request: attempt } = forge({ refused });

const basic = Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString('base64');
console.log(`::add-mask::${basic}`);
const header = `http.${GITHUB_SERVER_URL}/.extraheader`;
const env = {
  ...process.env,
  // The empty value drops the header `actions/checkout` left for its own token: git sends every one it finds.
  GIT_CONFIG_COUNT: '4',
  GIT_CONFIG_KEY_0: header,
  GIT_CONFIG_VALUE_0: '',
  GIT_CONFIG_KEY_1: header,
  GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${basic}`,
  // The job's hooks and its signing key are for the commits of the job, and a hook would be handed the token.
  GIT_CONFIG_KEY_2: 'core.hooksPath',
  GIT_CONFIG_VALUE_2: '/dev/null',
  GIT_CONFIG_KEY_3: 'commit.gpgsign',
  GIT_CONFIG_VALUE_3: 'false',
};
const remote = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}.git`;

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();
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

/** What to say of the pull request from `head`, which reverts `short`, or undefined when there has been none. */
async function known(head, short) {
  const query = new URLSearchParams({ state: 'all', head: `${GITHUB_REPOSITORY.split('/')[0]}:${head}` });
  const [pull] = await request('GET', `pulls?${query}`);
  if (pull === undefined) return undefined;
  if (pull.merged_at !== null) return `${pull.html_url} already reverted ${short}.`;
  if (pull.state === 'open') return `${pull.html_url} already reverts ${short}, and waits for a person.`;
  return `${pull.html_url} was the revert of ${short}, and it was closed. It is not opened again.`;
}

/** How git and GitHub write a revert: its title, or the line under it, which a squash merge may drop. */
const REVERT = /^\s*Revert "|^(?:This reverts commit [0-9a-f]{7,}|Reverts \S*#\d+)/m;

/** Why a person has to decide on `merge`, or undefined when its revert can be opened. */
function held(merge, short) {
  const landed = git(['log', '--no-merges', '--format=%B%x00', `${merge}^1..${merge}`]).split('\0').filter((text) => text.trim() !== '');
  if (landed.length > 0 && landed.every((text) => REVERT.test(text))) {
    return `${short} is itself a revert, and undoing it brings back what it took out.`;
  }
  const [tag] = git(['tag', '--contains', merge, '--sort=creatordate']).split('\n');
  return tag === '' ? undefined : `${short} is in ${tag}, so a revert on \`${branch}\` does not undo it for whoever has that release.`;
}

/** Commits the revert of `merge` on the branch's tip in `tree`. Answers why it could not, or undefined. */
function committed(merge, short, tree) {
  const parents = git(['rev-list', '--parents', '-n', '1', merge]).split(' ').length - 1;
  const { status, stderr } = spawnSync(
    'git',
    [
      '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      'revert', '--no-edit', ...(parents > 1 ? ['-m', '1'] : []), merge,
    ],
    { cwd: tree, env, encoding: 'utf8' },
  );
  if (status === 0) return undefined;
  const conflicts = git(['diff', '--name-only', '--diff-filter=U'], tree).split('\n').join(', ');
  if (conflicts !== '') return `The revert of ${short} conflicts with later work in ${conflicts}.`;
  if (git(['status', '--porcelain', '--untracked-files=no'], tree) === '') return `\`${branch}\` no longer holds what ${short} changed.`;
  return fail(`git revert ${short} failed: ${stderr}`);
}

async function revert({ commit: merge, text }) {
  const short = merge.slice(0, 12);
  const head = `variance/revert-${merge}`;
  const before = await known(head, short);
  if (before !== undefined) return say(before);

  git(['fetch', '--quiet', remote, `+refs/heads/${branch}:refs/variance/tip`, '+refs/tags/*:refs/tags/*']);
  const why = held(merge, short);
  if (why !== undefined) return say(`${why} No revert was opened: a person has to decide.`);

  const tree = mkdtempSync(join(RUNNER_TEMP, 'variance-revert-'));
  let title;
  try {
    git(['worktree', 'add', '--quiet', '--detach', tree, 'refs/variance/tip']);
    const stopped = committed(merge, short, tree);
    if (stopped !== undefined) return say(`${stopped} No revert was opened: a person has to decide.`);
    title = git(['log', '-1', '--format=%s'], tree);
    // The branch is there without a pull request when GitHub refused to open one the last time.
    git(['push', '--quiet', '--force', remote, `HEAD:refs/heads/${head}`], tree);
  } finally {
    rmSync(tree, { recursive: true, force: true });
    git(['worktree', 'prune']);
  }

  const body = [
    `[This run](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}) of \`${branch}\` failed. The failed tests were run with this merge and without it:`,
    text.trimEnd().replaceAll(/^/gm, '    '),
    `Merge this pull request to take the change out of \`${branch}\`. Close it to keep the change: it will not be opened again.`,
    ...(OWN_TOKEN ? [APPROVAL] : []),
    `This reverts commit ${merge}.`,
  ].join('\n\n');
  let url;
  try {
    ({ html_url: url } = await attempt('POST', 'pulls', { title, head, base: branch, body }));
  } catch (error) {
    return say((await known(head, short)) ?? fail(error.message));
  }
  say(`${url} reverts ${short}, and waits for a person.${OWN_TOKEN ? ` ${APPROVAL}` : ''}`);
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
  for (const merge of merges) await revert(merge);
  if (verdicts.some(({ kind }) => kind === 'undecided')) say('`variance culprit` could not decide every failure, so a person has to look at the ones it lists as undecided.');
  else if (merges.length === 0) say(`No merge broke \`${branch}\`, so nothing is reverted.`);
}
