#!/usr/bin/env node
//
// The review comments on the edited files, at most one per file and project.
//
//   node post-edits.mjs <file `variance comment --edits-file` wrote>
//
// The CLI chose every file and line in it. This only decides what the pull
// request still needs. The docket holds all that is said here, so nothing fails
// the check: what cannot be posted is a warning.
//
// `VARIANCE_ON_EDITS` is the action's `comment-on-edits`. Unless it is `true`
// nobody asked for these comments, so a token that may not write them is no
// warning, and none is added where it would hold the merge.

import { readFileSync } from 'node:fs';
import { carries, event, forge, note, refused, warn } from './forge.mjs';

const asked = process.env['VARIANCE_ON_EDITS'] === 'true';
/** How a refused token is told. */
const tell = asked ? warn : note;

class Refused extends Error {}

const { request, pages, currentHead } = forge({
  refused(method, url, status) {
    // One comment can be refused alone: deleted since it was listed, or written by another identity.
    if (method === 'PATCH') throw new Refused(`GitHub refused the edit (${status})`);
    refused(tell)(method, url, status);
  },
});

try {
  await main();
} catch (error) {
  warn(`the comments on the edited files were not brought up to date: ${error.message}`);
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
  if (unplaced.length > 0 && !asked && (await holdsMerge(pull.base.ref))) {
    note(
      `${pull.base.ref} requires every conversation to be resolved before a merge, and each comment opens one, ` +
        "so none was added on an edited file; `comment-on-edits: 'true'` adds them",
    );
    unplaced = [];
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

/**
 * Whether `branch` takes no merge while a conversation is open, by branch
 * protection or by a ruleset. When GitHub does not say, the comments are posted
 * and the log says so.
 */
async function holdsMerge(branch) {
  const [owner, name] = process.env['GITHUB_REPOSITORY'].split('/');
  const query =
    'query($owner: String!, $name: String!, $ref: String!) { repository(owner: $owner, name: $name) { ref(qualifiedName: $ref) { ' +
    'refUpdateRule { requiresConversationResolution } ' +
    'rules(first: 100) { nodes { parameters { ... on PullRequestParameters { requiredReviewThreadResolution } } } } } } }';
  let unsaid;
  try {
    const { data, errors } = await forge().graphql(query, { owner, name, ref: `refs/heads/${branch}` });
    const ref = data?.repository?.ref;
    if (ref?.refUpdateRule?.requiresConversationResolution === true) return true;
    if (ref?.rules?.nodes?.some((rule) => rule?.parameters?.requiredReviewThreadResolution === true)) return true;
    if (ref && !errors?.length) return false;
    unsaid = errors?.map(({ message }) => message).join('; ') || 'it knows no such branch';
  } catch (error) {
    unsaid = error.message;
  }
  note(
    `GitHub did not say whether ${branch} requires conversations to be resolved before a merge (${unsaid}), ` +
      "so the edited files are commented on; `comment-on-edits: 'false'` turns these comments off",
  );
  return false;
}

/** The place the CLI chose, as GitHub asks for it. */
function placeOf(on) {
  if (on === undefined) return { subject_type: 'file' };
  const side = on.side === 'new' ? 'RIGHT' : 'LEFT';
  return { side, line: on.end, ...(on.start === on.end ? {} : { start_line: on.start, start_side: side }) };
}

/** Whether the comment was written. One that could not be does not cost the others. A token that may not post ends the run in `refused`. */
async function attempt(path, write) {
  try {
    await write();
    return true;
  } catch (error) {
    (error instanceof Refused ? tell : warn)(`the comment on ${path} was not written: ${error.message}`);
    return false;
  }
}

async function all(path) {
  const found = [];
  for await (const page of pages(path)) found.push(...page);
  return found;
}
