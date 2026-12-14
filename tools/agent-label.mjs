/**
 * `agent:debugging` says a session is working on a pull request (outer loop,
 * "Labels"). The session that put it on is often gone when the head's checks
 * finish, and nothing wakes it, so the `agent label` workflow takes the label
 * off then: once every workflow run on the head has finished but for `site`,
 * every check on it but `site` has passed, and the label went on before the
 * last of them finished. A check that failed is what does reach a session, so
 * a red head keeps it. A cycle that put it on after they
 * finished has read them and is still at work, so its label stays. Nothing is
 * put on in its place: `agent:done` also needs every finding classified, which
 * only an agent does, and a pull request with neither label is one nobody is
 * working on and nobody has finished.
 *
 *   node tools/agent-label.mjs <n>…   the pull requests a finished run checked
 *
 * With `DRY_RUN` set it says what it would do and changes nothing. Two runs
 * that finish on one head both release it; taking off a label already gone
 * changes nothing.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { graph, labelledAt } from './github.mjs';

const LABEL = 'agent:debugging';
/** Reports rather than gates, and is waited for by no watch and no handover. */
const UNWAITED = 'site';
/** `gh pr checks`'s buckets that leave nothing to fix; `pending`, `fail` and `cancel` keep the label. */
const PASSING = new Set(['pass', 'skipping']);

/** Whether the label comes off the pull request, and why, given its head's checks as `gh pr checks` sorts them. */
export const verdict = (pr, all) => {
  const keep = (why) => ({ release: false, reason: `#${pr.number}: ${why}: it stays.` });
  if (pr.state !== 'OPEN' || !pr.labels.nodes.some((label) => label.name === LABEL)) return keep(`it is not open with '${LABEL}' on`);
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
    return keep(`the ${names} workflow${unfinished.length > 1 ? 's are' : ' is'} still running`);
  }
  const checks = all.filter((check) => check.name !== UNWAITED);
  if (checks.length === 0) return keep(`nothing but '${UNWAITED}' has checked its head yet`);
  const running = checks.filter((check) => check.bucket === 'pending').map((check) => check.name);
  if (running.length > 0) return keep(`${running.join(', ')} still running`);
  const failed = checks.filter((check) => !PASSING.has(check.bucket)).map((check) => check.name);
  if (failed.length > 0) return keep(`${failed.join(', ')} did not pass, which is what reaches a session`);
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
  number state labels(first: 50) { nodes { name } }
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

const main = () => {
  for (const n of process.argv.slice(2).map(Number)) {
    const { release, reason } = verdict(graph(PULL, { n }).pullRequest, checksOf(n));
    console.log(reason);
    if (!release || process.env.DRY_RUN) continue;
    execFileSync('gh', ['pr', 'edit', String(n), '--remove-label', LABEL], { stdio: ['ignore', 'ignore', 'inherit'] });
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
