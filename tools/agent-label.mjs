/**
 * The labels that say whether an agent works on a pull request (outer loop,
 * "Labels"), held to its head's checks.
 *
 *   node tools/agent-label.mjs <n>…   takes a label off what no longer earns it; run by the workflows
 *
 * With `DRY_RUN` set it says what it would do and changes nothing.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { graph, labelledAt } from './github.mjs';

export const LABEL = 'agent:debugging';
export const DONE = 'agent:done';
/** Reports rather than gates, and is waited for by no watch and no handover. */
const UNWAITED = 'site';
/** `gh pr checks`'s buckets that leave nothing to fix; `pending`, `fail` and `cancel` keep the label. */
const PASSING = new Set(['pass', 'skipping']);

/**
 * How long after CodeRabbit last wrote or began its check its Alignment is still awaited. It
 * posts no verdict on some heads at all, and 95% of 157 it did post had landed
 * within 22 minutes.
 */
const VERDICT_DUE = 30 * 60_000;

const named = (checks) => checks.map((check) => check.name).join(', ');
const failing = (checks) => checks.filter((check) => check.bucket !== 'pending' && !PASSING.has(check.bucket));

/** What is still running on the head but `site`, or `undefined` once it has settled. */
const running = (pr, checks) => {
  const suites = pr.commits.nodes[0]?.commit.checkSuites.nodes ?? [];
  // A workflow run makes its jobs' checks as they start, so one whose later jobs wait on an earlier one has fewer checks than it will.
  // One whose only check still going is `site` has made all it will.
  const waiting = (suite) => suite.checkRuns.nodes.filter((run) => run.status !== 'COMPLETED').map((run) => run.name);
  const unfinished = suites.filter(
    (suite) =>
      suite.app?.slug === 'github-actions' &&
      suite.status !== 'COMPLETED' &&
      !(waiting(suite).length > 0 && waiting(suite).every((name) => name === UNWAITED)),
  );
  if (unfinished.length > 0) {
    const names = unfinished.map((suite) => `'${suite.workflowRun?.workflow.name}'`).join(', ');
    return `the ${names} workflow${unfinished.length > 1 ? 's are' : ' is'} still running`;
  }
  if (checks.length === 0) return `nothing but '${UNWAITED}' has checked its head yet`;
  const pending = checks.filter((check) => check.bucket === 'pending');
  return pending.length > 0 ? `${named(pending)} still running` : undefined;
};

/**
 * A file no Alignment verdict is waited for on: Markdown, a changeset included,
 * tests, the fixture folders, and TypeScript directly in `tools/`: the
 * repository's checks and their helpers, and the test suites' setup files and
 * replay harness. The TLA scripts import one of them too, `markdown.ts`, and
 * none is published or run by an adopter.
 */
const UNWAITED_FILE = /\.md$|\.test\.[^/]+$|^tools\/[^/]+\.ts$|(?:^|\/)(?:__fixtures__|fixtures)\//;
/** Where GitHub stops listing a pull request's files, so a list this long may be short. */
const LISTED = 3000;

/** Whether an Alignment verdict is waited for on a pull request, from its files as GitHub lists them: unless every one, by both names of a rename, is of a kind none is waited for on. */
export const awaitsAlignment = (files) =>
  files.length === 0 ||
  files.length >= LISTED ||
  files.some((file) => [file.filename, file.previous_filename ?? file.filename].some((name) => !UNWAITED_FILE.test(name)));

/** Whether `agent:done` may go on at `now`, and what is in the way when it may not. `head` is the commit the verdict was read for, and `alignment` the verdict in CodeRabbit's comment, which its status on the head can trail, `awaited` whether one is waited for, and `wrote` when CodeRabbit last wrote or began its check. */
export const handover = (pr, all, { head, alignment, awaited, wrote }, now) => {
  const checks = all.filter((check) => check.name !== UNWAITED);
  const say = (done, why) => ({ done, reason: `#${pr.number}: ${why}.` });
  if (pr.state !== 'OPEN' || pr.isDraft) return say(false, pr.isDraft ? 'it is a draft' : 'it is not open');
  if (pr.headRefOid !== head) return say(false, 'a push landed while this was read: run it again once its checks finish');
  const failed = failing(checks);
  if (failed.length > 0) return say(false, `${named(failed)} did not pass`);
  const unsettled = running(pr, checks);
  if (unsettled) return say(false, unsettled);
  const passed = `every check but '${UNWAITED}' passed`;
  if (alignment === 'passed') return say(true, passed);
  if (alignment) return say(false, `CodeRabbit's Alignment verdict is ${alignment}`);
  if (awaited === false) return say(true, `${passed}, and it changes only Markdown, tests, fixtures and \`tools/*.ts\`, so no Alignment verdict is waited for`);
  const due = wrote ? Date.parse(wrote) + VERDICT_DUE : now;
  if (now < due) return say(false, `CodeRabbit has given no Alignment verdict on the head yet: run this again after ${new Date(due).toISOString()}`);
  return say(true, `${passed}, but the Alignment gate gave no verdict: report it as missing, never as skipped`);
};

