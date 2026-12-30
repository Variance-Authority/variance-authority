# Answer a revert opened for a red main branch

`Variance-Authority/action/revert` opened a pull request that reverts one merge.
Its text names the tests that fail with the merge, and says whether each one passes
without it or is not there without it. The action never merges the revert. These
steps decide whether to merge it, and prove that it worked. Where they say "the
test", check every test the revert names. They have not been followed from start to
end on a real repository.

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

   For each test the revert names, read the newest later run that ran it. Close the
   revert only when every test passed in that run, because a closed revert is not
   opened again. A run that was cancelled, or did not run the test, shows nothing.
   With no later run, the one the revert links stands.
2. **Nobody else is fixing it.** `gh pr list --limit 200` shows no other open revert, and no
   open pull request that fixes the same test. Two jobs that failed together can each
   open a revert of the same merge: close one of them. If a fix is open, leave the choice
   to its author.
3. **The change can be taken out.** Read `gh pr diff <revert>`, and the commits that
   came after the merge with `git log <merge>..origin/main -- <its files>`.
   - When later work uses what the revert removes, do not merge it. Open a pull request
     that fixes the test instead. `variance ask uses --name <name>` lists the files that
     import a name.
   - When the revert deletes a migration, give it to a person. The data stays as the
     migration made it, and the repository does not show whether it ran.
4. **Its own checks passed, and one of them ran the test.** Wait for
   `gh pr checks <revert> --watch`, then find the test's file in the log of the job that
   runs it. A selection can leave the file out, and a check that did not run it
   shows nothing about it. When the merge added the test, the revert removes it: look
   instead for the job that failed on `main`, and check that it passes on the revert.
   Checks that wait for an approval have not run: somebody with write access approves
   them first.

## Merge it

Approve, where the branch requires it, then merge:

```bash
gh pr review <revert> --approve
gh pr merge <revert> --squash
```

Use the merge method the repository allows: `--squash`, `--merge` or `--rebase`. On
a branch with a merge queue, leave it out, and the command puts the pull request in
the queue. Never pass `--admin`, which skips the checks and the queue. When GitHub
refuses because you lack a permission, give the revert to a person who has it.
When the revert conflicts with later work, fix the test in a pull request instead.

## After it is merged

Wait until the revert is merged, then for the first finished run of `main` whose commit
contains it. A merge queue can land several pull requests in one run. Find the test in
its log. A run that was cancelled shows nothing, and nor does one that left the test out:
take the next one.

```bash
gh pr view <revert> --json state,mergeCommit
gh run list --branch main --workflow <workflow> --limit 20
```

- **The test passes, or the revert removed it and its job passes.** Tell the author, on
  the pull request that was reverted: the test, the command that runs it, and the
  revert. Then the change can come back, fixed, as an ordinary pull request:
  `gh pr revert <revert> --draft` opens it as a draft, still without the fix. Push the
  fix to its branch, then mark it ready with `gh pr ready <new pull request>`. Do that
  yourself when you can fix it and the author has not started.
- **The test still fails.** Keep the revert: the search ran the test with that change and
  without it, and a later red run does not undo that. The action searched the new run
  too, so read its verdict in the summary of the failed job:
  - `flake`: run the failed job again, once. If the test fails again, compare a passing
    and a failing run with `story --compare outcome`, and fix what differs in a pull
    request of its own.
  - `commit`, and it names another merge: answer the revert the action opened, from the
    first step. When the summary says why it opened none, fix the test in a pull
    request.
  - `commit`, and it names the merge you reverted: a later merge breaks the test too,
    and the search cannot name it. Run the test on the commits between the two, find that
    merge, and fix it in a pull request.
  - `environment`, `order`, `undecided`, or no verdict: read the log, and fix the cause
    when it is in the repository.

  Give the failure to a person when you cannot make the test fail yourself, or when the
  cause is outside the repository. Say what you ran and what it showed.

## When to stop

- **After one failure you gave to a person.** Merge no other revert until they have
  answered, because the branch is red for a reason you could not find.
- **When somebody switches you off.** They revoke every token you can merge with, or
  suspend its app. Revoking only the one that approves is not enough on a branch that
  requires no approval. The action still opens reverts, with its own token, and each one
  waits for a person.
