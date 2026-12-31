# Ask about the code and its runs from the command line

`variance ask` answers an agent's questions from a shell, with no client
configuration. Questions about the code read the published [source index](source-index.md).
Build it with `variance index`, then ask `variance ask packages` to see what
each package publishes and how much of it other packages import. Questions about a
run read the report it wrote, or the report CI published for your branch or
mainline when none is on disk: start with `variance ask summary`. Other
questions read a suite that is still running, or how long each part of the suite
took on the mainline's last build, and `variance distill` reads one finished
test's [Eyes](eyes.md) and [Sense](../packages/sense) evidence. Each command
calls the same analyzer its MCP counterpart calls.

## Find out what may be asked

```bash
npm exec -- variance ask
```

The listing names each question, the arguments it takes, and what it answers.
It reads no configuration, so it is available before a run exists. For commands
outside `ask`, see the [CLI reference](cli-reference.md#commands).

## Start with the code: no run needed

[Install the CLI and build the index](agent-workspace-api.md#connect-your-agent)
before asking a source question.

```bash
npm exec -- variance ask packages
```

With no name or path in hand, use `packages` to count imports by specifier,
`orient` to see the package map, or `gaps` to find undocumented names other
packages import. These questions read the published index for the checkout.
They need no report or configuration. After an edit, run `variance index`,
then ask again.

For each specifier, `packages` counts the names that at least one other
package imports. Use `uses` to see the file and line of each import.
Here is part of a `packages` answer.

```text
Published entries, one row per import specifier:
@acme/ui — 12 names, 9 imported elsewhere, 7 documented
@acme/ui/button — 3 names, 3 imported elsewhere, 1 documented

1 package that declares no entry is imported by path, most names first:
  @acme/legacy — 14 names from 3 of its files

Narrower questions:
  variance ask entrypoint --package @acme/ui
  variance ask entrypoint --package @acme/legacy
```

Each row in the first block is a specifier, what one import line names. Pass it
whole to list the names it opens, most imported first:
`variance ask entrypoint --package @acme/ui/button`. Each indented row is a
package other packages import files of. Under a package that declares no entry,
such as `@acme/legacy`, the import names a file, such as
`@acme/legacy/src/format`, because there is no entry to name, and it is an
import by path. Under a package that declares an entry, the import reaches past
that entry, and it is a deep import. A package whose declared entry the reading
could not follow to a source file, such as a `main` naming a build output the
checkout does not hold, opens no names; the imports that name that entry are
counted apart, and only an import past every entry it declares is deep.

Each list shows its first 20 rows; a heading above one counts all of it. A list cut
short ends with how many rows it left and the `--offset` that shows the next
page, such as ``48 more not shown; `--offset` 20 shows the next 20.`` One
`--offset` skips the same number of rows at the top of every list, and
`--limit` sets how many each shows.

Pass the package's name to count those imports per file, the file the most
files import first: `variance ask entrypoint --package @acme/legacy`. Each row
of that answer is a specifier. Pass it to count the imports written as that
specifier per name, each name with how many files import it, and
`variance ask uses --name <name> --package <specifier>` lists the importer's
file and line for one name. A package with ten thousand importers answers in
one row per file, and a specifier in one row per name, never one line per
import. Asked by the name of a package that declares an entry, `entrypoint`
lists the names its main entry opens and then counts the imports past it the
same way. A package whose `exports` opens only subpaths has no main entry, so
asked by its name it lists the specifiers it opens instead. The answer ends
with the narrower questions it has.

## Find a name in the source

When you can describe what you need, a function, a type or a package, but do
not know its name, the name is in the source:

```bash
npm exec -- variance ask search --query viewport
npm exec -- variance ask search --query viewport --from packages/app/
npm exec -- variance ask symbol --name Viewport
npm exec -- variance ask uses --name collect --from packages/cli/src/index.ts
```

`search` tells you what a thing is called, where it is written, and how to
import it. You ask for one of two reasons. To use it, you need an import line:
the specifier a manifest publishes, or a deep import of the file that declares
it. `--from` keeps the names the code at your path already depends on. To
change it, you need the declaration's `file:line` and the code that depends on
it. `--to` keeps the names in that code.

It also lists the recorded test cases whose names hold your words, so a test is
found by its title. Those come from each suite's last run, not from the source.

It answers in two sections: the names a manifest publishes, then the names
the source exports without publishing. Several words also match a name
written in them, each word by its start or its stem, so `instrumenting
modules` answers `instrumentModule`. In both sections a name holding your
words comes before a doc that opens with them, and that before a doc that
says them further down; the published names are then ranked by how many
packages import them. When neither holds your words as written, two more
follow, each labelled as the reading it is and both before any installed
package: the names and files holding most of your words, matched by
stem, a file by its name and the doc it opens with, ranked by how many of
your words each holds — in its name over its doc, and its doc over the
parameters and types its signature writes, which add to a name your words
reached and reach none on their own — then by how many its name holds, then by how much of
your phrase its doc writes; then the names your words reach written apart or one character off,
exported or kept to their file. So `tsconfig custom conditions` answers
`customConditionsFor` before the bundlers that also say those words, and
`loose reading` answers `packages/help/src/tools/loose.ts`.

These sections are candidates, not every match; `git grep -i <word>` prints
every tracked line that writes the word.

`symbol` prints one name's import line, declaration, signature, documentation
and consumers; `uses` prints every import site, ordered by how much path it
shares with `--from`; `gaps` lists the published names anybody imports that
nothing documents.

To read the answer as data, add `--format json`:

```bash
npm exec -- variance ask search --query viewport --from packages/app/ --format json
```

Each section has a `total`, which counts the section's rows, shown or not, and
`shown`, which holds the rows the text would print. A published row carries
`specifier`, `at`, the first paragraph of its documentation as `summary`, and
`inArea` when you gave a start point. An exported row carries `at` and `line`. A section that was not run
is missing: `described` and `loose` are present only when the other two are
empty, a `described` row carries the `words` of yours it holds and a `source`
of `published`, `exported`, `declared` or `file`, and is never repeated in `loose`, and
a refused
start point returns `refused` with no sections. Only `search` answers in JSON.

These questions read the published index the same way `packages` does. `--from` and
`--to` are a path in the source tree, answered from what it reaches or what
reaches it. `locate` is the run question that finds a subject by the names the
run saw, and its `--from` and `--to` mean the same thing. Carry the path into
`search` when the ticket, editor or stack trace already supplied one: the words
find candidate names and the import graph removes candidates outside that
relation. Then ask `symbol` and `uses` only for the name that remains. The graph
is at file and module level; it does not record function calls. The reading,
its caches and what an answer does and does not show are one boundary,
whichever transport carries the question: [inspect the workspace public
API](agent-workspace-api.md).

## Ask a finished run, from the summary outward

The examples below are one run of three subjects, `card/summary`,
`card/compact` and `badge/standalone`, after an edit meant to give `Button`,
`Badge` and the `Tooltip` arrow a new accent colour and to tighten `Card`.

### Read the summary

```bash
npm exec -- variance ask summary
```

```text
3 subject(s) observed, ephemeral run at 2026-10-09T07:22:06.033Z
rendered by playwright-chromium (chromium@151.0.7922.34, darwin/arm64, 1x)
3 changed
names of 3 subject(s) written down over 8 field(s); `variance_locate {query}` finds a subject from a description

[changed] card/summary — Button: 3,402 pixels differ across 1 strong region in Button, and 1 faint region, 1 changed in shape and 1 only in colour
    change=images/card%2Fsummary.change.png diff=images/card%2Fsummary.diff.png before=images/card%2Fsummary.before.webp
[changed] card/compact — Button: 2,825 pixels differ across 1 region in Button, its shape changed
    change=images/card%2Fcompact.change.png diff=images/card%2Fcompact.diff.png before=images/card%2Fcompact.before.webp
[changed] badge/standalone — Badge: 1,017 pixels differ across 1 region in Badge, only its colour changed
    change=images/badge%2Fstandalone.change.png diff=images/badge%2Fstandalone.diff.png before=images/badge%2Fstandalone.before.webp

coverage: every planned subject was observed.
findings: none in 3 inspected subject(s).
```

Start here. The summary counts planned subjects that were not observed as well
as the observations that produced a verdict, so silence cannot be mistaken for
a clean run. Each line in brackets is one subject: its verdict, then its id.
The id is whatever your stories or collector named the subject, and you pass it
whole to every question that takes a subject: `--subject card/summary`. The
component names after the id are what `--component` takes.

The report is the configured one unless report paths follow the question, in
which case those are read and merged — the same selection `variance report`
takes, for the same sharded runs. When the configured report is not on disk,
`ask` answers from the report CI published for your branch or mainline, and
the answer opens with the line and commit it read; the CLI's page says
[which record that is](cli-reference.md#a-checkout-with-no-run-of-its-own).

### Check the run against what you meant to change

If you made the edit, you write the claims file yourself, from what you meant
to change, ideally before the edit. No command writes it: it records your
intent, and the run cannot know that. A file built from the component names the
run printed scores the run against itself. The file for
the edit above names each component it meant to change, as your source names
it, and bounds `Button` to one subject:

```json
{
  "claims": [
    { "root": "component:Button", "reason": "new brand accent on the primary action", "maxSubjects": 1 },
    { "root": "component:Badge", "reason": "new brand accent on the status pill" },
    { "root": "component:Card", "reason": "tighten the gap between the avatar and the action" },
    { "root": "component:Tooltip", "reason": "arrow follows the new accent" }
  ]
}
```

```bash
npm exec -- variance ask adjudicate --claims claims.json
```

```text
An edit you declared did not take. Fix that before reading anything else.
4 claim(s): 1 delivered, 1 undelivered, 1 overreached, 1 unobservable. 1 unclaimed change(s).

  [undelivered] component:Card
      declared (tighten the gap between the avatar and the action) and `Card` rendered in 2 subject(s) — card/summary, card/compact — and did not change. The edit did not take: wrong file, a dead branch, a rule something else overrides, or a stale build.

  [unobservable] component:Tooltip
      declared (arrow follows the new accent) and this run never rendered `Tooltip` in any subject, so nothing here is evidence about it either way. Check the subject selection, or whether provenance names this component.

  [overreached] component:Button
      declared (new brand accent on the primary action) and delivered, but reached 2 subject(s) against the 1 declared — the change is the intended one, its reach is not.
      examples/agent-claim/src/system.js:28

  [delivered] component:Badge
      declared (new brand accent on the status pill) and delivered: component:Badge changed in 1 subject(s): badge/standalone.
      examples/agent-claim/src/system.js:38

  [unclaimed] Avatar
      Avatar moved and no claim covers it — 1 subject(s), 577 pixel(s), nothing it can settle on its own
      examples/agent-claim/src/system.js:48
```

`Card` is the answer no comparison of images gives: you declared it, it
rendered in two subjects, and it did not change, so the edit to it never
landed. Fix that first and run the suite again. `variance adjudicate` runs the
same check and exits `1` when something needs review. The four claim
verdicts, `delivered`, `overreached`, `undelivered` and `unobservable`, are
defined in [verdicts](information.md#verdicts). An `unclaimed` line is a change
no claim names. The claims file's other forms are in
the `variance-authority` skill the CLI ships, described
[below](#point-an-agent-at-it).

### Group what changed, then narrow

If the summary names changes, ask `changes` before opening an individual
subject: it groups subjects under the distinct changes behind them, so a token
edit that reached forty stories is one decision rather than forty. Each change
names its component and file where the run resolved them, a pixel-shape group
where it did not, and, where one exists, the `variance accept --shape` digest
that settles it.

Narrow to `describe`, `explain-verdict`, `trace-component`, `findings`,
`composition` or `variations` once a subject or a component is in question, for
example `variance ask describe --subject card/summary`. Ask `changelog` last,
before proposing an `accept`: it takes the same `--shape` digest and previews
what acceptance would write into the baseline record.

## Compare a run with the one before it

```bash
npm exec -- variance ask diff
```

`diff` compares the current report with the report the previous question was
answered from. An MCP connection keeps that state in memory for as long as it
lasts; a command line is a new process per question, so the report each answer
was read from is recorded beside that report as `asked.json`. It is
replaced after every successful answer and never after a refusal, which is what
lets a re-run be compared against what was actually read.

## Ask a suite that has not finished

A completed run leaves a file any process can open whenever it likes. A suite in
flight leaves nothing, and the only copy of what its tests announce is in the
memory of whatever was listening at the time — so start the listener first:

```bash
npm exec -- variance watch
```

It prints the address the suite has to be started with, and stays up:

```
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:54321
```

Start the suite with that exact assignment in its environment, then ask from
another shell:

```bash
npm exec -- variance ask self --at http://127.0.0.1:54321
npm exec -- variance ask run-signals --at http://127.0.0.1:54321
npm exec -- variance ask waiting --at http://127.0.0.1:54321
npm exec -- variance ask test-signals --test 'checkout settles' --at http://127.0.0.1:54321
npm exec -- variance ask ran --at http://127.0.0.1:54321
```

`--at` defaults to `VARIANCE_AUTHORITY_VANTAGE`, so a shell that already exports
it for the suite needs nothing extra. Ask `self` first: it reports where the
watcher is listening and what it has received, which is what separates a suite
that reported to a different address from one that has not started.
`ask ran --at` lists what an application reporting to the same address ran for
each request made by hand; [watch an application you use by
hand](vantage.md#watch-an-application-you-use-by-hand) covers what it needs.
`ask waiting` lists tests paused at `await variance.observe()`. The
[MCP watcher](agent-live-run.md#ask-the-same-questions-from-either-entrance)
can also release them with `variance_continue`.
`ask diff --at` requires `variance.config.json` and compares the current
reading with the previous one in the watcher's memory.

The specs must import a test extended with `varianceFixtures` or
`varianceVantageFixtures`, and the watcher must be listening before the suite
starts. The environment variable alone does not install the fixture. That
instrumentation, the ordering rule, and what the answers may be read to mean are
one boundary, whichever transport carries the question: [inspect a live
run](agent-live-run.md).

## Find the tests close to their limit

```bash
npm exec -- variance ask slowest-tests
npm exec -- variance ask slowest-tests --from packages/checkout/
npm exec -- variance ask slowest-tests --over 3s --from packages/checkout/
```

A test at 4.9 s of a 5 s limit has 0.1 s to spare, and a test at 40 s of 60 s has
20 s, so `slowest-tests` ranks by how much of its limit each case ran. Each
suite's answer opens with the record it read: whose it is, at which commit, and
how long ago its latest run landed. A figure is that run's reading, not an average.

Then come the cases closest to their limit, each as its run and its limit, and
the test files and cases the run spent longest in. A row states the two figures
and judges neither: the run spans hooks and every attempt, the limit one
attempt, so a passing case can read above its limit.

A case whose slowest statement held a millisecond or more carries it on the
next line in each list that names it, as
`slowest statement <file>:<line>, 1.2 s, 86% of the case`: the file and line,
the time that statement took on the real clock, and its share of the case.
After it, `; as it ended: load 16.25, RSS 300 MiB, 0 MiB free, 31 nodes added`
gives what surrounded the statement as it ended: the machine's 1-minute load
average, the test process's resident memory, the machine's free memory, and the
nodes it added to a jsdom or happy-dom page. A figure that was not read is left
out, never printed as 0. Each is one reading on one run, so it can tell you the
machine was busy, but not that the test is slow or flaky.

Vitest, Jest and Rstest time every statement of the case's own body, unless
`cadence: false`. A case without times lists on one line.

`--from` keeps the tests under the paths you name, and `--to` the tests that
ran code in them. `--over 3s` keeps the cases that ran at least that long, counts
the rest and leaves the files out. A case with no recorded limit is counted beside
the ranking, and a record older than the column says so and lists its cases by
time alone.

## Find the tests that failed and then passed

```bash
npm exec -- variance ask retried-tests
npm exec -- variance ask retried-tests --limit 50
```

A runner that retries a failing test reports the last attempt, so a test that
failed once and passed on the retry is a pass in its report. The
[execution record](execution-record.md) keeps how each attempt of every case
ended, and `retried-tests` lists the cases whose attempts ended differently in
the recorded run:

```text
Read this checkout's record at 3f9c2a41d07b, landed 3 days ago, node_modules/.cache/variance-authority/test-selection/coverage.bin.

Ended differently across attempts:
  src/checkout/total.test.ts  total > pays once  (limit 5.0 s)
    attempt 1  failed  1.3 s  src/checkout/total.test.ts:7  expected 1 to be 2
    attempt 2  passed  3 ms
1 of 1 case(s) shown; 2 other retried case(s) ended the same way every attempt.
```

Each suite's answer opens with the record it read: whose it is, at which commit,
and how long ago its latest run landed. A case is listed with its limit and
every attempt: how it ended as the runner says it and, where the runner says
them, how long it ran, the frame inside the checkout and the message it failed
with. Jest and Rstest time no single attempt, and Jest names what an earlier
attempt failed with only under
`jest.retryTimes(n, { logErrorsBeforeRetry: true })`. An attempt whose worker
died before the runner said how it ended reads `ended unreported`. The
attempts are what the one run recorded.

The record keeps what each attempt of a retried case reached, so under its
attempts a case is listed with what told its runs that passed from those that
threw, the attempts among them: a region only one side reached, or one both reached but charged
to a different line of the test. Each is the first in file and line order, with
a count of the rest, and the command that lists them all:

```text
  src/checkout/total.test.ts  total > pays once
    attempt 1  failed  src/checkout/total.test.ts:9  expected 0 to be 3
    attempt 2  passed
    one run on a side: what differs below may be a run that went another way, not the outcome
    reached only when it threw: cachedRate  src/checkout/total.ts:4-6
    reached only when it passed: fetchRate  src/checkout/total.ts:12-15
    compare them: variance story --compare outcome --file src/checkout/total.test.ts --name 'total > pays once'
```

What one side reached and the other did not is the likely cause. The comparison
reads the case's earlier runs the record still keeps beside the attempts, and
a region that differs between runs of one end is left out and counted. Where
an end has one run, as one retry with no earlier run has, the first line under
the attempts says so: a region can be listed that another run of that end
would not reach. Where each end has two runs or more, earlier ones included,
the line is not printed. Runs that no region and no test-line charge separates
say so, and name `VARIANCE_AUTHORITY_STORY=1`: run the test with it to
record the order of what each attempt did, and the same command compares the
stories. Under Jest, an attempt the runner gave up on at its timeout is not
told from its retry, because Jest does not say where a retry begins; Vitest,
Rstest and Playwright do, and keep it apart. Where the attempts were not kept apart, what the line names comes from
the earlier runs alone, and no line is printed where those hold no run of
each end. A test whose run reached code past a process boundary, a server
its requests reached, keeps its attempts joined the same way: that code is in
none of them apart. The attempts are kept apart where the runner lands its own run; a
record landed from shards by `variance journeys <shards…>` keeps their union, as before.

The record also keeps the earlier runs of a case that ran again over the same
code, such as a test run again before any file it reads changed. A case that passed in one of those
runs and threw in another is listed after the attempts, with how many runs read
each end and the command that compares them:

```text
Ended differently across runs over the same code:
  src/cart/add.test.ts  add > merges lines  passed 2 runs, threw 1 run
    compare them: variance story --compare outcome --file src/cart/add.test.ts --name 'add > merges lines'
1 of 1 case(s) shown.
```

A case listed under its attempts is not listed again here. A record that kept
no case run both ways says none, and one written before runs were kept prints
no such list.

A record that kept no attempts says so and lists nothing, which is different
from a record whose run retried no case: its runner reports no attempts, as a
Vitest older than 4.1 does, or a shard of the run kept none, or the run carried
cases from a record that kept none. Only the runner's
own attempts are listed: Vitest's `retry` and `repeats`, Jest's
`jest.retryTimes`, Rstest's `retry` and Playwright's `retries`. Rstest's
`repeats` are not attempts. A case the
record does not hold has none, as every case of a file recorded as a whole.

## Find the checks a passing test did not run

```bash
npm exec -- variance ask not-run
```

A test that passed says only that nothing it ran failed. A Playwright test that
declares its check with the annotation `variance:check` and runs it as a step of
the same title is recorded with the checks each attempt entered, as
[Declare what a test checks](../packages/playwright-test/README.md#declare-what-a-test-checks)
sets up, and `not-run` names each one an attempt passed without:

```text
Declared checks not executed:
  expected check create-event/submitted-title did not execute in case create event > submits the form (tests/create-event.spec.ts:42, project chromium), which passed
0 declared check(s) entered.
Scope: project chromium; a case outside it was not asked about.
```

The scope is what the run covered: its projects, `grep` and shard. A case
outside it was not asked about and is not named. A run stopped before its runner
ended it names no check, and a record that kept no checks says so rather than
that every check ran.

## Find where the suite's time goes

```bash
npm exec -- variance ask costs
npm exec -- variance ask costs --limit 20
npm exec -- variance ask costs --from packages/checkout,src/card.stories.tsx
npm exec -- variance ask costs .variance/report.json
```

Every run times each subject from its first collection to its verdict, and the
next run places its shards on those times. `costs` reads the same numbers back:
the files that took longest in total, each with its subject count, and then the
slowest subjects, each with the file that declares it. Ask it before you narrow
a local loop, split a file of stories, or wonder why one shard finishes last.

With no report named, it reads the times the mainline's last build published
with `variance share --publish`. Those cover the whole suite, whereas the run on
your machine is usually the slice a change selected. The first line names the
commit the times belong to and how far your checkout is from it. When the
mainline has published none, the command prints that and does not fall back to
your last local run. Name a report to read that run's own times instead.

`--from` narrows the answer to the subjects declared in the files you name, or
in files under the directories you name. The first line then gives both totals,
the scope's and the whole run's, so you can see what share of the suite the
scope costs. A scope that holds no timed subject is answered with the
directories that hold the most time, not with an empty table.

A subject the run could not time is left out of the list, never counted as zero.
A subject whose collector names no file is listed with the subjects and counted
under the file table's heading. A path scope cannot hold such a subject, so a
scoped answer counts it in the first line instead.

## Distill one completed test

```bash
npm exec -- variance distill --file test/checkout.spec.ts --test 'checkout > submits'
```

This command does not read `variance.config.json` beyond its declared suites. It
reads one case out of the checkout's record, the declared suite's that `--suite`
names, or the one `--execution` names, and combines the case's authored AAA
attention, React update initiators and covered source for every attempt the
record keeps. `--test` takes the case's id or its whole title, its `describe` blocks and
its name joined with ` > `, and `--file` the test file's path, relative to the checkout or absolute; more than one fitting case
is refused with their ids. A record without Eyes journals still gives the
covered source; the absent attention is not replaced by an empty one. The deterministic
reading and the skill's counterfactual verification loop are described in
[distill a test](distill.md).

## Arguments are per-question

Bare `variance ask` lists the questions, each with its arguments and the first
sentence of what it answers, and `variance ask --help` prints help. A question's
whole description is the one its MCP tool carries at `tools/list`.
Question arguments such as `--query` and `--to` require a question first:
`variance ask <question> ...`. Without it, the command prints a short diagnostic
and exits `2`.

Each question takes only the arguments its own contract declares. An argument
the question does not take, or a flag no question takes, is named on standard
error and the question is answered from the rest, exit `0`. The line says the
answer is what it would be without the flag, because a question answered about the whole
suite when a subject was named reads as correct and is not:

```text
variance: `--subject` is not an argument `variance ask summary` takes, so the answer is what it is without it; it takes none.
```

A missing required argument, a malformed value and a stray word after the
question are still refused, since each changes what the question means. Every
command other than `ask` refuses an unknown flag.

```bash
npm exec -- variance ask describe --subject story:card
npm exec -- variance ask changes --component Toggle
npm exec -- variance ask findings --rule control-without-name
npm exec -- variance ask changelog --shape v1:8f2c
```

## An answer is not a verdict

Every answer exits `0`, including one that describes changes. Reading a run and
gating on it are separate acts: `variance run`, `variance report` and `variance
adjudicate` exit `1` when something needs review, and an agent working through
several questions would otherwise collect a failure for each one. A crash or an
operator error is `2` in every case.

Asking never renders, never re-runs and never promotes a baseline. Some answers
contain the exact command that would settle a reviewed change; producing that
command is evidence, and running it stays an explicit act by whoever owns the
review loop.

## Point an agent at it

`@variance-authority/cli` ships two skills, under
`node_modules/@variance-authority/cli/skills/`:

- **`variance-authority`** covers reports, watchers and connections, choosing
  which tests to run, and what a workspace publishes, and opens a reference
  file for each only when the question needs it.
- **`variance-testing`** is the order to ask in while you change code or write,
  fix or debug a test: which test to turn red first, which tests stand on a
  line, what an edit needs to run, where a failing or flaky test went, what a
  change or a file's tests left untested, and how much of a test can go. It
  links the `variance-authority` references for its flags, so link both.

Installing the package puts them on disk; your agent reads a skill only from
its own skills directory, in the project or your home directory. Claude Code
reads `.claude/skills`; most other agents read `.agents/skills`. Link them into
both rather than copying them, so they follow every update:

```bash
mkdir -p .agents/skills && for s in variance-authority variance-testing; do ln -s ../../node_modules/@variance-authority/cli/skills/$s .agents/skills/$s; done
mkdir -p .claude/skills && for s in variance-authority variance-testing; do ln -s ../../.agents/skills/$s .claude/skills/$s; done
```

Without the package, or for an agent these directories do not reach, `npx skills
add https://variance-authority.dev` installs both from the site's skills index,
`/.well-known/agent-skills/index.json`.
Those are the copies from the site's latest deploy: they do not follow the
version you have installed.
`variance-testing` links into `variance-authority`, so install the two together.

An agent opens a skill only when its description matches the task, and it reads
`AGENTS.md` every session. The lines that send it to `variance ask` before it
searches the code are in [finding code through the workspace index](agent-workspace-api.md#point-an-agent-at-it).

`variance doctor` lists which skills your agent can find, reports whether each is
a link or a copy that has fallen behind, and prints the link for any it cannot
find. It never writes the link for you. It needs no `variance.config.json`: with
none, or with one that names none of the five render settings, doctor says
`renderer: not checked` and answers the settings in force, the cache, the skills
and TypeScript.

An MCP connection serves the same report questions as `variance_*` tools, and
`variance-authority-mcp --watch` is the watcher above over stdio. A connection
additionally serves domains kept by the integration that produced them, which is
the one thing a report file cannot answer: [question retained evidence over
MCP](agent-mcp.md). The command contracts are in the
[CLI reference](cli-reference.md).
