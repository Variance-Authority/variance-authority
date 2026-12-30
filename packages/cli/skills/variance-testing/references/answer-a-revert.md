# Answer a revert opened for a red main branch

`Variance-Authority/action/revert` opened a pull request that reverts one merge,
and its text names the tests that fail with the merge and pass without it. The
action never merges it. These steps decide whether to, and prove that it worked.
They have not been followed from start to end on a real repository.

You need two identities on GitHub. Nobody can approve their own pull request, so
the token that approves belongs to another account or app than the one that opened
the revert.

## Before you merge

1. **The branch is still red for this reason.** Find the newest finished run of
   the workflow that failed, and read whether it still fails a test the revert names:

   ```bash
   gh run list --branch main --workflow <workflow> --status completed --limit 1
   gh run view <run id> --log
   ```

   If the test ran there and passed, close the revert.
2. **Nobody else is fixing it.** `gh pr list` shows no other open revert, and no
   open pull request that fixes the same test. If a fix is open, leave the choice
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
   shows nothing about it. Checks that wait for an approval have not run.

## Merge it

Approve as the second identity, then merge:

```bash
gh pr review <revert> --approve
gh pr merge <revert> --squash
```

On a branch with a merge queue, the last command puts the pull request in the
queue. Never pass `--admin`, which skips the checks and the queue. When GitHub
refuses, give the revert to a person.

## After it is merged

Wait for the run of the revert's own merge commit, and find the test in its log:

```bash
gh pr view <revert> --json mergeCommit
gh run list --commit <merge commit> --workflow <workflow>
```

- **The test passes.** Tell the author, on the pull request that was reverted: the
  test, the command that runs it, and the revert. To land the change again, the
  author runs `gh pr revert <revert>`, pushes the fix to the branch that makes, and
  merges it once the test passes.
- **The test still fails.** Another merge may break it too, so find out before you
  undo anything: [`variance culprit`](../SKILL.md#find-why-a-branch-went-red) with
  `--run` and the new run. If it names another merge, keep this revert: the action
  opens the next one. If it names none, put the change back with
  `gh pr revert <revert>`, through the same checks and approval, and give the failure
  to a person.

## When to stop

- **After one revert you had to put back.** Merge no other until a person has read
  why the search named that merge.
- **When the break is `undecided`.** Assign it to somebody, with the link to the run,
  and revert nothing: no merge was shown to cause it.
- **When somebody switches you off.** They revoke every token you can merge with, or
  suspend its app. Revoking only the one that approves is not enough on a branch that
  requires no approval. The action still opens reverts, with its own token, and each one
  waits for a person.
