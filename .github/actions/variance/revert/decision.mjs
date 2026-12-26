// What to do about one merge that broke the branch, decided from what was read of it.
// Nothing here asks GitHub or git.

/**
 * The title of a revert, as GitHub writes it or as a conventional commit.
 * The revert of a revert puts a change back, so it is not one.
 */
const REVERT = /^\s*(?:Revert "(?!Revert ")|revert(?:\([^)]*\))?!?:)/;

const PERSON = 'No revert was opened: a person has to decide.';

/** The branch GitHub's own revert of `pull` is on. It stays the name of that revert after the branch is gone. */
export const revertBranch = (pull) => `revert-${pull.number}-${pull.head.ref}`;

/** Whether an open pull request is a revert GitHub made in `repository`, whoever asked for it. */
export const isRevert = (repository) => ({ head }) => /^revert-\d+-/.test(head.ref) && head.repo?.full_name === repository;

/** What to say of the pull requests that reverted `short` before: a merged one settles it, then an open one. */
function before(reverts, short) {
  const merged = reverts.find(({ merged_at }) => merged_at !== null);
  if (merged !== undefined) return `${merged.html_url} already reverted ${short}.`;
  const open = reverts.find(({ state }) => state === 'open');
  if (open !== undefined) return `${open.html_url} already reverts ${short}, and waits for a person.`;
  const [closed] = reverts;
  return closed && `${closed.html_url} was the revert of ${short}, and it was closed. It is not opened again.`;
}

/**
 * Why no revert of a merge is opened now, or undefined when one is.
 *
 * `pull` is the pull request that merged it, `reverts` the ones that reverted that, `open` the address of
 * any open revert, and `tag` the first tag that holds the merge.
 */
export function stopped({ short, branch, pull, reverts, open, tag }) {
  if (pull === undefined) return `No pull request merged ${short} into \`${branch}\`, so GitHub has nothing to revert. ${PERSON}`;
  const known = before(reverts, short);
  if (known !== undefined) return known;
  if (open !== undefined) return `${open} is an open revert, and one is open at a time, so ${short} waits. A red run after it is merged or closed asks again.`;
  if (REVERT.test(pull.title)) return `${short} is itself a revert, and undoing it brings back what it took out. ${PERSON}`;
  return tag && `${short} is in ${tag}, so a revert on \`${branch}\` does not undo it for whoever has that release. ${PERSON}`;
}

/** What to say when GitHub could not make the revert because of the code, or undefined when it refused for another reason. */
export const conflict = (message, short) =>
  /merge conflict/i.test(message) ? `The revert of ${short} conflicts with later work. ${PERSON}` : undefined;

/** The text of the pull request that reverts `pull`, merged as `merge`. `waits` says why its checks do, when they do. */
export const body = ({ run, branch, pull, merge, text, waits }) =>
  [
    `[This run](${run}) of \`${branch}\` failed. The failed tests were run with this merge and without it:`,
    text.trimEnd().replaceAll(/^/gm, '    '),
    `Merge this pull request to take the change out of \`${branch}\`. Close it to keep the change: it will not be opened again.`,
    ...(waits === undefined ? [] : [waits]),
    `Reverts #${pull.number}, merged as ${merge}.`,
  ].join('\n\n');
