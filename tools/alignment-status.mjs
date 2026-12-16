/**
 * `node tools/alignment-status.mjs <n>`: posts CodeRabbit's Alignment verdict
 * as the `alignment` status of the pull request's head, so a row in a comment
 * becomes a check a watch, a label and a person at the merge button see. A head
 * with no verdict yet gets nothing, so nothing waits for one that never comes.
 *
 * With `DRY_RUN` set it says the verdict and posts nothing.
 */

import { execFileSync } from 'node:child_process';
import { alignmentOf, read } from './coderabbit-review.mjs';

const n = Number(process.argv[2]);
const said = read(n);
const alignment = alignmentOf(said);
console.log(`#${n} ${said.head}: alignment ${alignment ?? 'has no verdict yet: nothing posted'}`);
if (alignment && !process.env.DRY_RUN) {
  const fields = {
    state: alignment === 'passed' ? 'success' : 'failure',
    context: 'alignment',
    description: `CodeRabbit: ${alignment}. yarn review:coderabbit ${n}`,
    target_url: said.comments.find((comment) => alignmentOf({ ...said, comments: [comment] })).url,
  };
  const flags = Object.entries(fields).flatMap(([key, value]) => ['-f', `${key}=${value}`]);
  execFileSync('gh', ['api', `repos/{owner}/{repo}/statuses/${said.head}`, ...flags], { stdio: ['ignore', 'ignore', 'inherit'] });
}
