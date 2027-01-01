#!/usr/bin/env node
//
// The review comments on the edited files, at most one per file and project.
//
//   node post-edits.mjs <file `variance comment --edits-file` wrote>
//
// Run from the directory the run was in, because the paths in that file start
// there and GitHub's start at the top of the repository. The docket holds all
// that is said here, so nothing fails the check: what cannot be posted is a
// warning.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { carries, forge, note, refused, warn } from './forge.mjs';

const { request, pages, currentHead } = forge({
  refused(method, url, status) {
    // One comment can be refused alone: deleted since it was listed, or written by another identity.
    if (method === 'PATCH') throw new Error(`GitHub refused the edit (${status})`);
    refused(method, url, status);
  },
});

try {
  await main();
} catch (error) {
  warn(`the comments on the edited files were not brought up to date: ${error.message}`);
}

async function main() {
  const { marker, comments, gone, most } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { pull_request: pull } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (pull?.head?.sha === undefined) return note('this event names no pull request commit, so no edited file is commented on');

  // In a `container:` job the checkout is another user's, and git reads it only when told to trust it.
  const trusted = `safe.directory=${process.env.GITHUB_WORKSPACE ?? ''}`;
  const from = execFileSync('git', ['-c', trusted, 'rev-parse', '--show-prefix'], { encoding: 'utf8' }).trim();
  const wanted = new Map(comments.map(({ path, body }) => [posix.join(from, path), body]));
  // A reply is always a person's, whatever it starts with.
  const own = (await all(`pulls/${pull.number}/comments`)).filter(
    (comment) => comment.in_reply_to_id === undefined && carries(comment, marker),
  );
  const kept = new Set(own.map(({ path }) => path));
  // An earlier comment keeps its place, since GitHub holds its conversation open whatever it says now.
  const unplaced = [...wanted].filter(([path]) => !kept.has(path));
  const added = unplaced.slice(0, Math.max(0, most - own.length));
  const files = added.length === 0 ? [] : await all(`pulls/${pull.number}/files`);

  // Read last: the diff above is this run's only if the branch has not moved since.
  if (!(await currentHead(pull.number, pull.head.sha))) {
    return note(`the pull request is closed or has moved past ${pull.head.sha}, so this run comments on no edited file`);
  }

  for (const { id, path, body: before } of own) {
    const body = wanted.get(path) ?? gone;
    if (body.trim() !== before.replaceAll('\r\n', '\n').trim()) {
      await attempt(path, () => request('PATCH', `pulls/comments/${id}`, { body }));
    }
  }
  if (added.length < unplaced.length) {
    note(`this pull request already has comments on ${own.length} files, so none was added on ${unplaced.slice(added.length).map(([path]) => path).join(', ')}`);
  }
  for (const [path, body] of added) {
    const file = files.find(({ filename }) => filename === path);
    if (file === undefined) warn(`${path} is not in the pull request's diff, so it has no comment`);
    else await attempt(path, () => request('POST', `pulls/${pull.number}/comments`, { body, path, commit_id: pull.head.sha, ...placeOf(file.patch) }));
  }
}

/** A comment that could not be written does not cost the others. A token that may not post ends the run in `refused`. */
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
