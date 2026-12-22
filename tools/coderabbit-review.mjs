/**
 * `yarn review:coderabbit <n>`: everything CodeRabbit said on a pull request,
 * as text an agent reads whole (validate and correct, "CodeRabbit"). It posts
 * nothing.
 *
 * It answers twice. Its check says whether it did the code review, which it may
 * skip for many reasons. Alignment is a gate `.coderabbit.yaml` declares, owed on
 * every head whether or not the code was reviewed: it lands in the summary
 * comment minutes after a skip, so the report opens with it, and one not there
 * yet is due. Every place it writes is then
 * printed as it wrote it: the summary comment, each review's body, where
 * comments outside the diff and nitpicks go, and each inline comment. A code
 * review skipped, rate limited or failed is named from its check's own title and
 * exits 0: it is not waited for.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { graphql } from './github.mjs';

const BOT = 'coderabbitai[bot]';

/** Spans CodeRabbit itself marks as its own furniture: the tips and share links, and the autofix box. */
const FURNITURE = [/<!-- tips_start -->[\s\S]*?<!-- tips_end -->/g, /<!-- autopilot:start -->[\s\S]*?<!-- autopilot:end -->/g];

/** `body` as CodeRabbit wrote it, less the spans it marks as furniture. */
export const unfurnished = (body) => FURNITURE.reduce((text, span) => text.replace(span, ''), body).trim();

const STATE = /pre-merge-checks-(\w+)\.svg/;
/** What it writes in place of an explanation it lost. The state beside it is the last push's, not a verdict. */
const LOST = 'Details from the previous assessment are unavailable.';

/** The Alignment row of a comment, as its state and explanation; its name stands in a cell of its own or after the state's icon. */
const rowOf = (body) => {
  const cells = body
    .split('\n')
    .find((line) => /^\|[^|]*\bAlignment\s*\|/.test(line))
    ?.split('|')
    .map((cell) => cell.trim());
  const at = cells?.findIndex((cell) => STATE.test(cell)) ?? -1;
  if (at === -1 || cells[at + 1] === LOST) return undefined;
  const [, icon] = STATE.exec(cells[at]);
  return { state: icon === 'error' ? 'failed' : icon, said: cells[at + 1] };
};

/**
 * Its Alignment verdict on the head, `failed`, `passed` or `inconclusive`, and
 * the comment that holds it; `undefined` while it has judged only an older push.
 * Its comment keeps the last push's row, and not always the head it judged,
 * until the next verdict replaces it, so a row counts when its words first
 * appeared after its check on the head began.
 */
export const alignmentOf = ({ check, comments }) => {
  for (const { url, edits } of comments) {
    const rows = edits.map((edit) => ({ at: Date.parse(edit.at), ...rowOf(edit.body) })).filter((row) => row.state);
    const last = rows.toSorted((one, other) => one.at - other.at).at(-1);
    if (!check || !last) continue;
    const same = rows.filter((row) => row.state === last.state && row.said === last.said);
    if (same.every((row) => row.at >= Date.parse(check.startedAt))) return { state: last.state, url };
  }
  return undefined;
};

const POSTMORTEM = 'Edit nothing yet: a red alignment is a postmortem, in .agents/references/outer-loop.md';

const ALIGNMENT = {
  failed: `failed on the head. ${POSTMORTEM}`,
  inconclusive: `inconclusive on the head. ${POSTMORTEM}`,
  passed: 'passed on the head',
};

/** What its check says, in one line: a review it did not make is a state to name, not a failure. */
const verdict = (check) => {
  if (check === undefined) return 'no CodeRabbit check on the head';
  const title = check.title ? ` (${check.title})` : '';
  if (check.status !== 'completed') return `its check is ${check.status}${title}: what it wrote so far follows, read again once it completes`;
  return `its check reads ${check.conclusion}${title}`;
};

/** Where a part judged another commit than the head, says which. */
const judged = (commit, head) => (commit && commit !== head ? ` — judged ${commit.slice(0, 9)}, not the head ${head.slice(0, 9)}` : '');

