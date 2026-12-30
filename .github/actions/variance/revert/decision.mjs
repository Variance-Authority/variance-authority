// What to do about one merge that broke the branch, decided from what was read of it.
// Nothing here asks GitHub or git.

/** Titles GitHub gives the revert of a revert. */
const PUTS_BACK = /^\s*(?:Reapply "|Revert "Revert ")/;

/** Titles of a revert, as GitHub writes one or as a conventional commit. */
const TAKES_OUT = /^\s*(?:Revert "|revert(?:\([^)]*\))?!?:)/;

/**
 * Whether a pull request takes a merged change out again.
 * The branch GitHub names still says so after a person edits the title, and the title does when a person made the branch.
 */
export const isRevert = ({ title, head }) => !PUTS_BACK.test(title) && (/^revert-\d+-/.test(head.ref) || TAKES_OUT.test(title));

/** What a merge that gets no revert still asks of whoever answers for the branch, a person or an agent. */
const unopened = (left) => `No revert was opened. Left to judge: ${left}.`;

/** What an open revert asks of them, in the run's summary and in the pull request itself. Variance never merges it. */
export const opened = (branch) => `Left to judge: whether to merge this revert, which takes the change out of \`${branch}\`, or close it, which keeps the change. A closed revert is not opened again.`;

/** The branch GitHub's own revert of `pull` is on. It stays the name of that revert after the branch is gone. */
export const revertBranch = (pull) => `revert-${pull.number}-${pull.head.ref}`;

/** What to say of the pull requests that reverted `short` before: a merged one settles it, then an open one. */
function before(reverts, short, branch) {
  const merged = reverts.find(({ merged_at }) => merged_at !== null);
  if (merged !== undefined) return `${merged.html_url} already reverted ${short}.`;
  const open = reverts.find(({ state }) => state === 'open');
  if (open !== undefined) return `${open.html_url} already reverts ${short}. ${opened(branch)}`;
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
  if (pull === undefined) return `No pull request merged ${short} into \`${branch}\`, so GitHub has nothing to revert. ${unopened('whether to revert the commit itself')}`;
  const known = before(reverts, short, branch);
  if (known !== undefined) return known;
  if (open !== undefined) return `${open} is an open revert, and one is open at a time, so ${short} waits. A red run after it is merged or closed asks again.`;
  if (isRevert(pull)) return `${short} is itself a revert, and undoing it brings back what it took out. ${unopened(`whether to bring that back, or fix \`${branch}\` another way`)}`;
  return tag && `${short} is in ${tag}, so a revert on \`${branch}\` does not undo it for whoever has that release. ${unopened(`whether to revert it on \`${branch}\` all the same, or fix \`${branch}\` another way`)}`;
}

/** What to say of the whole break once each merge was answered, or undefined when nothing is left to say. */
export function rest(verdicts) {
  if (verdicts.some(({ kind }) => kind === 'undecided')) return '`variance culprit` could not decide every failure. Left to judge: what broke the ones it lists as undecided.';
  return verdicts.some(({ kind }) => kind === 'commit') ? undefined : 'The search named no merge, so nothing is reverted.';
}

/** What to say when GitHub could not make the revert because of the code, or undefined when it refused for another reason. */
export const conflict = (message, short, branch) =>
  /merge conflict/i.test(message) ? `The revert of ${short} conflicts with later work. GitHub said: ${message}. ${unopened(`whether to take ${short} out by hand, or fix \`${branch}\` another way`)}` : undefined;

/** The text of the pull request that reverts `pull`, which brought in `merge`. `waits` says why its checks do, when they do. */
export const body = ({ run, branch, pull, merge, text, waits }) =>
  [
    `[This run](${run}) of \`${branch}\` failed. The failed tests were run with this merge and without it:`,
    text.trimEnd().replaceAll(/^/gm, '    '),
    opened(branch),
    ...(waits === undefined ? [] : [waits]),
    `Reverts #${pull.number}, which brought in ${merge}.`,
  ].join('\n\n');
