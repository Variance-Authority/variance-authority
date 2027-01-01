#!/usr/bin/env node
//
// The review comments on the edited files, at most one per file and project.
//
//   node post-edits.mjs <file `variance comment --edits-file` wrote>
//
// The CLI chose every file and line in it. This only decides what the pull
// request still needs. The docket holds all that is said here, so nothing fails
// the check: what cannot be posted is said. `edits-rule.mjs` decides how loudly,
// and whether a comment may be added at all.

import { readFileSync } from 'node:fs';
import { asked, sayFailed } from './asked.mjs';
import { CONVERSATIONS, mayAdd } from './edits-rule.mjs';
import { carries, event, forge, note, repositoryNamed, say } from './forge.mjs';

const { request, graphql, pages, currentHead } = forge();

try {
  await main();
} catch (error) {
  sayFailed('the comments on the edited files were not brought up to date', error);
}

async function main() {
  const { marker, comments, gone, most } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { pull_request: pull } = event();
  if (pull?.head?.sha === undefined) return note('this event names no pull request commit, so no edited file is commented on');

  const wanted = new Map(comments.map(({ path, ...comment }) => [path, comment]));
  // A reply is always a person's, whatever it starts with.
  const own = (await all(`pulls/${pull.number}/comments`)).filter(
    (comment) => comment.in_reply_to_id === undefined && carries(comment, marker),
  );
  const kept = new Set(own.map(({ path }) => path));
  // An earlier comment keeps its place, since GitHub holds its conversation open whatever it says now.
  let unplaced = [...wanted].filter(([path]) => !kept.has(path));
  if (unplaced.length > 0) {
    const answer = mayAdd(asked, pull.base.ref, await conversations(pull.base.ref));
    if (answer.say !== undefined) say(answer.say);
    if (!answer.add) unplaced = [];
  }

  // Read last: the lines in that file are this run's only if the branch has not moved since.
  if (!(await currentHead(pull.number, pull.head.sha))) {
    return note(`the pull request is closed or has moved past ${pull.head.sha}, so this run comments on no edited file`);
  }

  for (const { id, path, body: before } of own) {
    const body = wanted.get(path)?.body ?? gone;
    if (body.trim() !== before.replaceAll('\r\n', '\n').trim()) {
      await attempt(path, () => request('PATCH', `pulls/comments/${id}`, { body }));
    }
  }
  let room = most - own.length;
  const left = [];
  for (const [path, { body, on }] of unplaced) {
    if (room <= 0) left.push(path);
    // A file GitHub refuses a comment on takes no place from one it does not.
    else if (await attempt(path, () => request('POST', `pulls/${pull.number}/comments`, { body, path, commit_id: pull.head.sha, ...placeOf(on) }))) room -= 1;
  }
  if (left.length > 0) note(`a pull request has these comments on at most ${most} files, so none was added on ${left.join(', ')}`);
}

/** What GitHub answers about the conversations of `branch`. A request that failed is an error in the answer. */
async function conversations(branch) {
  try {
    return await graphql(CONVERSATIONS, { ...repositoryNamed(), ref: `refs/heads/${branch}` });
  } catch ({ message }) {
    return { errors: [{ message }] };
  }
}

/** The place the CLI chose, as GitHub asks for it. */
function placeOf(on) {
  if (on === undefined) return { subject_type: 'file' };
  const side = on.side === 'new' ? 'RIGHT' : 'LEFT';
  return { side, line: on.end, ...(on.start === on.end ? {} : { start_line: on.start, start_side: side }) };
}

/** Whether the comment was written. One that could not be does not cost the others, unless the token may not post at all. */
async function attempt(path, write) {
  try {
    await write();
    return true;
  } catch (error) {
    if (error.method === 'POST' && (error.status === 403 || error.status === 404)) throw error;
    sayFailed(`the comment on ${path} was not written`, error);
    return false;
  }
}

async function all(path) {
  const found = [];
  for await (const page of pages(path)) found.push(...page);
  return found;
}
