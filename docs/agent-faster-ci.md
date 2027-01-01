# Have an agent make CI faster

Give this page to a coding agent and it measures where your CI spends its time,
names the cause of each delay, and stops with a short report of projects, each
one a change that would shorten the wait. You choose which it does. Each one is
then measured against the same numbers, and the report says what it could hide
before you agree to it.

Start the agent in your repository with this prompt:

```text
Read https://variance-authority.dev/docs/agent-faster-ci/index.md and follow it
in this repository. Change nothing until I have chosen from your report.
```

The rest of this page is written to the agent. The report needs no installation.
Some of the projects it can propose need [Variance Authority](README.md), which
records the code each test runs and how long it took; the table in step 2 marks
them.

## 1. Measure, and change nothing

Read the repository's own instructions first: `AGENTS.md`, `CLAUDE.md`, the
contributing guide and the CI workflows. Where they disagree with this page,
they win.

Then measure the wait a person has, from the last 50 green pull request runs.
On GitHub Actions, with the [GitHub CLI](https://cli.github.com/) signed in and
your workflow's file name in place of `check.yml`:

```bash
gh run list --workflow check.yml --event pull_request --status success --limit 50 \
  --json startedAt,updatedAt --jq 'map((.updatedAt|fromdate)-(.startedAt|fromdate))
  | sort | "\(length) runs: median \(.[length/2|floor]/60|floor) min, slowest tenth from \(.[length*0.9|floor]/60|floor) min"'
```

On Variance Authority's own repository it printed:

```text
50 runs: median 10 min, slowest tenth from 19 min
```

For one run near the median and one from the slowest tenth, list how long each
job waited for a machine, and its steps of ten seconds or more:

```bash
gh api "repos/{owner}/{repo}/actions/runs/<run id>/jobs?per_page=100" --jq '.jobs[]
  | select(.conclusion != "skipped")
  | "\(.name): waited \((.started_at|fromdate)-(.created_at|fromdate))s",
    (.steps[] | select(.completed_at and .started_at)
    | {name, s: ((.completed_at|fromdate)-(.started_at|fromdate))}
    | select(.s >= 10) | "  \(.s)s \(.name)")'
```

Follow `needs` in the workflow to find the chain of jobs that decides when the
run ends. A job outside that chain costs machine time, but making it faster
does not shorten the wait.

Then count the runs that failed, were started again and passed:

```bash
gh run list --workflow check.yml --event pull_request --limit 200 --json attempt,conclusion \
  --jq '"\(map(select(.attempt > 1 and .conclusion == "success")) | length) of \(length) runs passed after a restart"'
```

On another CI, take the same numbers from its API or its pages. Write down:

- the median and the slowest tenth;
- the chain, with the time each job in it spends waiting, installing, building
  and testing;
- the share of runs that passed after a restart;
- the slowest test files, from the runner's own report or log.

If the project already records its tests with Variance Authority, the record
has the last two:

```bash
npm exec -- variance ask slowest-tests
npm exec -- variance ask retried-tests
```

[Find the tests close to their limit](agent-cli.md#find-the-tests-close-to-their-limit)
explains the first answer.

## 2. Match each delay to its cause

Use only the rows your numbers show. Start with the largest share of the chain.

| What you measured | Likely cause | Project to propose | Needs Variance Authority |
|---|---|---|---|
| Waiting, installing or building takes longer than the tests | Too few machines, a missing cache, or repeated work | Fix that first, in the CI configuration | no |
| One shard ends long after the others | Files are dealt out by count | [Split the suite by recorded time](sharding.md) | yes |
| A small change runs the whole suite | Nothing chooses the tests | [Try selection while every test still runs](selection-safety.md#try-it-before-it-skips-anything) | yes |
| Tests are already selected, and a second push takes as long as the first | Each push is compared with main, not with the push before it | [Select from the last push](selecting.md#a-pull-requests-next-push) | yes |
| A few test files take most of the test time | Each loads or renders more than it checks | [Make one test cost less](optimize-a-test.md) | yes |
| Runs pass after a restart | A flaky test | [Find out why a test failed](path-test-failure.md) | yes |
| The merge queue repeats the pull request's run | The queue runs every test | [Merge many changes a day](path-many-merges.md) | yes |

[Supported frameworks](supported-frameworks.md#record-which-tests-ran-each-line)
lists the package each test runner needs. Check that the project's runner is
there before you propose a row marked yes.

## 3. Report, then stop

Write at most two pages, in this order:

1. **The answer**: one sentence with the wait today and what causes most of it.
2. **The numbers** from step 1, each with the command or run it came from.
3. **The projects**, largest gain first. For each: the delay it removes, the
   time you expect to gain, the work, and what could go wrong.
4. **What to leave alone**, and why.
5. **What you could not measure.** Say so rather than estimate it.
6. **The first three projects** you recommend, and a question: which should I do?

Mark every expected gain as an estimate, and say how you got it. A project can
shorten the wait by no more than the time its jobs take in the chain, and by less
when another chain is nearly as long. Installing a package, changing a
workflow and deleting a test are all projects, so none of them happens before
the answer.

## 4. Do one chosen project at a time

Open one pull request for each project, and follow the page the table links.
These rules hold for all of them:

- **Measure the same way after.** Once the change is merged and 50 pull request
  runs include it, run the commands from step 1 again and report both numbers.
  Before that, compare single runs and call the result provisional. If the wait did not get
  shorter, say so and propose to undo the change.
- **Compare selection before it skips.** A trial runs every test and notes what
  selection would have skipped. Report how many failing runs it saw as well as
  how many failures selection would have missed. No misses in a
  few failures proves little.
- **Keep a complete run on the main branch.** It
  [finds what a skipped test hid](selection-safety.md#the-whole-run-on-main-catches-what-a-skip-hid).
- **Do not delete a test because another one runs the same lines.** Break the
  code on purpose and check that a test you keep fails.
  [Own fewer tests](own-fewer-tests.md) shows how to find the candidates.
- **Never gain time by hiding a result**: no skipped test, lower coverage
  limit or added retry that the report did not name.

[Make CI faster](path-faster-ci.md) explains to a person the order in which
splitting, selection and the next push build on each other.
