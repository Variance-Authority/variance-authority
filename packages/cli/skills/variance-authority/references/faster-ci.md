# Make CI faster

Read this when somebody asks for CI, a pipeline or a pull request's checks to
finish sooner. Measure first, name the cause of each delay, report, and stop for
the owner's choice. The measuring and the report need no installation and no
recording.

## 1. Measure, and change nothing

Read the repository's own instructions first: `AGENTS.md`, `CLAUDE.md`, the
contributing guide and the CI workflows. Where they disagree with this reference,
they win.

Then measure the wait a person has, from the last 50 green pull request runs.
On GitHub Actions, with the [GitHub CLI](https://cli.github.com/) signed in and
your workflow's file name in place of `check.yml`:

```bash
gh run list --workflow check.yml --event pull_request --status success --limit 50 \
  --json databaseId,attempt,createdAt,updatedAt --jq 'map(select(.attempt == 1) | {id: .databaseId, min: (((.updatedAt|fromdate)-(.createdAt|fromdate))/60|floor)})
  | sort_by(.min) | "\(length) runs", "median \(.[length/2|floor] | "\(.min) min, run \(.id)")", "slowest tenth from \(.[length*0.9|floor] | "\(.min) min, run \(.id)")"'
```

Restarted runs are left out, because their time includes the wait for a person to
restart them. If the command counts few runs or none, say so in the
report instead of giving a median.

If several workflows are required to merge, a push waits for the slowest of
them, and that is not the same one every time. Add `headSha` to the fields, take
the longest required run of each commit, and find the median and the slowest
tenth of those.

If the repository has a merge queue, measure it too, with `--event merge_group`.

For each of the two runs it names, list how long every job waited for a machine,
and its steps of ten seconds or more:

```bash
gh api --paginate "repos/{owner}/{repo}/actions/runs/<run id>/jobs?per_page=100" --jq '.jobs[]
  | select(.conclusion != "skipped")
  | "\(.name): waited \((.started_at|fromdate)-(.created_at|fromdate))s",
    (.steps[] | select(.completed_at and .started_at)
    | {name, s: ((.completed_at|fromdate)-(.started_at|fromdate))}
    | select(.s >= 10) | "  \(.s)s \(.name)")'
```

Follow `needs` in the workflow to find the chain of jobs that decides when the
run ends. A job outside that chain costs machine time, but making it faster
does not shorten the wait.

Then count the runs that passed only after somebody started them again, and list
them:

```bash
gh run list --workflow check.yml --event pull_request --status completed --limit 200 \
  --json databaseId,attempt,conclusion \
  --jq '"\(map(select(.attempt > 1 and .conclusion == "success")) | length) of \(length) runs passed after a restart",
    (.[] | select(.attempt > 1 and .conclusion == "success") | "  run \(.databaseId)")'
```

A restart does not say why the first attempt failed. Before you blame a test, read
what failed in it with `gh run view <run id> --attempt 1 --log-failed`.

On another CI, take the same numbers from its API or its pages. Write down:

- the median and the slowest tenth;
- the chain, with the time each job in it spends waiting, installing, building
  and testing;
- the share of runs that passed after a restart;
- the slowest test files, from the runner's own report or log.

If the project already records its tests with Variance Authority, the record
names [the slowest test files](orient.md#slowest-tests):

```bash
variance ask slowest-tests
```

## 2. Match each delay to its cause

Use only the rows your numbers show. Start with the largest share of the chain.

| What you measured | Likely cause | Project to propose | How to run it |
|---|---|---|---|
| Waiting, installing or building takes longer than the tests | Too few machines, a missing cache, or repeated work | Fix that first, in the CI configuration; where jobs wait for a machine, more shards make it worse | needs no `variance` |
| One shard ends long after the others | Files are dealt out by count | [Split the suite by recorded time](https://variance-authority.dev/docs/sharding) | [publish main's record](selection-wiring.md#publish-the-mainlines-record), which holds the times, then [combine CI shard records](test-selection.md#combine-ci-shard-records) |
| A small change runs the whole suite | Nothing chooses the tests | [Try selection while every test still runs](https://variance-authority.dev/docs/selection-safety#try-it-before-it-skips-anything) | [selection wiring](selection-wiring.md), then [`variance trial`](test-selection.md#from-the-command-line) |
| Tests are already selected, and a second push takes as long as the first | Each push is compared with main, not with the push before it | [Select from the last push](https://variance-authority.dev/docs/selecting#a-pull-requests-next-push) | [selection wiring](selection-wiring.md) |
| A few test files take most of the test time | Each loads or renders more than it checks | [Make one test cost less](https://variance-authority.dev/docs/optimize-a-test) | [distill](distill.md) |
| A test fails, and passes after a restart with no change | A flaky test | [Find out why a test failed](https://variance-authority.dev/docs/path-test-failure) | [cases that passed on a retry](orient.md#retried-tests), then [story](story.md) |
| The merge queue repeats the pull request's run | The queue runs every test | [Merge many changes a day](https://variance-authority.dev/docs/path-many-merges) | [a selection for the queue's shards](test-selection.md#hand-a-merge-queue-selection-to-its-shards) |

Not every test runner can do every row. Before you propose one that needs
`variance`, find the project's runner in [what each runner
does](https://variance-authority.dev/docs/supported-frameworks#what-each-runner-does) and read the column for that
ability.

## 3. Report, then stop

Write at most two pages, in this order:

1. **The answer**: one sentence with the wait today and what causes most of it.
2. **The numbers** from step 1, each with the command or run it came from.
3. **The projects**, largest gain first. For each: the delay it removes, the
   time you expect to gain, the work, which failures CI could then miss, and
   whether it needs Variance Authority installed.
4. **What to leave alone**, and why.
5. **What you could not measure.** Say so rather than estimate it.
6. **The first three projects** you recommend, and a question: which should I do?

Mark every expected gain as an estimate, and say how you got it. A project can
shorten the wait by no more than the time its jobs take in the chain, and by less
when another chain is nearly as long. Installing a package, changing a
workflow and deleting a test are all projects, so none of them happens before
the answer.

## 4. Do one chosen project at a time

Open one pull request for each project, follow what the table links, and
leave the merge to the owner.
These rules hold for all of them:

- **Measure the same way after.** Once the change is merged and 50 pull request
  runs include it, run the commands from step 1 again and report both numbers.
  Before that, compare single runs and call the result provisional. If the wait
  did not get shorter, say so and propose to undo the change.
- **Compare selection before it skips.** In
  [a trial](https://variance-authority.dev/docs/selection-safety#try-it-before-it-skips-anything) every test still
  runs, and the report names the failures selection would have missed and how
  many failing pull requests it was counted over. A trial needs the whole suite
  in one job: finish it before you split the suite, and if the suite is already
  split, run the trial in a job of its own that is not.
- **Keep the names of required checks.** A job that is split or renamed can leave
  a required check that never reports, and nothing merges.
- **Keep a complete run on the main branch.** It
  [finds what a skipped test hid](https://variance-authority.dev/docs/selection-safety#the-whole-run-on-main-catches-what-a-skip-hid).
- **Do not delete a test because another one runs the same lines.** Break the
  code on purpose and check that a test you keep fails.
  [Own fewer tests](https://variance-authority.dev/docs/own-fewer-tests) shows how to find the candidates.
- **Never gain time by hiding a result**: no skipped test, lower coverage
  limit or added retry that the report did not name.
