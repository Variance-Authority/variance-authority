/**
 * `yarn review:coderabbit <n>`: everything CodeRabbit said on a pull request,
 * as text an agent reads whole (validate and correct, "CodeRabbit"). It posts
 * nothing but, with `--status`, the Alignment verdict as a check on the head.
 *
 * Its check is no summary of what it said: a review it skipped or was rate
 * limited on still leaves a summary comment carrying the pre-merge checks
 * `.coderabbit.yaml` declares, and the merge-risk note of any push it reviewed. The
 * Alignment check among them is the one that fails a change, and it lands minutes
 * after the skip, so the report opens with it. Every place it writes is then
 * printed as it wrote it: the summary comment, each review's body, where
 * comments outside the diff and nitpicks go, and each inline comment. A skip, a
 * rate limit or a failed review is named from its check's own title and exits
 * 0: none of them is waited for.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BOT = 'coderabbitai[bot]';

/** Spans CodeRabbit itself marks as its own furniture: the tips and share links, and the autofix box. */
const FURNITURE = [/<!-- tips_start -->[\s\S]*?<!-- tips_end -->/g, /<!-- autopilot:start -->[\s\S]*?<!-- autopilot:end -->/g];

/** `body` as CodeRabbit wrote it, less the spans it marks as furniture. */
export const unfurnished = (body) => FURNITURE.reduce((text, span) => text.replace(span, ''), body).trim();

/** What it writes into its summary comment while the table below still holds the last push's verdicts; it rewrites the comment without it. */
const IN_FLIGHT = /auto-generated comment: (?:skip review|review in progress|rate limited) by coderabbit\.ai/;
const STATE = /pre-merge-checks-(error|passed|inconclusive)\.svg/;
const STATES = { error: 'failed', passed: 'passed', inconclusive: 'inconclusive' };

/**
 * Its Alignment verdict on the head: `failed`, `passed`, `inconclusive`, or
 * `undefined` while it has judged only an older push. Its comment names no head,
 * so a verdict counts once the comment was rewritten after its check on the head
 * began and no longer says the push is in flight.
 */
export const alignmentOf = ({ check, comments }) => {
  for (const { at, body } of comments) {
    if (!check || at < check.startedAt || IN_FLIGHT.test(body)) continue;
    const row = body.split('\n').find((line) => /^\|[^|]*\bAlignment\s*\|/.test(line));
    const state = row && STATE.exec(row)?.[1];
    if (state) return STATES[state];
  }
  return undefined;
};

const ALIGNMENT = {
  failed: 'failed on the head. It is a red check: fix what it names below',
  inconclusive: 'inconclusive on the head. It is a red check: give the evidence it asks for below',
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
  const alignment = ALIGNMENT[alignmentOf({ check, comments })] ?? "not judged on the head yet. Any table below is an older push's: read again";
  const parts = [`Alignment on #${number}: ${alignment}.`, `CodeRabbit on #${number}: ${verdict(check)}.`];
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

/** What CodeRabbit wrote on one pull request and its check on the head, read for the report; `pr` is whatever `gh pr view` takes. */
export const read = (...pr) => {
  const view = gh(['pr', 'view', ...pr, '--json', 'number,url,headRefOid']);
  const [, repo] = /github\.com\/([^/]+\/[^/]+)\/pull\//.exec(view.url) ?? [];
  const run = gh(['api', `repos/${repo}/commits/${view.headRefOid}/check-runs?check_name=CodeRabbit`]).check_runs[0];
  const mine = (one) => one.user.login === BOT;
  return {
    repo,
    number: view.number,
    head: view.headRefOid,
    check: run && { status: run.status, conclusion: run.conclusion, title: run.output?.title, startedAt: run.started_at },
    comments: all(`repos/${repo}/issues/${view.number}/comments`)
      .filter(mine)
      .map((one) => ({ at: one.updated_at, url: one.html_url, body: one.body })),
    reviews: all(`repos/${repo}/pulls/${view.number}/reviews`)
      .filter(mine)
      .map((one) => ({ at: one.submitted_at, state: one.state, commit: one.commit_id, body: one.body ?? '' })),
    inline: all(`repos/${repo}/pulls/${view.number}/comments`)
      .filter(mine)
      .map(inlineOf),
  };
};

/**
 * `--status` posts the verdict on the head as the `alignment` commit status,
 * which is what turns a row in a comment into a check a watch, a label and a
 * person at the merge button see. It posts nothing on a head not judged yet, so
 * nothing waits for a verdict that may never come. `DRY_RUN` says it and posts nothing.
 */
const post = (said) => {
  const alignment = alignmentOf(said);
  console.log(`#${said.number} ${said.head}: alignment ${alignment ?? 'not judged yet: nothing posted'}`);
  if (!alignment || process.env.DRY_RUN) return;
  const fields = {
    state: alignment === 'passed' ? 'success' : 'failure',
    context: 'alignment',
    description: `CodeRabbit: ${alignment}. yarn review:coderabbit ${said.number}`,
    target_url: said.comments[0].url,
  };
  gh(['api', `repos/${said.repo}/statuses/${said.head}`, ...Object.entries(fields).flatMap(([key, value]) => ['-f', `${key}=${value}`])]);
};

const main = () => {
  const args = process.argv.slice(2);
  const pr = args.filter((arg) => arg !== '--status');
  if (pr.length < args.length) post(read(...pr));
  else console.log(report(read(...pr)));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