/**
 * The report: the Alignment verdict, the check's state, then what CodeRabbit wrote by kind — its
 * comments, its reviews, its inline comments — each kind oldest first. A review or an inline comment that judged an older commit than the head
 * says so; the summary comment names the range it reviewed itself.
 */
export const report = ({ number, head, check, comments, reviews, inline }) => {
  const state = alignmentOf({ check, comments })?.state;
  const alignment = state ? (ALIGNMENT[state] ?? `${state} on the head, which is no pass`) : "no verdict on the head yet: it is due, whatever the code review did, until `DRY_RUN=1 yarn handover <n>` says it is missing. Any table below is an older push's, so read again";
  const parts = [`Alignment on #${number}: ${alignment}.`, `Code review on #${number}: ${verdict(check)}.`];
  for (const comment of comments) parts.push(`== comment, last written ${comment.at}\n${unfurnished(comment.body)}`);
  for (const review of reviews) {
    const body = unfurnished(review.body);
    if (body) parts.push(`== review ${review.state}, ${review.at}${judged(review.commit, head)}\n${body}`);
  }
  for (const comment of inline) {
    const where = comment.line === null ? `outdated, was line ${comment.originalLine}` : `line ${comment.line}`;
    parts.push(`== inline ${comment.path}, ${where}, ${comment.at}${judged(comment.commit, head)}\n${unfurnished(comment.body)}`);
  }
  if (parts.length === 2) parts.push('It wrote nothing on this pull request.');
  return parts.join('\n\n');
};

/**
 * An inline comment as the REST API returns it, read for the report. GitHub
 * moves its `commit_id` forward while its line still maps, so the commit it was
 * written against is `original_commit_id`.
 */
export const inlineOf = (one) => ({
  path: one.path, line: one.line, originalLine: one.original_line, at: one.updated_at, commit: one.original_commit_id, body: one.body,
});

const gh = (args) => JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const all = (path) => gh(['api', '--paginate', '--slurp', path]).flat();

const EDITS = `query($id: ID!, $endCursor: String) { node(id: $id) { ... on IssueComment {
  userContentEdits(first: 100, after: $endCursor) { nodes { editedAt diff } pageInfo { hasNextPage endCursor } } } } }`;
const editsOf = (id) =>
  graphql(EDITS, { id }, '--paginate', '--slurp')
    .flatMap((page) => page.data.node.userContentEdits.nodes)
    .map((edit) => ({ at: edit.editedAt, body: edit.diff ?? '' }));
const mine = (one) => one.user.login === BOT;

/** CodeRabbit's check on a pull request's head, begun when the first of its runs there did, and its comments, the one that holds the Alignment row with its edits. */
export const read = (n) => {
  const head = gh(['api', `repos/{owner}/{repo}/pulls/${n}`]).head.sha;
  const runs = gh(['api', `repos/{owner}/{repo}/commits/${head}/check-runs?check_name=CodeRabbit&filter=all`])
    .check_runs.toSorted((one, other) => Date.parse(one.started_at) - Date.parse(other.started_at));
  const last = runs.at(-1);
  return {
    number: n,
    head,
    check: last && { status: last.status, conclusion: last.conclusion, title: last.output?.title, startedAt: runs[0].started_at },
    comments: all(`repos/{owner}/{repo}/issues/${n}/comments`)
      .filter(mine)
      .map((one) => ({
        at: one.updated_at,
        url: one.html_url,
        body: one.body,
        edits: [{ at: one.updated_at, body: one.body }, ...(STATE.test(one.body) ? editsOf(one.node_id) : [])],
      })),
  };
};

const main = () => {
  const { number } = gh(['pr', 'view', ...process.argv.slice(2), '--json', 'number']);
  console.log(
    report({
      ...read(number),
      reviews: all(`repos/{owner}/{repo}/pulls/${number}/reviews`)
        .filter(mine)
        .map((one) => ({ at: one.submitted_at, state: one.state, commit: one.commit_id, body: one.body ?? '' })),
      inline: all(`repos/{owner}/{repo}/pulls/${number}/comments`)
        .filter(mine)
        .map(inlineOf),
    }),
  );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