/** Whether `agent:done` comes off: a check failed after the handover, or it went on over one that had. */
export const lapsed = (pr, all) => {
  const failed = failing(all.filter((check) => check.name !== UNWAITED));
  const on = pr.state === 'OPEN' && pr.labels.nodes.some((label) => label.name === DONE);
  if (!on || failed.length === 0) return { release: false, reason: `#${pr.number}: no '${DONE}' over a failed check.` };
  return { release: true, reason: `#${pr.number}: ${named(failed)} did not pass: '${DONE}' comes off.` };
};

/**
 * Whether `agent:debugging` comes off, and why, given the head's checks as
 * `gh pr checks` sorts them. Nothing wakes the session that put it on when the
 * checks finish. A red head does reach it, and a label that went on after they
 * finished is a cycle still at work, so both keep it.
 */
export const verdict = (pr, all) => {
  const keep = (why) => ({ release: false, reason: `#${pr.number}: ${why}: it stays.` });
  if (pr.state !== 'OPEN' || !pr.labels.nodes.some((label) => label.name === LABEL)) return keep(`it is not open with '${LABEL}' on`);
  const checks = all.filter((check) => check.name !== UNWAITED);
  const unsettled = running(pr, checks);
  if (unsettled) return keep(unsettled);
  const failed = failing(checks);
  if (failed.length > 0) return keep(`${named(failed)} did not pass, which is what reaches a session`);
  const finished = checks.map((check) => check.completedAt).toSorted().at(-1);
  const labelled = labelledAt(pr, LABEL);
  if (!labelled) return keep(`when '${LABEL}' went on is not in its last timeline events`);
  if (labelled > finished) return keep(`'${LABEL}' went on at ${labelled}, after every check but '${UNWAITED}' finished by ${finished}`);
  return {
    release: true,
    reason: `#${pr.number}: every check but '${UNWAITED}' passed by ${finished}, after '${LABEL}' went on at ${labelled}: it comes off.`,
  };
};

const PULL = `query($owner: String!, $name: String!, $n: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $n) {
  number state isDraft headRefOid labels(first: 50) { nodes { name } }
  timelineItems(itemTypes: LABELED_EVENT, last: 100) { nodes { ... on LabeledEvent { createdAt label { name } } } }
  commits(last: 1) { nodes { commit { checkSuites(first: 100) { nodes {
    status app { slug } workflowRun { workflow { name } } checkRuns(first: 100) { nodes { name status } } } } } } } } } }`;

/** The head's checks; `gh` exits 1 on a head nothing has checked, and 8 while one is pending, with the list still printed. */
const checksOf = (n) => {
  const args = ['pr', 'checks', String(n), '--json', 'name,bucket,completedAt'];
  try {
    return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (error) {
    if (/no checks reported/.test(String(error.stderr))) return [];
    if (error.status === 8) return JSON.parse(error.stdout);
    throw error;
  }
};

/** A pull request and its head's checks, as every decision here takes them. */
export const ask = (n) => [graph(PULL, { n }).pullRequest, checksOf(n)];

export const relabel = (n, ...flags) => {
  if (!process.env.DRY_RUN) execFileSync('gh', ['pr', 'edit', String(n), ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
};

const main = () => {
  for (const n of process.argv.slice(2).map(Number)) {
    const asked = ask(n);
    for (const [label, { release, reason }] of [[LABEL, verdict(...asked)], [DONE, lapsed(...asked)]]) {
      console.log(reason);
      if (release) relabel(n, '--remove-label', label);
    }
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
