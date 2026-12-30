# Answer a revert opened for a red main branch

`Variance-Authority/action/revert` opened a pull request that reverts one merge,
and its text names the tests that fail with the merge and pass without it. The
action never merges it. These steps decide whether to, and prove that it worked.
They have not been followed from start to end on a real repository.

Nobody can approve their own pull request, so where your main branch requires an
approval, the account or app you approve with is not the one that opened the revert.

## Before you merge

1. **The branch is still red for this reason.** The revert links the run that failed,
   and that run may still be going. Look for a later one, on a commit after the one it
   tested, and read whether the test ran there:

   ```bash
   gh run list --branch main --workflow <workflow> --limit 20
   gh run view <run id> --log
   ```

   Close the revert only when the test ran in a later run and passed, because a closed
   revert is not opened again. A run that was cancelled, or did not run the test, shows
   nothing. With no later run, the one the revert links stands.
2. **Nobody else is fixing it.** `gh pr list --limit 200` shows no other open revert, and no
   open pull request that fixes the same test. Two jobs that failed together can each
   open a revert of one merge: close one of them. If a fix is open, leave the choice
   to its author.
3. **The change can be taken out.** Read `gh pr diff <revert>`, and the commits that
   came after the merge with `git log <merge>..origin/main -- <its files>`. Stop, and
   give the revert to a person, when:
   - it deletes a migration: the revert removes the file, and leaves the data as
     the migration made it
   - later work uses what it removes. `variance ask uses --name <name>` lists the
     files that import a name
4. **Its own checks passed, and one of them ran the test.** Wait for
   `gh pr checks <revert> --watch`, then find the test's file in the log of the job that
   runs it. A selection can leave the file out, and a check that did not run it
   shows nothing about it. Checks that wait for an approval have not run: somebody
   with write access approves them first.

## Merge it

Approve, where the branch requires it, then merge:

```bash
gh pr review <revert> --approve
gh pr merge <revert> --squash
```

Use the merge method the repository allows: `--squash`, `--merge` or `--rebase`. On
a branch with a merge queue, leave it out, and the command puts the pull request in
the queue. Never pass `--admin`, which skips the checks and the queue. When GitHub
refuses, give the revert to a person.

## After it is merged

Wait until the revert is merged, then for the first finished run of `main` whose commit
contains it. A merge queue can land several pull requests in one run. Find the test in
its log:

```bash
gh pr view <revert> --json state,mergeCommit
gh run list --branch main --workflow <workflow> --limit 20
```

- **The test passes.** Tell the author, on the pull request that was reverted: the
  test, the command that runs it, and the revert. To land the change again, the
  author runs `gh pr revert <revert>`, pushes the fix to the branch that makes, and
  merges it once the test passes.
- **The test still fails.** Keep the revert: the test failed with that change and passed
  without it, and a later red run does not undo that. The action searched the new run
  too, so read its verdict in the summary of the failed job:
  - `flake`: run the failed job again.
  - `commit`, and it names another merge: the action opened a revert of that one, or the
    summary says why not. Start again from the first step.
  - `commit`, and it names the merge you reverted: a later merge breaks the test too,
    and the search cannot name it. Give the failure to a person.
  - anything else, or no verdict: give the failure to a person.

## When to stop

- **After one failure you gave to a person.** Merge no other revert until they have
  answered. Whether to put the change back is theirs to decide.
- **When somebody switches you off.** They revoke every token you can merge with, or
  suspend its app. Revoking only the one that approves is not enough on a branch that
  requires no approval. The action still opens reverts, with its own token, and each one
  waits for a person.
