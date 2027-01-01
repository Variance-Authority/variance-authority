#!/usr/bin/env node
//
// The review comments on the edited files, at most one per file and project.
//
//   node post-edits.mjs <file `variance comment --edits-file` wrote>
//
// The docket holds all of it, so nothing here fails the check: what cannot be
// posted is a warning. Who wrote a comment is read from its first line, as
// `post-comment.mjs` does and for its reasons.

import { readFileSync } from 'node:fs';
import { forge, note, refused, warn } from './forge.mjs';

const { request, pages } = forge({ refused });

try {
  await main();
} catch (error) {
  warn(`the comments on the edited files were not brought up to date: ${error.message}`);
}

async function main() {
  const { family, comments, gone } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { pull_request: pull } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (pull?.head?.sha === undefined) return note('this event names no pull request commit, so no edited file is commented on');

  const own = (await all(`pulls/${pull.number}/comments`)).filter(
    (comment) => comment.in_reply_to_id === undefined && comment.body?.startsWith(family),
  );
  const markerOf = (comment) => comment.body.split(/\r?\n/, 1)[0];
  const kept = new Set(own.map(markerOf));
  const added = comments.filter(({ marker }) => !kept.has(marker));
  const files = added.length === 0 ? [] : await all(`pulls/${pull.number}/files`);

  // Read last: the diff above is this run's only if the branch has not moved since.
  const { head } = await request('GET', `pulls/${pull.number}`);
  if (head.sha !== pull.head.sha) return note(`the pull request has moved past ${pull.head.sha}, so its next run comments on the edited files`);

  const wanted = new Map(comments.map(({ marker, body }) => [marker, body]));
  for (const comment of own) {
    const body = wanted.get(markerOf(comment)) ?? `${markerOf(comment)}\n${gone}`;
    if (body.trim() !== comment.body.replaceAll('\r\n', '\n').trim()) {
      await attempt(comment.path, () => request('PATCH', `pulls/comments/${comment.id}`, { body }));
    }
  }
  for (const { path, body } of added) {
    const file = files.find(({ filename }) => filename === path);
    if (file === undefined) warn(`${path} is not in the pull request's diff, so it has no comment`);
    else await attempt(path, () => request('POST', `pulls/${pull.number}/comments`, { body, path, commit_id: head.sha, ...placeOf(file.patch) }));
  }
}

/** One comment GitHub refuses does not cost the others. */
async function attempt(path, write) {
  try {
    await write();
  } catch (error) {
    warn(`the comment on ${path} was not written: ${error.message}`);
  }
}

async function all(path) {
  const found = [];
  for await (const page of pages(path)) found.push(...page);
  return found;
}

/**
 * Where in a file its comment goes: on the changed block when there is one, and
 * on the file when there are more, since the walk knows the file and not the
 * line. GitHub leaves `patch` out of a file too large to show.
 */
function placeOf(patch) {
  const [block, another] = patch === undefined ? [] : blocksOf(patch);
  if (block === undefined || another !== undefined) return { subject_type: 'file' };
  const side = block.RIGHT.length > 0 ? 'RIGHT' : 'LEFT';
  const first = block[side][0];
  const line = block[side].at(-1);
  return { side, line, ...(first === line ? {} : { start_line: first, start_side: side }) };
}

/** Each run of changed lines: the numbers it removed on the left, and added on the right. */
function blocksOf(patch) {
  const blocks = [];
  let left = 0;
  let right = 0;
  let open;
  for (const text of patch.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
    if (hunk !== null) {
      [left, right] = [Number(hunk[1]), Number(hunk[2])];
      open = undefined;
    } else if (text[0] === '-' || text[0] === '+') {
      if (open === undefined) blocks.push((open = { LEFT: [], RIGHT: [] }));
      if (text[0] === '-') open.LEFT.push(left++);
      else open.RIGHT.push(right++);
    } else if (text[0] !== '\\') {
      // `\ No newline at end of file` is about the line above, and not one itself.
      open = undefined;
      left += 1;
      right += 1;
    }
  }
  return blocks;
}
