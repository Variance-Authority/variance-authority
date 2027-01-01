# CLI reference

`variance` is the command that asks your code and your recorded test runs a
question, chooses the tests a change needs, and runs a visual review. This page
is its full contract: every command, flag, exit code, output format and config
field. To choose a command, start from the
[package page](../packages/cli/README.md); to learn one by using it, follow
[the CLI guide](agent-cli.md).

## Install

Use Node 22.15 or newer.

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance ask
```

Bare `ask` lists the questions and what they take. For source questions,
run `npm exec -- variance index` first. Use `yarn variance` or
`pnpm exec variance` in a project that uses one of those package managers.

To inspect recorded tests, start with the
[supported runner setup](supported-frameworks.md#record-which-tests-ran-each-line).
A running suite or application can report to a [watcher](vantage.md).

## Integrate the CLI

Use the steps below when you want a configured visual run. The CLI asks a
collector to reach and capture the UI states you name, compares them with
approved baselines, and writes the report that CI can check. The report can
name the component and the source line behind a rendered change.

For Storybook, install its collector and a browser. The commands below assume
that the CLI is already installed.

```bash
npm install --save-dev @variance-authority/storybook-collector
npx playwright install chromium
```

For served routes, a sitemap, or a static build, use
[`@variance-authority/route-collector`](../packages/route-collector/README.md).
If an existing Playwright test owns navigation and readiness, use
[`@variance-authority/playwright-test`](../packages/playwright-test/README.md)
to compare from the test. The next step shows the module shape for your own
collector. Workflow steps below use `npx --no-install variance` to call the
installed CLI.

### 1. Write the collector module

`subjects.collector` in the config names a module in your project that
default-exports a collector factory. With a shipped adapter, that module is the
adapter's factory plus your project-specific facts — this is the complete file:

```js
// variance/collector.mjs
import { storybookCollector } from '@variance-authority/storybook-collector';

export default storybookCollector({
  // Only for a story that keeps mounting after Storybook says it rendered.
  ready: { 'checkout--deferred': '[data-testid="checkout-ready"]' },
  // Where components are declared, which is what resolves a component name to
  // `file:line` in the report.
  source: { dirs: ['src'] },
});
```

`@variance-authority/route-collector` is configured the same way from its own
options. A collector you write yourself is a factory the CLI calls once per run,
returning `plan`, `collect` and `close`;
[run visual review from the command line](start-cli.md)
spells out the full shape, and `Collector`, `CollectorContext`, `Plan`,
`PlannedSubject`, `Collected` and `SubjectSource` are type-only exports of this
package. A module whose default export is not a function is refused by path
before anything is collected.

The CLI has no URL for your application. Nothing in the config names an origin,
a port or a server, so start whatever the collector talks to before you run, and
let the collector own the address.

### 2. Add `variance.config.json`

```bash
npx --no-install variance init
```

`init` writes the file at the repository root, whichever folder you run it in.
In it `daemon` is on, as it is with no file, and the settings most projects meet
first are comments: each says what it does, and becomes valid when you remove
the `//` before its name. A file that is there
already is left unchanged, and `init` exits 2. No other command writes the file.

The settings that render your interface are not in it, because a config that
names one of them needs the others too. Add them for `variance run`.

The config declares the observation **profile** (`jsdom` for structure only, or
`chromium` for a full render), viewport, subject source, **retention**
(`durable`, which compares against a saved baseline image, or `ephemeral`,
which compares two images produced within the same run and keeps neither),
baseline backend, renderer identity inputs, and report location. The
[configuration example](#configuration) below is a complete file. The path
passed to `--config` defaults to `variance.config.json`, and relative paths
inside the file resolve against the file's own directory rather than the
working directory.

The file is JSON that may also hold comments (`//` and `/* */`) and trailing
commas. A file that does not parse is refused with exit 2, by its path, line and
column.

`profile` and `browser` are two different choices and the synopsis below shows
only one of them. `profile` sets how much of the page is observed: `chromium`
for a full render, `jsdom` for structure with no layout engine and no animation
clock. `browser` names the engine that paints — `chromium` (the default),
`firefox` or `webkit`. `run --profile jsdom|chromium` overrides the config's
profile for one run; the engine has no flag, because it is part of the identity
a baseline is stored under.

Unknown keys are refused, so a misspelled option cannot run silently against a
different config than the one the operator is reading.

### 3. Diagnose the environment

```bash
npx --no-install variance doctor --config variance.config.json
```

Run this in the same machine or CI image that will execute `variance run`.
Doctor reports what can be checked locally and labels remote renderer checks as
not performed, instead of pretending a network endpoint is healthy.

Doctor starts with the config: the file it read, or `none`, and each setting
that has a default, with the value in force and whether a file set it. This is
a repository whose file holds `"daemon": false`:

```text
config: variance.config.json
  daemon: false, set in variance.config.json
  conventions.next: true, the default
  conventions.react-router: true, the default
  conventions.tanstack-router: true, the default
  typescript.tsconfig: "auto", the default
```

A config that renders also lists the defaults a render uses, such as `browser`
and `locale`. A setting without a default is not listed, and a section that does
nothing until it is written, such as `share`, is listed once a file writes it.
With no config, doctor shows the defaults and exits `0`; a missing file that
`--config` names is refused with exit `2`. In a folder with no config of its own,
below a root that has one, it says `none in this folder` and shows the settings
only the root config may hold: `daemon`, `conventions` and `typescript`.

When the root config declares `suites`, doctor ends with each suite: its kind,
and whether a run has recorded it, read without fetching anything — this
checkout's own record, the mainline's as last fetched, or the primary
checkout's, with the file. A suite no run has recorded says what writes its
first record: its runner's config wrapped by the seam's `withTestSelection`, or
`variance job --suite <name>` for a `job`. When nobody holds a record and a
wrapped runner has run here only over uncommitted edits, the suite says so: a
selection reads a record made at a commit, and a run with the edits committed
writes it. Neither state changes the exit code.

### 4. Run, review, accept, rerun

```bash
npx --no-install variance run --config variance.config.json
npx --no-install variance report --config variance.config.json --format html --embed-images > variance-report.html
```

Stop here and open `variance-report.html`. Review each candidate against the
intended state before you choose a subject id. A first successful durable run
may report subjects as `new` and exit `0`; that status does not approve a
baseline. Accept only a reviewed subject, then rerun normally:

```bash
npx --no-install variance accept --config variance.config.json story:checkout--empty
npx --no-install variance run --config variance.config.json
```

A subject-level failure recorded in the report, a missing subject outcome, or a
change that needs review exits `1`. A run-level operational failure before a usable report exists, such as invalid
configuration or failure to initialize the browser or store, exits `2`. An
unchanged rerun exits `0`.

`run` prints what it found, in the order it decided it:

```
$ variance run --config variance.config.json
42 subject(s) observed, durable run at 2026-08-21T10:14:02.000Z
rendered by playwright-chromium (chromium@131.0.6778.33, darwin/arm64, 1x)
42 unchanged

coverage: every planned subject was observed.

nothing to review
```

Unchanged subjects are counted, not listed; a subject that needs a decision gets
a line of its own with its component. `nothing to review` is printed only from a
run that accounted for every subject it planned — a subject the run meant to see
and could not is named under `coverage:` and takes the exit code to `1`.

`accept --all` accepts the new subjects. A run that also has changed ones is
refused, with both counts, until you add `--include-changed`, because accepting a
changed subject replaces a baseline somebody approved. Keep
`--all --include-changed` out of unattended workflows: it accepts the regression
the run just found. From code, `accept` takes the same choice as
`includeChanged`.

## Commands

```bash
variance run     [--config <path>] [--profile jsdom|chromium] [--subjects <glob>] [--shard <k>/<n>] [--intent <text>] [--run <id> --commit <sha>] [--since <ref>] [--against <ref>] [--suite <name>] [--flakes] [--exit-zero-on-changes]
variance index   [--no-git] [--wait | --follow-ups | --fast-index]
variance select  [--since <ref> [--ran-at <commit>]] [--execution <journey-file> [--diff <patch>|-] | --suite <name>] [--at-distance <hops>] [--format plain|json|vitest|jest|explain] [--no-git]
variance shards  [--setup <seconds>] [--budget <seconds>] [--max <n>] [--workers <n>] [--since <ref> [--ran-at <commit>] [--collected <file>] [--hand <file>]] [--at-distance <hops>] [--suite <name>] [--unrecorded <n>] [--format text|json]
variance reach   --since <ref> [--format plain|json] [--whole-files] [--no-git]
variance trace   [--format otlp] [--suite <name>]
variance view    [live] [--suite <name>] [--since <days>d|<weeks>w] [--from <path>] [--concurrent]
variance covering --file <path> [--line <n>|<a>-<b>] [--function <name>] [--at-distance <hops>] [--in-package] [--hops] [--text <path>|-] | --since <ref> [--against <record>] [--cases last|<test file>] [--where <name>[=<value>]]... [--read <name>[=<value>]]... [--execution <path> | --suite <name>] [--root <path>] [--format text|refs|json] [--limit <n>] [--offset <n>]
variance grow    --file <path|folder>[,...]... [--function <name>]... | --since <ref> [--file <path>[,...]]... | --entered-by <test file>[:<name>] [--execution <path> | --suite <name>] [--root <path>] [--format text|json] [--limit <n>] [--target <grade>] [--closes <id> --test <file>:<name> [--cites <file>:<line>]]
variance coverage [--suite <name> [--against <record>]] [--from <dir> | --packages] [--at-distance <hops>] [--fan-in] [--at-load] [--module-state] [--deferrable-imports] [--bridges] [--session <name>=<path>]... [--served <dir>] [--root <path>] [--format text|markdown|json|badge|html]
variance layers  [--against <index>] [--without <importer>:<imported>]... [--move <path>... --to <package>] [--package <name>]... [--root <path>] [--format text|markdown|json]
variance restrictions [--root <path>] [--format text|json]
variance review  [--since <ref>] [--against <record>] [--suite <name>] [--coverage] [--fail-on-uncovered] [--fail-on-lost] [--out <dir>] | --from-run <run id or URL> [--artifact <name>] [--root <path>] [--format text|markdown|json|handover]
variance report  [--config <path>] [--format text|json|html [--embed-images]] [--subject <id>] [--exit-zero-on-changes] [<report>...]
variance ask     [--config <path>] [<question>] [--subject <id>] [--subjects <id>[,...]] [--component <name>] [--rule <id>] [--shape <digest>] [--claims <path>] [--test <id>] [--state <state>] [--build <id>] [--file <path>] [--consumer <path>] [--files <path>[,...]] [--since <span>] [--area <id>] [--roles <folder>] [--declarations] [--budget <tokens|none>] [--name <name>[,...]] [--line <file>:<line>] [--package <name>] [--subpath <subpath>] [--query <words>] [--map <id>] [--under|--above|--inside|--beside|--left-of|--right-of <words>] [--on <words>] [--from <path>] [--to <path>] [--imports <import>] [--declares <regex>] [--path <regex>] [--text <pattern>] [--except-from|--except-to|--except-imports|--except-declares|--except-path <value>] [--changed-file <path>] [--taint-file <path>] [--story] [--over <time>] [--after <date>|<span>] [--limit <n>] [--offset <n>] [--at <address>] [--format text|json] [<report>...]
variance distill [--test <name>] [--file <path> | --from <dir>] [--execution <path> | --suite <name>] [--root <path>] [--format text|json|jsonl]
variance story   [--file <path>] [--name <name>]... [--project <name>] [--label <label>] [--in <file> | --package <name> | --around <step> | --whole | --page <text> | --repeats | --growth | --amplifiers | --compare last|outcome|<a>,<b>,…] [--root <path>] [--format text|json]
variance proves  --file <path> [--name <name>] [--source <path>] [--function <name>] -- <command>...
variance watch
variance daemon
variance adjudicate [--config <path>] --claims <path> [--exit-zero-on-changes] [<report>...]
variance accept  [--config <path>] <subject>... | --all [--include-changed] | --shape <fingerprint>[,...] [--by <name>] [--message-file <path> [--message <text>]]
variance changelog [--config <path>] [--component <text>] [--subject <id>] [--limit <n>] [--since <rev|instant>]
variance journeys [--config <path> | --suite <name>] [--all] [--file <path>] [--limit <n>] [<shard.bin>... [--into <path>]] | finalize <journey-file> | stitch <shard.bin>... --into <journey-file> | combine <record.bin>... --into <new-record> | inspect <record.bin> [--format text|json]
variance push    [--config <path>] [--run <id>] [--commit <sha>] [--branch <name>] [<report>...]
variance serve   [--config <path>] [--just-answer] # MCP over stdio
variance doctor  [--config <path>] [--baselines]
variance init
variance prune
variance hook
variance job     --suite <name> [--complete-on <exit>] -- <command>...
variance cargo   [--suite <name>] [-- <cargo test argument>...]
variance python  [--suite <name>] [-- <pytest argument>...]
variance janus   --since <ref> --file <path>... -- <command>...
variance culprit --run <run id or URL> [--records <artifact pattern>] [--setup <shell command>] [--format text|json] -- <command>...
variance trial   run [--suite <name>] -- <command>... | report [--suite <name>] [--since <window>]
variance share   [--config <path>] [--mainline <branch>] [--publish] [<report>...] | [--suite <name>] [--publish [--collected <path>] [--from-queue <artifact pattern>] | --format text|github] [<record>...] | --purge-older-than <days> [--mainline <branch>]
variance collect [--config <path>] [--subjects <glob>] [--shard <k>/<n>] [--workers <n>] --out <part.json> | merge <part.json>... --out <suite.index>
variance carry   restore [--transform jest [--shard <k>/<n>]] | save | take [<dir>] [--as-base] | keep [<dir>] | hand <dir> | receive <dir> | merge <commit> [--head <sha>] [--on-conflict stay|fail] [--expect <sha>] [--config <path>] [--format text|github]
variance comment [--config <path>] [--body-file <path>] [--run-url <url>] [--to-accept <text>] [--lost-baselines <text>] [--image-root <url>] [--edits-file <path> [--diff <path>]] [<report>...] | --marker | --cleared [--by <name>] | --did-not-run [--run-url <url>]
```

| command | what it does |
|---|---|
| `run` | produces the **verdict** — the per-subject outcome (`unchanged`, `changed`, `new` or `ignored`) that decides the exit code |
| `index` | publishes the file graph that `select`, `reach`, `covering` and `run --since` read |
| `select` | names the test files a foreign runner may skip for this diff, for any runner the record holds or a shell |
| `shards` | prints how many shards a recorded suite is worth, and the `k/n` of each for a CI matrix, from what each shard spends before its first test |
| `reach` | names every file a diff reaches, in any language it reads, for whatever you pipe it into |
| `trace` | prints a recorded Playwright run as [OTLP spans](trace.md) for any trace viewer; [Trace](trace.md) says where to send them |
| `view` | writes every recorded suite as one HTML page to open from disk: an overview of coverage gaps and test cost, a map of package imports, treemaps of coverage and test cost by directory, and every test file and source file; `--suite` writes one suite, with its every case and region; [View](view.md) says what each section shows; `view live` opens a local Map session where you can switch starting paths or start from declared workspace members |
| `covering` | names the tests that covered one source file, line or function, nearest first with `--hops` |
| `grow` | before a change, sorts the regions of the files it touches into those a test of their own package ran, to read, and those no test guards, each with its next move; `--closes` checks that a test written against one closes it. [Before a change](../packages/cli/skills/variance-authority/references/covering.md#before-a-change-what-to-read-and-what-is-unguarded) says what each row means |
| `proves` | breaks each region a test file's recorded tests entered, runs the tests under each break, and names the tests that noticed and those that passed anyway; [What `variance proves` breaks](../packages/cli/skills/variance-testing/references/proves.md) says how each break runs and what each row says |
| `coverage` | counts how much of the source each kind of suite runs, and what changed it ([below](#coverage-how-much-each-kind-of-suite-runs-and-what-changed-it)) |
| `layers` | numbers every package by the longest chain of packages it imports; [Boundaries](boundaries.md) says how to read and hold the layers |
| `restrictions` | checks the imports against the rules every `.relations.json` writes, and exits 1 when one is broken; [Boundaries](boundaries.md#restrictions-say-what-is-not-allowed) says how to write them |
| `review` | prints what a change did, after the suite ran it: the edits, the changed code no case covered, the cases added, and what changed outside any import |
| `report` | re-reads what `run` wrote |
| `adjudicate` | re-reads it against what you said you were doing |
| `accept` | promotes a candidate image to baseline, by subject, by `--all` for the new ones, or by `--shape` |
| `changelog` | reads back why the baselines are what they are |
| `journeys` | finalizes one runner's journey artifact, stitches artifacts from CI shards, or reads back which regions this run's subjects covered differently |
| `push` | sends a finished run to a review surface for somebody to decide |
| `comment` | renders the pull request comment body from one or more reports, for a platform whose CI posts it itself |
| `doctor` | prints what this machine can observe, before a run, not after one, and whether each declared suite has recorded; `--baselines` asks only what the baseline store holds, with no browser opened, and exits 2 on a checkout of git-LFS pointers git-lfs cannot fetch here |
| `init` | writes a `variance.config.json` that explains its settings ([above](#2-add-varianceconfigjson)) |
| `prune` | removes the cache entries whose checkout, worktree, process or commit is gone, now |
| `hook` | gives an agent the skeleton of a large source file in place of its text, when the agent's host calls it after a tool call ([below](#hook-a-map-before-the-text-of-a-large-file)) |
| `janus` | runs a command with the files it names rolled back to their text at a ref, so the old tests run on the new code, with nothing checked out |
| `culprit` | says why a run on a branch went red: a flake, the order of the tests, the environment, or the one commit that broke them |
| `trial` | runs your test command with every test and keeps what test selection would have skipped, then reports what it would have missed ([below](#trial-what-selection-would-have-skipped)) |
| `job` | runs a command and records, as one suite, the files it and its children read and wrote ([below](#job-record-what-a-build-read)) |
| `cargo` | runs `cargo test` and records the Rust suite ([below](#cargo-record-a-cargo-suite)) |
| `python` | runs pytest and records the Python suite ([below](#python-record-a-pytest-suite)) |
| `collect` | reads the suite index's facts with no baseline, comparison or image, one part per shard; `collect merge` checks the parts are one build and folds them into the index |
| `share` | prints what the share holds for your mainline, or publishes this run, or every shard of one build, to its line; `--suite <name>` does either for one suite, and a repository that configures no project takes the only suite it declares's record alone; `--purge-older-than <days>` removes the records kept by commit that are older |
| `carry` | prints the paths and cache keys a CI job restores before a run and saves after it, from the config |
| `watch` | listens to a suite that is still running, so `ask` has something live to ask |
| `distill` | combines one test's portable [Eyes](eyes.md) attention and [Sense](../packages/sense/README.md) execution evidence into reduction opportunities |
| `story` | draws the route one case took through the code: the files and declarations it went through, with the steps it reached each, then the part of the route you ask for, each loop drawn once; with `--compare` or several `--name`, lists what every recorded run on some sides did and no run on the others did; with two labels and no `--name`, compares every case of a run |
| `serve` | exposes the last run's report, and the source questions `ask` answers, to an MCP client over stdio |
| `ask` | the same questions `serve` answers, without an MCP client |

`--shape` selects subjects where that difference **shape** accounts for the
whole recorded change. A shape is a fingerprint computed from the diff and can
match more than one subject. The command refuses subjects with other changes or
ineligible or unreadable candidates. Inspect its accepted and refused results;
they identify what was actually promoted. [Review the selection](ignores.md#accepting-a-shape-instead-of-silencing-it)
before accepting it.

`--by <name>` writes who accepted on each approval row, as `by`, where a history
is kept. It is for a caller that knows; the action passes the person who ticked.

`serve` and `ask` share their questions with `@variance-authority/mcp` and
`@variance-authority/help`, so an agent can ask what changed, in which
component and which file, and what that file's package publishes, without
re-running anything and without a second server.

A source question answers from the workspace generation `variance index` last
published, whatever its age, and does nothing else: no Git status, no look at
the files the answer rests on, no index written. So after you edit, run
`variance index`, then ask. Every answer and refusal prints when the generation
was produced and says it may miss later changes; `search --format
json` carries `compared: false` instead. With no generation published, the
question refuses in one line that names `variance index`. Of a file written
after the generation's read, an answer gives what the generation recorded: its
names, and none of its text.

While a daemon runs in the checkout, started by `variance daemon` or by
[your agent's `variance serve`](source-index.md#running-it-with-your-agent), a question first waits until the
index covers every change made before it, and then answers. You run nothing
after an edit. [Keeping it current](source-index.md#keeping-it-current) says
how, and what a question does when the daemon stops.

`--changed-file` and `--taint-file` are the exception: they ask for a new
generation by name, and are the one way a question has the index updated.
`--changed-file` takes a newline-delimited file of scan-root-relative paths an
editor, watcher, or CI step already detected as changed. It asks for a new
generation now, whatever the age of the last, and cannot be combined with
`--just-answer`. An empty file states that nothing changed and keeps the
generation as it stands. A list does not narrow the read: the [source index](source-index.md) finds
what moved from Git and reads those files again, listed or not. With no
generation to refresh, the read is whole.

A library host that injects `AskRequest.source` receives `SourceReadOptions`.
Its `justAnswer` field is true unless the question names a changed file or a
taint, and asks for the published generation alone. Its `tree` field is true
only when the selected source tool names a `from` or `to` path, so the injected
reader can avoid loading the graph for every other question and return it
through `Sourced.tree` only then.

`--format json` prints `search` as data: the query, the area, and the
`published`, `exported` and `loose` sections, each with its `total` and the rows
`shown`. Those rows are candidates, not every match: for every tracked line that
writes a word, run `git grep -i <word>`. The generation is the `generatedAt`
field rather than a footer line. `containment` prints its counts as data too.
Every other question answers in text and refuses the flag by name.

### Ask: the agent answers, without an agent protocol

```bash
variance ask                          # the questions, and what each answers
variance ask summary
variance ask changes --component Toggle
variance ask describe --subject story:card
variance ask search --query viewport    # the code, and the cases the last run recorded: no report and no config needed
variance ask costs --from src           # where the suite's time goes under src, from the mainline's published times
variance ask slowest-tests --over 3s --from src   # the cases under src that ran at least 3 s, closest to their limit first
variance ask retried-tests              # the cases whose attempts, or runs over the same code, ended differently: failed then passed across attempts, or passed and threw across runs
variance ask not-run                    # the checks a test declared and an attempt passed without executing
variance ask containment --after 2026-01-01    # how far commits since that day reached across package boundaries
variance ask concurrent                 # which worktrees and branches active in the last 2 hours change what this checkout changes
variance ask concurrent --files <path>:<first>-<last>   # before an edit: which of them change the files and lines you plan to change
variance ask decisions --subject story:card   # what reviewers decided on it, read with the share token
variance ask concerns --build ci-42           # what reviewers flagged as suspect on the subjects that build showed, and why
```

`ask` calls the tools `serve` serves and prints what they return. The same
function, so the two cannot describe the same run differently — and a shell is
all it takes, which matters because an MCP server is a process the *client*
launches from a config file that belongs to the client. A CI job, a sandboxed
agent, a container with no editor in it, somebody else's harness: all of them
have a shell, and many of them cannot add a server. The skill the CLI ships
at `skills/variance-authority/SKILL.md` routes an agent through these questions in order;
the one at `skills/variance-testing/SKILL.md` is the order to ask them in while
it changes code, or writes, fixes or debugs a test. Link both into your agent's
skills directory rather than copying them; with a `variance.config.json`,
`variance doctor` prints where it finds each and prints the link when it finds
none.

Every answer exits `0`, including one that describes changes. `ask` reads; it
does not decide. The verdict stays with `run`, `report` and `adjudicate`, which
exit `1` when something needs review — one command per gate, so a workflow
cannot lose its exit code to a question.

`ask diff` reports what changed since the previous question was answered. An MCP
connection keeps that state in memory for as long as it lasts; a command line
cannot, so the report each answer was read from is recorded beside that report
as `asked.json`. Deleting it costs the next `ask diff` its comparison and
nothing else.

#### A checkout with no run of its own

When the configured report is not on disk, `ask` and `serve` answer from the
report CI published to the [share](sharing.md): the line for your
branch first, then your mainline's. A pull request from a fork reads the
mainline only, because a branch line of the same name belongs to a branch of
the base repository. CI publishes the report when its config sets
`report.carry` to `share`. Each answer opens with the line it read, the commit
that run was evaluated at, and where that commit is relative to your `HEAD`:

```text
report: read from branch feat/cart, evaluated at 51ab09e… for pull request head 9c4e1d2…, 2 commit(s) before HEAD.
```

- **A branch record your `HEAD` does not contain is not yours.** After a
  rebase, or before you pull, the answer labels it *another run of* the
  branch, and it still answers.
- **The configured `report` path is never written.** The record is kept in
  [the cache](cache.md) under its digest, at the same path relative
  to the repository as your configured report, or as `run.json` when that
  report is outside the repository. A second question about the same record
  reads the kept copy. The next `variance run` writes your own report where it
  always does, and `ask` and `serve` read that one from then on; the first
  `variance_diff` after `serve` changes to it names the line and commit it
  compares with. `report`, `adjudicate`, `comment` and `push` do not read the
  share: they gate a run, and this checkout made none.
- **`ask` fetches images by digest, for the subjects a question names.** `ask
  describe --subject story:card` fetches that subject's images to the paths the
  report names them by, relative to the kept report, so the paths the answer
  prints open. A path that would land outside the record's digest directory is
  not fetched, and the answer prints that.
- **A share with no record for you is a refusal that lists what it queried.**
  Each line gets its own line in the message, with what it answered: nothing
  published, a credential refused, a store that did not answer, a format this
  version does not read. A mainline answer names the branch line queried before
  it the same way, with what that line answered.

### Distill: find a smaller test boundary

`distill` reads the record your test run writes, which does not come from
`variance run`. The record holds two readings of each case:

- **which files and regions the case covered** — install
  [`@variance-authority/sense`](../packages/sense/README.md)
  and wrap the runner config in `withTestSelection`;
- **what the case queried, operated and read** — in a Playwright suite recorded
  that way, extend `test` with the fixtures from
  [`@variance-authority/eyes/playwright`](../packages/eyes/README.md),
  and each attempt's journal lands in the record under its case.

A record without journals still lists covered source, but produces no
opportunities, because missing attention is not an empty addressed surface.

Name the case by the file that declares it and its title:

```bash
variance distill --file test/checkout.spec.ts --test 'checkout > submits'
```

`--file` takes the test file's path, relative to the checkout or absolute, and
names that file alone. `--test` takes the case's
`id` or its whole title, its `describe` blocks and its name joined with ` > `. Either
flag may be given alone. When more than one case fits, the command prints up to
five of their ids and stops; pass one of them to `--test`. A case Playwright
retried prints every attempt's journal, numbered from 1.

`--file` alone reads the whole file: the modules it loaded that no case
entered, and those only some of its cases entered, with their length in lines.
The file pays for each once, when it loads, whichever cases use it. Each module
no case entered is listed under the import that made the file load it, read
from the checkout's file graph: the topmost import every path to it runs
through, in the test file or in a module it used.

Name neither flag, and `distill` reads every test file that way, or with
`--from <dir>` every one under a folder or a package, and ranks the imports
they load for nothing by their lines summed over the test files each reaches.
With no `--suite`, it reads every declared suite.

`distill` reads the nearest record this machine holds and fetches nothing: this
checkout's own, else the mainline's as last fetched here, else, in a worktree,
the primary checkout's.
`--suite <name>` picks one declared suite's, and `--execution <path>` reads any other record, or JSON from a tool
that already records per-test crossings. From the root `variance.config.json` it
reads only the declared suites. It reports addressed targets by authored Arrange/Act/Assert
phase, React update initiators inside and outside those target paths, and files
covered by the exact test id without addressed source attribution:

```text
act:
  components: CheckoutForm
  source: src/checkout/form.tsx

React update initiators:
  act: 2 commit(s)
    inside addressed component paths: CheckoutForm
    outside addressed component paths: Clock

Runtime journey: 4 source file(s) covered by exact test id.
Covered with no addressed target attributed to the same file: 2.
  distillation opportunity at depth 0 — src/analytics.ts
  distillation opportunity at depth 0 — src/top-nav.tsx
```

The command options are `test`, `execution`, `root`, and `format`; their flag
forms are shown in the synopsis above.

`--format json` returns the same ordered analysis as data. The command always
reads: a distillation opportunity is not a verdict that a file is safe to mock.
The verification workflow is in [distill a test](distill.md).

### Covering: which tests covered this line

`covering` reads the per-case record of the suite, the one `select` measures
from, to answer the question a reader has while looking at code rather than at a
test: which named tests went through here.

```bash
variance covering --file src/checkout/total.ts
variance covering --file src/checkout/total.ts --line 48
variance covering --file src/checkout/total.ts --function applyDiscount --format json
```

```text
3 named tests covered line 48 of src/checkout/total.ts:
  src/checkout/total.test.ts
    applies a percentage discount
  src/checkout/Cart.test.tsx
    renders a cart with a coupon
  src/checkout/flow.test.tsx
    checks out
```

Each test file is named once, with its cases under it. Over a whole file, a
range walked by the same cases as the one before is folded into one line. In a
file edited since the run, the ranges stand where `--function` puts each
function: at its own lines, without those of one written against it. The lines
of a function the edit renamed are in no range. They are listed as not known, with `--line` too.

`--line 40-60` asks a run of lines, and `--function Cart` a class: every case
that entered one of its recorded methods. A line whose edit charges the
module's own region, such as a module-level statement or the first line of a
top-level function, is answered at file grain, with the cases that loaded the
file, and the answer says so.

Over a whole file, a region no case entered on a line the function around it
also charges, such as a one-line branch or the line that opens a longer one,
gets a range of its own, and the answer says once for the file which regions
no case entered, and whether each is unwalked or a hole; `--format json` lists
them under the range's `unentered`.
A narrowed answer and a file edited since the run say the same, at the line the
region stands on now.

A function some cases entered can still hold a part none ran: a branch no case
took, or a callback no case called. `--function` names each one under its
cases, `No case ran a part of it: the branch at line 112`, and `unrun` under
`--format json`. They are read over every case, before `--where` or
`--at-distance` narrows the list, with the review's own reading over the whole
function, in each suite the answer reads, as the handover reads them.

A module the run loaded without instrumenting it, such as one named in
`unprobed` or one whose text the run could not parse, has no recorded line. It is a
precondition of every test file that loaded it, and `variance select` selects
all of them on a change to it, so `covering` names those files and no case:

```text
src/format/stabilize.ts is a precondition of 4 test files, and a change to it selects every one: the run loaded it without instrumenting it, so no line of it has a recorded case.
  src/render-cache.test.ts
  …
```

The record holds no row for a file the suite declares a precondition, such as a
native source no probe reaches, nor for one that test files only imported as
text, such as with `?raw`. It does not say which of the two a file is, so the
answer names both:

```text
native/src/lib.rs is not instrumented: it is a precondition of every one of the 212 test files these cases come from, because the suite declares it or a module the test file loaded imported it as text, so no case is recorded entering any line of it, and a change to it selects all of them.
```

Over a whole module, each test file whose cases called into it is named once,
the most cases first, with how many of its cases called in out of how many the
record holds for it (`3/5`). The cases that ran it only while their file
imported the module are counted, not named:

```text
src/format/index.ts — 3 recorded ranges, 4 named tests in 2 test files, and 180 more that ran it only while their file imported it
  src/format/index.test.ts — 3/5
    formats a total
    formats a refund
    rounds half up
  src/format/currency.test.ts — 1/4
    formats yen
lines 41-48 — loaded
  12 cases in 9 test files ran it only while their file imported the module
```

The text shows ten test files and three cases under each, counts the rest, and
ends with the question that asks the next page, spelled whole with its
`--offset`, and its `--suite` when several suites answered; `--limit` and
`--offset` page it as they page every `ask` listing, and `--format json` names
every case and range.

A record cut under probes this build does not place still answers: what ran,
and which cases ran it, is read from the record as it holds it, at its own
commit. The answer opens with both probes and the question the difference leaves
open, which is whether a region this build cuts and those probes did not ran.
For the file asked about, `covering` compares the regions the record holds, and
their lines, with the ones this build's presence walk cuts in the text the
record was made over, and names any that differ. An equal cut does not show that
a hit means the same under both probes, and the note says so. When this machine holds the mainline's record cut under this
build's probes beneath the one read, the note names its path, which
`--execution` reads.

`covering` reads the record `select` reads: your checkout's own, else the one
your mainline published to the [share](sharing.md) at your merge
base, fetched when this machine does not hold it. No step comes before it, so a
worktree you cut a minute ago answers from the mainline's record. For a suite
given to the share, the answer opens with the `record of "<suite>":` line that
names the record and how far it stands behind your merge base, and carries the
same as `source` under `--format json`. The line names no file: where the record
is kept on this machine is `from` under `--format json`. When the share cannot be
reached, the record held here answers and the line says why; with none held, the
answer names what the share said. A suite not given to the share has the nearest record this
machine holds, and no such line. `--execution <path>` reads that record and asks
the share nothing.

Your checkout's own record may hold part of a suite: its first run, and every
run since, left test files out and said so, as a shard, a
selection that skipped files, or a file filter under Vitest does. A run of some
of a runner's projects does not say so, and neither does a `variance run` over
stories or pages. A file none of those runs loaded is answered
from the mainline's record this machine holds, and the `record of "<suite>":`
line says so. That answer leaves out the test files your checkout ran whole and
those no longer on disk, since the mainline's runs of them are no longer yours.
A test file you ran only in part, as `-t` does, stays in it. `--since` reads
your own record alone. A record of the whole suite, or one whose runner did not
say what it left out, refuses the file as never loaded.

When the root `variance.config.json` declares
[suites](execution-record.md#one-record-for-each-suite),
`covering` reads every suite's record and answers under each suite's name and
kind, because each suite proves something different:

```text
unit (unit):
  2 named tests covered line 48 of src/checkout/total.ts:
  …

checkout (e2e): nothing is recorded in /repo: no run left a per-case index at …

Not loaded by stories (visual): a run that never loaded the file has no answer about it, which is not the same as no test covering it.
```

Suites are asked nearest kind first: unit, integration, e2e, visual. Once any
suite answers, the answers come first, then any suite that has never run. A
suite that never loaded the file costs one line at the end. A suite whose record
was made before the file existed says so, with the commit it recorded at, since
only its next run can answer. When no suite answers, each says why in full,
with the record it read, since a wrong path is
then the likely cause. A test file is refused as one by each suite that holds
its cases, with their number and the question to ask instead, and the suites
that never loaded it are left out. The record names files from the repository root, so give
`--file` that way, or as an absolute path; one outside the root is refused. A
refusal names the path you asked and no other: `apps/shop/src/checkout/total.ts`
is a different file from `src/checkout/total.ts`, and so is any other recorded
path of the same name.

In JSON the answer is a `suites` list. Each entry is that suite's own answer
with its `suite` and `kind`, or its `reason` with `refused` set to `unrecorded`,
to `unloaded` for a file the suite never loaded, to `older` for a file its
record predates, or to `test` for a test file. A file the suite loaded without
instrumenting it is answered with `preconditionOf`, the test files that loaded
it. Beside the list, `marks` cuts the file into runs of lines and gives each
the one state the suites that ran it make together, with their names, so an
editor paints a line once. `--suite <name>` reads one record alone, answers in the shape a repository with one record does, and so
gives a suite's refusal in full.

`--format refs` is the same answer for an agent, which pays for every repeated
name. Each case is numbered once, in a table at the end, and every range names
its cases by number, with runs collapsed:

```bash
variance covering --file src/checkout/total.ts --format refs
```

```text
src/checkout/total.ts — 3 recorded ranges
1-8 walked: 1-3
12-20 walked: 1-3
48 walked: 1-3

cases
src/checkout/Cart.test.tsx
  1 renders a cart with a coupon
src/checkout/flow.test.tsx
  2 checks out
src/checkout/total.test.ts
  3 applies a percentage discount
```

`3*` marks a case that was inside the range only while the module evaluated.

This is not a verdict. Execution records where a test went, never why it was
worth running, so three tests on one line is the beginning of the question *why
do all three need this code* and not the answer to it.

#### Narrowing the answer to what is nearby

On real code the list is long, and it is long for two reasons that are
structural rather than interesting: a test many packages away that arrived
through a chain nobody would call a dependency, and a test in another package
that arrived because everything arrives at a base module. Two flags cut the
list down by where the *test* sits:

```bash
variance covering --file src/checkout/total.ts --line 48 --at-distance 0-3
variance covering --file src/checkout/total.ts --line 48 --in-package
```

```text
2 named tests covered line 48 of src/checkout/total.ts:
  applies a percentage discount — src/checkout/total.test.ts [total.test.ts::applies a percentage discount]
  renders a cart with a coupon — src/checkout/Cart.test.tsx [Cart.test.tsx::renders a cart with a coupon]
2 of 3 named tests kept.
```

`--at-distance` counts **import hops** from the file to the test's own file,
walked over the file graph — the same quantity `variance reach` walks, spelled
the way a distance loop spells a range: `0-3`, `2`, or `3-` for three and
beyond. It reads the graph and the coverage snapshot, so it costs a scan the
plain question does not; that is why it is a flag.

`--in-package` keeps the tests whose file is under the same `package.json` as
the file you asked about.

A line or function answer names each test file once, with how many of its cases
went through the line out of how many it declares: `total.test.ts — 2/3`.
`--hops` adds each file's import hops and orders the files nearest first, a file
the walk could not place last. It narrows nothing, and it costs the same scan
`--at-distance` does, which is why an editor requests it on a click and not on
every keystroke.

The counts are printed whichever way the answer went, because a filtered list
and a short list read identically and lead to opposite decisions. A test the
walk could not place is left out of the band rather than carried into it, and
counted in a note: an unmeasured distance is not a short one.

Both flags need one origin to measure from, so neither composes with `--since`
— a diff is many origins, and a test has a distance to each changed file and no
single one to the change.

No call-stack depth is printed. `ExecutionCrossing.distance` exists for a
foreign producer that measures one; the recorder in `@variance-authority/sense`
does not, and writes zero into every crossing, so a depth column here was a
constant dressed as a measurement. *How far away is this test* is an import
count, and it is the two flags above.

Given `--file` alone the answer names each test file once and then the ranges
with something of their own to say, which is where an unclaimed region shows
up: a range no case called into, a range an edit moved, and a region on a range
no case entered. `--format json` holds every range with its cases.

Each range, and the answer about one line, also carries the one word an editor
paints it with:

- `walked`: two or more cases called into it.
- `alone`: exactly one case did, and every case that could have reached it
  finished. That case is the only one that ran this code; it fails when the
  code breaks only if the break shows in it: an assertion that reads what the
  code produces, or a throw it does not catch.
- `loaded`: it ran only while its module evaluated.
- `hole`: nobody entered it, and a case that could have reached it stopped
  first. A failed case, or a flake your CI suppressed, never finished its trip,
  so the record does not show whether it would have come here.
- `unwalked`: nobody entered it, and every case that could have reached it
  finished.

A range with no word is one the record cannot rank: a case's stop was never
recorded, or a case ran it in another text than the one its lines are numbered
in.

#### Reading the test you are writing

The answer about a file is the whole suite's. While you write a test, that
hides what you want to see: forty cases walk the function, so the lines your
test misses still read as walked. `--cases` answers from the cases you choose
and nothing else:

```bash
variance covering --file src/checkout/total.ts --cases last
variance covering --file src/checkout/total.ts --cases src/checkout/total.test.ts
```

```text
Read from the 3 cases of the last run at 8a72c74b1e03, not the whole suite.
src/checkout/total.ts — 4 recorded ranges, 3 named tests in 1 test file
  src/checkout/total.test.ts — 3/3
…
```

`last` is the run that wrote the index last, which is the run you just made. A
test file is every case the index holds for it. The five words mean the same
thing measured against those cases: `unwalked` is *no case you chose entered
it*, not *no test does*. The answer starts by saying which cases it was read
from, and `--format json` names each one under `scope`.

A run of one file does not change the suite's answer: the index keeps every
case the run did not replace.

With `last`, the answer also prints what your edit changed. The run keeps the
cases it replaced, so each region those cases entered before and do not enter
now is listed, and so is each region they entered for the first time:

```text
Against the run before it at 8c41d2e90b17: 1 lost.
  lost     src/checkout/total.ts 62-66 branch applyDiscount — was total.test.ts > applies a cap
src/checkout/total.test.ts no longer enters applyDiscount in src/checkout/total.ts (1 region).
```

The words are the ones `--against` uses below, and so is the pairing: the
replaced cases are read through git's diff from the commit they were recorded
at. A second run at the same commit that runs a test file again mixes that
commit's cases into the ones it replaced, so the comparison is refused with exit
2 until you commit; the first run after a commit compares with the last run at
the commit before.

#### Reading the state each covering test ran under

Coverage records which cases ran the code you asked about. A case that
records the state it ran under with
[`variancePrecondition`](../packages/sense/README.md#record-the-state-each-test-ran-under) has it
on its row, and every case `covering` lists prints each value with the call
that recorded it. `--where` keeps the covering cases that ran under a
precondition, in every form of the question:

```bash
variance covering --file src/checkout/total.ts --function total --where mocks:prices=discounted
```

```text
Kept the 2 of 4 cases that covered function total of src/checkout/total.ts and recorded mocks:prices=discounted.
2 named tests covered function total of src/checkout/total.ts:
  test/total.test.ts — 2/4
    sale prices > applies the discount — read flags:discount=true said true, mocks:prices=discounted (test/prices.ts:12)
    sale prices > charges the sale price — read flags:discount=false said false, mocks:prices=discounted (test/prices.ts:12)
```

The count is out of the cases that covered what you asked about, before
`--where` narrowed them. `--where mocks:prices` keeps every value of
`mocks:prices`, `--where mocks` every key of the dimension, and every repeated
`--where` must hold. Where the code under test leaves a breadcrumb with
[`varianceBreadcrumb`](../packages/event/README.md),
each case prints what the code read beside what the case said under the same
name, `read flags:discount=true said true`, and `--read` keeps the cases by
what the code read, in the same forms. The two filters never stand in for each
other: `--where flags:discount=true --read flags:discount=false` keeps the
cases whose claim never reached the code. Two values recorded at one level print as a
contradiction, and match a `--where` naming either. A record made before cases
recorded preconditions keeps none and counts every case as unmeasured, rather
than answering that no test covered it, and a case from a runner that does not
record preconditions is counted apart from the cases that recorded nothing. When `--where` keeps none of the cases that covered
a line or function, the answer prints that the filter left none of them and how
many there were, rather than that no test covered it. The state of a line,
function, range or changed region, and the cases that stopped before it, are
read over the same cases before `--where`: a line three cases ran stays `walked`
when `--where` keeps one of them, and a hole stays a hole when it leaves out the
case that stopped.

#### Asking about the text you hold

The recorded line numbers are numbered in one text of the file. Edit the file
and they point at whatever code sits there now. So the answer about a file, a
line or a function checks your text against the record first, and names the
`frame` its numbers stand in:

- `recorded`: your text is the one the record's lines are numbered in.
- `mapped`: the text changed, and every range was carried to where its lines
  stand now. A range an edit touched is marked `moved`. With `--function`, the parts
  no case ran are named at the function's own lines, never at those of one
  written against it. Where your text does not say which lines are a part's
  own, they are listed as not known.
- `stale`: the text changed, and the text the lines are numbered in could not
  be found. No ranges are printed, because ranges at the wrong numbers would be
  read as real. The answer names the cases that ran code in the file, and says
  that which of them ran the line you asked about cannot be said.

```bash
variance covering --file src/checkout/total.ts --text - --format json < buffer.ts
```

`--text <path>` reads the held text from a file, and `--text -` reads it from
standard input, which is how an editor queries a buffer you have not saved.
Such a question reads records in the same order as any other and fetches none,
because an editor asks it on every repaint and cannot wait for the wire: for a
suite given to the share it reads the mainline's record fetched here, and the
`record of "<suite>":` line says the line was not asked. `--line` then names a line in that text. A line the edit wrote is answered
with no case, and the answer says the edit wrote it. When the record cannot say
which text a case that crossed the file ran over, a line your text holds and
the record's does not is answered with no case and named in `unknown`, with
why, rather than said to be one no case has run. A line a case ran over,
where a run over another text has landed since, is answered with no case for it
either, and named in `overwritten`: a line your text holds and the record's
does not, every line of a region a run in part under `-t` landed an edit
over, where the cases that ran the region before ran another text, and every
line of the module when that text is not kept, not committed and not on disk,
so the run cannot place a region of it in its own. A line that a
region a case called into also holds is answered with that case instead. The
record lost which case ran the line, and a later run that numbers the record in
your text again does not bring that back. Over the whole file, `--format json` names
those cases under the range's own `overwritten`. When the line map leaves
edited lines without a recorded coordinate, the file answer also gives their
Record gap. Its JSON names those lines in the top-level `written`,
`overwritten` or `unknown` field, as a line query does.

#### How fresh and how actual the answer is

The frame says where the record's numbers stand in your text. It does not say
which text each test file ran over, or when. Those differ from one test file to
the next, because a run of some test files lands on the record and moves it to
the commit it ran at, and every test file it did not run keeps where it last
ran. Run `a.test.ts` and `b.test.ts` over an edit you have not committed,
commit another edit, and run `a.test.ts` alone: the record now stands at the
second commit, `b.test.ts` last ran over a text that was never committed, and
an answer naming both is two answers of two ages over two texts.

So under the answer, after the frame line, the test files it names are said in
groups, one line each, in the order their runs landed: a group the record holds
no time for first, then the oldest.

```text
The recorded lines of src/pay.ts are placed in its text as it is now.
src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; `pay` is the same in both.
src/pay.ts is the text the other test file named here ran over, in a run that landed 6 minutes ago.
```

The frame line says nothing under `recorded`. A `stale` answer about the file
or a line says it first instead, since it is why no line is given, and under
`--function` it adds that the parts of the function no case ran are not said.
Under `mapped`, a part of an asked function no case ran that an edit touched
prints as `edited`. A file whose record does not say which text its lines are
numbered in gives them as recorded. A file not on disk is answered in the
record's lines, and its test files are dated with no text to compare.

A group is the test files one run last finished. A run finishes a test file it
runs whole, and one the record held no cases of. A later run that runs one in
part, under `-t`, a filter or a skip, names the cases it ran, so each case the
answer names is dated by the run that last ran it and compared with that run's
texts. A test file whose named cases last ran in
different runs is said part by part on one line, newest first:

```text
src/pay.test.ts ran 'refunds' over this text, in a run that landed 1 hour ago, and its 1 other case named here over another text of src/pay.ts, in a run that landed 3 days ago, in which `pay` is the same.
```

A run in part that laid none of a test file's cases, because its seam recorded
none or it executed none of them, every one skipped or filtered out, says so,
so each case the answer names is dated by the run that last finished the file,
whose cases the index still holds. A test file the answer names no case of
spans the times of every run that wrote its lines: the one that last finished
it, and each later run in part, one that only loaded it among them. So does a case of a test
file whose later run in part does not say which cases it laid, as a runs record
another tool wrote may not. When those runs ran over different texts and only
some of them over yours, which text its cases ran over is not known, because
the record does not say which case ran in which run.

Each run is read where it stood: its commit, when it landed, and the texts it
ran over that were not committed there, as the runs record keeps them. Your
text, the `--text` buffer or else the file on disk, is compared by digest with
the text the runs record names for that run, else with the committed one at its
commit. A group is compared only on the files its runs read: the asked file
its cases entered or hold as a precondition, and under `--since` each changed
file its cases are named for, entered or hold as a precondition. A file its
runs never loaded says nothing of the text they ran over, so it is neither
another text nor one that did not exist. The test files that ran over your text
share one line. Under `--since`, a group that ran over a changed file's text at
the diff's base is said to, with its time, as in `src/pay.test.ts ran over
src/pay.ts as it is at the diff's base`, since that is the text your change
starts from and not another one. A group that ran over another text, or whose
text is not known, is named. A file a group read that did not exist at the commit it ran at is
said so, as in `src/extra.ts did not exist where src/fee.test.ts ran`, while a
commit or a text this clone lacks leaves the text not known. Every file a group
read is said: a group that ran over your text of one file and another text of
the next says both, so no file's verdict hides another's.

When you asked about a line, a run of lines or a function, a named group's line
goes on to say whether that region is the same in both texts, by whether the
edit between them changed what runs there, so a comment written inside a
function leaves it the same, or why that is not known: that text is
not committed, or the record's lines have no place in yours. A
function with no block in your text is said to be gone from it. Under
`--function`, the line says nothing of the region when the record does not say
which text its lines are numbered in, since the function is found by those
lines, which then have no known place in yours.

The time is when that run landed in the record: `in a run that landed 3 hours
ago`. A line that says several groups, or a test file a later run ran in part,
spans their landings, `in runs that landed from 3 days ago to 3 hours ago`, and
so does a group whose runs record keeps one span for every run at its commit.
It is never when a commit was made, which says nothing of when a test ran. A
group the record holds no time for says it ran `at a time the record does not
hold`, as does a record seeded before runs kept their landings, since the seed
stamped it when it was copied. One whose texts the record does not hold says
that whether the text is yours is not known, and why. A record of runs outside
a git checkout names no commit: a later run there leaves the test files an
earlier one finished where they ran, as at one commit, and each is dated by
when its run landed. Only the run that wrote the snapshot is compared with the
text the snapshot's rows were recorded over; an earlier run's rows a later one
may have written over, so its text is not known. A test file your checkout
reads from a newer mainline record is dated and compared by the run that
published it.

A test file the runs record does not place, and every test file when no runs
record lies beside the snapshot or the one there is of another commit, is read
where the record assumes it ran, at a time it does not hold, and which text it
ran over is not known; a last line says how many were read so. An answer that
names no test file is dated by the test files that entered the file, and
compared over it, else by every test file of the cases it was read from, and
compared over nothing, since none of them loaded it. Under `--since`, a changed file
that is not on disk is named first, and no line says a test file ran over it.

In JSON, `at` is the commit the record stands at, on every answer whose record
names one. `ran.stands` holds one entry per group: its `commit`, absent for a
run outside a git checkout, its `tests`, `cases` naming the cases of its one
test file when that file is said part by part, `landed` with ISO `first` and
`latest` and, when the record counts them, `runs`, and `partly` with the
`commit` and `landed` of each later run in part that may have run them: every
one when no case is named, else each that does not say which cases it laid. `files` names the asked files they are compared on when fewer than
all. Then `text` is `held` when they ran over your text of every file they are
compared on, under `--since` `base` when they ran over no other text and the
diff's base text of some, else `other`, with `other` naming the files they ran
another text of, `base` the changed files whose text at the diff's base they
ran over, `absent` the ones that did not exist where they ran, `held` the ones whose
text is yours when not every one is, and `region` as `same`, `changed`, `gone`
or `{ "unknown": <why> }`. `unknown` says why the text of the files none of
those name is not known, and `assumed: true` marks a group the record did not
place, with `ran.assumed` saying how. `ran.unheld` names the changed files under
`--since` that are not on disk, and `ran.named` is `entered` or `read` when the
answer names no test file and the groups are the ones it is dated by instead.
`ran` holds `tests` and `unread`, saying why, in place of `stands` when where
they ran cannot be read.
`moved: true` marks a `--function` answer and each `unrun` part an edit touched,
and `unheld: true` a file that is not on disk. `ran` is left out under
`--format refs`.

The index comes from any run wrapped in `withTestSelection(config)` and is read
from where that run writes it, so an agent with a line number
needs no flag but `--file`. `--execution <path>` names an index recorded
somewhere else, and `--root <path>` names the project root the run recorded
against. A record named so that names its commit is read as the suite's own:
its `at` is that commit, its lines are framed in your text against it, and it is
dated by the runs record beside it. One that names no commit, as a journey file
does, gives its lines as recorded and is said to name none. A missing index is refused rather than answered empty, because an empty
list here reads as *no test covers this line* — the sentence that gets a test
deleted.

With no recorded run, `--format json` writes `refused: "unrecorded"` to standard
output. A refusal for a file, line, range or function includes a `gap` scoped
to the question and names the recording it needs. The human-readable refusal goes
to standard error.

### Covering a change: what a review needs before reading the diff

`--since <ref>` asks the same question of everything a diff touched, which is
the shape a review has:

```bash
variance covering --since origin/main
```

```text
2 changed files since origin/main, 5 changed regions: 1 nothing covered, 2 covered by one case.
Read from the record, recorded at 8a72c74.

src/checkout/total.ts
  41-60 function applyDiscount — 3 cases
    applies a percentage discount — src/checkout/total.test.ts [total.test.ts::applies a percentage discount]
    ...
  62-66 branch applyDiscount — no case covered this region

src/checkout/total.test.ts
  a test file — 4 named cases declared here, which is what changed rather than what was reached:
    applies a percentage discount [total.test.ts::applies a percentage discount]
    ...
src/checkout/total.test.ts ran over src/checkout/total.ts as it is at the diff's base, in a run that landed 2 hours ago.
```

Two of those lines are findings and neither is a percentage. A changed region
**no case covered** is a hole in the evidence; a changed region one case alone
covered is evidence standing on a single point, and a line count cannot tell
the two apart from a region twenty tests cross. A case that was inside a region
only while its module was evaluating is counted apart, because it was present
rather than exercising anything.

A changed **test file** has no module row — the run instruments what the tests
import, not the tests themselves — so it is answered with the named cases it
declares rather than reported as unmeasured. A changed path the index holds
nothing for is printed as `no row`, because *no row* and *no test* are
opposite facts.

The files listed are the ones your change changed, from the merge base with
`<ref>`, so what reached the mainline between the record and your merge base is
not listed. Each listed file's lines are measured from the commit the record was
written at, since the index's line ranges are in that commit's coordinates and
nothing else's, and a hunk from there is yours where it meets one of your
change's in the working tree: one hunk your change and those commits both wrote
is answered whole.
A path the record's commit held no file by, added or renamed since, is listed with
no row and says so, naming that commit; `--file` with the name it held reads the
coverage it recorded.
With nothing changed behind the ref, no record is fetched: in a
repository that declares suites, each suite gives that as its reason at exit 0,
and with `--suite`, or with no suites declared, it is refused. A ref that does
not read as a diff is one `undiffed` refusal at exit 2, before any record is read.

Under the regions, the answer says which changed files the test files it names
ran over and when, as an answer about one file does, with no region, and says
which ran over a changed file's text at the diff's base. Record before you
read: a case that ran another text of a changed file is evidence about that
text, not about your change. A changed region a case ran over, where
a run over another text has landed since, says which case ran it is not known.
When no listed case covers it, the first line counts it as covered only in
another text, apart from the regions nothing covered. When the record names no
commit, the `Read from` line ends `; the record names no commit.` in place of
`recorded at`.

#### Asking from a failing test

When a test that passed at the last green commit fails now, the question turns
around: which of the changes since then did this test stand on? `--since` with
`--cases` answers it. The diff names every file changed since the merge base
with the ref; the answer lists only the regions the chosen cases reached, each
file with the commits since the ref that changed it, read from git's
first-parent history:

```bash
variance covering --since origin/main --cases src/checkout/total.test.ts
```

```text
Read from the 3 cases of src/checkout/total.test.ts, not the whole suite.
The cases stood on 1 of 3 files changed since origin/main: 1 changed region.
Read from the record, recorded at 8a72c74.

src/checkout/total.ts
  changed by 4f1c2a9e0b7d feat: discount by tier
  41-60 function applyDiscount — 3 cases
    ...
1 other file changed since origin/main was not reached by the cases, and the record cannot say whether they reached 1 more.
```

The summary counts the regions it lists. The closing line counts the rest
apart: files the record measured the cases did not reach, and files it cannot
say of — one it holds no row of, such as a new file, one changed outside every
recorded region, such as a new function, or one whose changed region ran while
its module loaded with no graph naming who loaded it. A listed file says how
many of its own changes are of that kind. A region the cases ran only in the
text an edit replaced is listed as a suspect, marked overwritten and counted
apart from the regions they entered (`stood` under `--format json`). When the cases stood on
none of the change, one line says so, and it says no change the record saw
explains the failure only when the record measured every changed file. A reached file no commit since the ref changed
is named as changed in the working tree. The commits are the file's, not the
region's: the record's line numbers are in its own commit's text, which a
line-range history from the tip would not read.

#### What a change moved

A change to a test does its work on lines the diff does not show. The test that
stops calling a function takes that function's coverage with it, and the
function's file is not in the diff. `--against` reads a second record, the
base, and compares the two region by region:

```bash
variance covering --since origin/main --against base/coverage.bin
```

```text
Against base/coverage.bin at 3f9e21c07a44: 1 lost, 1 hidden, 2 gained.
  lost     src/checkout/total.ts 62-66 branch applyDiscount — was total.test.ts > applies a cap
  hidden   src/checkout/tax.ts 12-30 function taxFor — was tax.test.ts > rounds; stopped: tax.test.ts > rounds
  ...
src/checkout/total.test.ts now enters formatTotal in src/checkout/format.ts (2 regions), and no longer enters applyDiscount in src/checkout/total.ts (1 region).
```

With `--format json`, each region that moved carries `edited`: whether the diff
touches the function it sits in. A region that lost its cases with
`edited: false` lost them to a change elsewhere, such as a caller that stopped
calling it. A changed line that opens or closes a nested function, such as
`xs.map((x) => {`, counts as an edit of the nested one. The function around it
then carries no `edited`, because the line may be its edit too. Nor
does any region of a file git names as changed without showing its lines, such
as one marked `-diff` in `.gitattributes`.

A region is matched across the two through git's diff from the base's commit to
your working tree: the diff carries each region at the base to the lines it
stands on now, so a function your change moved down the file is still the same
function. Siblings of one name, such as three `.filter` callbacks in one
function, are told apart by their lines too, so deleting one of them does not
read as the others losing and gaining theirs; the answer counts those as
renumbered. A region the diff carried onto lines where only a region of
another path stands, with no edit in its function before it to explain the new
path, is not compared: the answer lists it as not compared, with where it
landed. The diff cannot always say which region an edited one is. When an edit
writes a second callback beside one of the same name and changes the first,
either may be the callback the base has. When an edit leaves one of two such
callbacks, it may be either. The answer then lists each base region that a
case ran, or that may be a region a case runs now, as not compared, and calls
no region lost or gained for it. Each region whose cases changed is one of four:

- **lost**: cases walked it at the base, none do now, and every case that could
  have reached it finished. The region is no longer run.
- **hidden**: the same, except a case that could have reached it stopped. The
  case is named, and whether the region is still run is not known.
- **thinned**: several cases walked it at the base, one does now.
- **gained**: no case walked it at the base, one or more do now.

A region is not lost, hidden or thinned when a case that walked it at the base
has not run since the code of that file changed. That is so when the last run
left out the test file, and when it ran only part of the file, such as one test
picked with `-t`. The record keeps such a case and marks it as not known to walk
the changed code. The answer lists the region as not measured, and does not say that the
test file no longer enters it. A region is lost once every case that walked it has
run again and stopped entering it, also when the run left out other cases that
the base knows did not walk it. The mark counts for the whole source file: a case marked anywhere in
the file is not known to walk any region of it until it runs again.

The same holds for a case that neither record is sure of. Such a case is marked
in the file now, and the base does not know which regions of the file it ran:
the base marks it there too, or does not hold it. While it has not run, no
region of the file is lost. `--cases last` compares with the test files that ran,
so there it is any marked case of another test file. The answer names it after
*maybe*, beside the cases the base knew of.

A region walked now is not gained when the base knows no case of it, but marks
one that may have walked it. The answer lists it as not measured at the base,
with that case.

A region that stayed walked is not listed. When nothing moved, the answer prints
*no region moved*, because an empty list and a comparison that was not made
are different answers.

The base is the record your base branch made, restored in CI into a directory
of its own before this run writes. It names the commit it was made at, and your
clone needs that commit: a base that names none, or names one your clone does
not have, is not compared, and `covering` exits 2 and prints which. Fetch the
commit with `git fetch origin <sha>`, or check out every commit in CI with
`fetch-depth: 0` on `actions/checkout`. When that commit is behind the merge
base, the files the base branch changed in
between are left out and named, because what moved in them is that branch's
doing, not yours. `--against` answers in `text`, `refs` and `json`; `refs`
names the moved regions' cases by the numbers of its case table.

### Handing the coverage to a reviewer before CI runs

```bash
variance review --since origin/main --format handover
```

points to the coverage of the changed area as one folded `<details>` block for
the pull request body. A review bot reads the body when the pull request opens,
before any check has finished. A changed function gets a line when there is
something to look at: 🔴 when part of it ran under no case, or has none in a
record from before the change, ❔ when a case ran part of it in a text an edit
wrote over, so no case is known to have run it, 🔵 when the change rewrote it
whole and no case has run it yet; otherwise the review comment's mark for its furthest
reached part: 🟡 far, 🟠 a distance not measured, ⚪ only while its module loaded.
A reached line names how many cases and the first test file to open. A function
every case reached from a test file that imports it is only counted. Absences
come first; past twelve lines the rest are counted, and the block ends with the
`variance covering` command that reads one file in full.
Every declared suite is read, and when more than one is, each line names its
suite; a suite whose record cannot be read is named with the reason, and one
named with `--suite` fails instead. When a suite ran on the change, the runs
on the change alone answer for every changed file it read: a record from before the
change stands at the lines its functions have now, but its cases reached the old code.
Where the change wrote what may be code of a recorded function whose own lines
cannot be told now, the block names the function and says why. No function of a file
whose recorded text is gone is named, and the block says so.
Elsewhere a record from before the change answers, and a summary with no gap in it
counts what only it reached; when the block reads both, a line it answers says *in the
record*. The block sits between `<!-- variance-authority: handover -->` and
its closing marker: the block a later run prints is pasted over everything
between them.

It reads the record this machine holds. `--from-run`, `--out`,
`--coverage` and `--against` read or compare what a run made, so a handover
refuses them, and it leaves out the cases local runs moved: CI's comment
reports those.

### Review: what a change did, for the person merging it

`covering --since` lists every changed region. The person deciding whether to
merge needs the counts first: which edits change nothing that runs, which new
code no case covered, which code only a distant test covered, and what changed
where no import shows it. `review` reads the recording the suite just wrote and
answers that:

```bash
yarn test
variance review --since origin/main
```

```text
Changes since 3f9e21c07a44.

2 changed regions in 1 file: 1 new, 1 modified.
- 1 no case covered: 1 new.
- 0 covered only by tests further than one import away.

Edits:
      1  top-level values
      1  not a module

Changed regions (new or moved in brackets):
      1 (0)  covered by a test that imports the file, or is the file
      1 (1)  no case covered it

Cases: 1 added, 0 removed, in 1 test file.
- src/checkout/total.test.ts: + rounds

Before any import: 1 changed file the tests declare as a precondition.
- config.json: 1 of 1 test files

Regions not covered by a test one import away:
  src/checkout/total.ts:5-7 function round — no case covered it (new)
```

Each part comes from the party that owns the answer:

- **Edits** reads each changed module from both of its texts: comments, types
  and formatting change nothing that runs; otherwise the change is to function
  bodies only, to top-level values, or to what the module loads. A changed
  file that is not source, such as `config.json`, is counted as not a module.
- **Changed regions** counts each changed function or branch by the tests that
  covered it. When the only tests that ran a region are further than one import
  from its file, a failure there points at code the test never names. A region a
  case ran only in a text an edit wrote over is counted on its own line: no case
  is known to have covered it. A branch inside an uncovered function is counted
  once, with the function; `--format json` keeps every region. Each region is
  new, modified or moved: new when the change wrote every line of it, moved when
  those lines are text the diff removed, from that file or another, and modified
  otherwise.
- **Cases** added and removed are read from the case index, per test file.
- **Before any import** names changed files the test runner loads before any
  test, such as its config, or declares in `preconditions`, and how many test
  files depend on each. No import graph shows them.
- Installed packages the lockfile changed come last, because nothing in your
  own source shows them either. Each one your code depends on is followed to
  your files: the chain of packages from the one that changed to the one you
  import, the files that import it, and how many test files run them. A bump
  you never import directly reads `picomatch` → `micromatch` →
  `src/glob.ts`. Packages nothing of yours depends on are named on one line.
  Workspace manifests whose entry points changed follow.

The diff starts at the merge base with `<ref>`. Without `--since`, it starts at
the commit the recording stood at before the first run at this commit. Every
run writes that commit, with the test files it ran, to `coverage.runs.json`
beside the recording, so after a `yarn test` on a branch, `variance review`
alone answers for everything since the previous run. When the recording
already stood at the commit you ran at, as a worktree's first run at its base
does, the start is that commit and the change is your working tree. When the
runs record beside it names another commit, as it does after a landing that
stopped between the recording and the record, the start is the commit the
record names. A retry or a second shard at the same commit keeps the same
starting commit and adds its test files to the list. Shards landed with
`variance journeys <shard>...` count as one run at the shards' commit.

That commit is a start only when the one you ran at descends from it, and the
review reads that from git. A run after checking out an older commit, or
mainline shards landed over your branch's runs, has no previous commit to start
from, and is read like the run below. When git cannot tell, because your clone
does not hold that commit or is shallow and cut between the two, the review is
refused and names the commit to fetch.

A run in a checkout that had no recording before it, such as a fresh clone,
has no previous commit to start from. When the root config gives that suite to
the [share](sharing.md) with `"carry": "share"`, the review starts at
the commit your mainline published its record at, compares cases with that
record's, and prints that in its first line:

```text
Changes since 51ab09e7c2d4, where mainline main published its record of "unit", 3 commit(s) behind the merge base with this checkout. 1 run at 9c4e1d2a07b8 recorded 4 test files.
```

A record published past your merge base with the mainline is at a commit your
branch does not contain. The review starts at the merge base instead, names
both commits, and does not compare cases with the record's, because they were
recorded over commits your branch does not have:

```text
Changes since 2f07c1a9be3d, the merge base with 51ab09e7c2d4, where mainline main published its record of "unit", 2 commit(s) past the merge base with this checkout. 1 run at 9c4e1d2a07b8 recorded 4 test files.
```

The record a branch published to the share, on its `branch/<name>` line, is
never the start: the review would measure the change against itself. `--since`
still names the start. When the mainline's record cannot be read either, the
review stops, and the message names what the share answered.

The review also lists the regions whose cases changed. It compares them with
the cases the runs at this commit replaced, which the suite keeps beside its
case index with the commit they were recorded at. What the base's branch changed
after that commit is left out and named, as in
[What a change moved](#what-a-change-moved). Only the test files that a run at
this commit wrote to the case index are compared, as are the cases each test
file added and removed. A run that writes no case index, such as one whose test
files run in a page, replaced no case: the review names its files and compares
nothing for them. A Vitest, Jest or Rstest run whose every test was skipped
before it started writes an index with no case in it. The cases an earlier run
recorded for a file stay when the runner skipped the file's hooks too, and one
whose code changed since is listed as not measured; Jest runs the hooks of a
file that holds a todo, and that file's earlier cases are retired. A second run at this commit that ran a test file
again retired cases that name no commit to diff from, so the review compares no
case and says why, in every format, under `motion.undiffed` in `review.json`;
the rest of the review is answered as usual. Commit, and the first run after it
compares again.
`--against <record>` compares with a case index you hold instead. `--out <dir>` writes `review.json` and `review.md` beside what is
printed. The markdown starts with a hidden marker line, so a pipeline finds its
own pull request comment and edits it instead of posting another.

`--coverage` includes coverage for every declared suite in the same review,
and reads the changed regions from every suite too. A suite answers for a
changed file it ran as the tree holds it, so a region no unit case entered and
an integration case ran is counted as run, by that case; each region is read
from the suite that came nearest. Where no suite ran the file's current text,
the suite named with `--suite` answers alone, as it does without `--coverage`.
The comment leads with the changed-code finding, which test files ran, and the
execution changes per suite. Percentages, each suite's coverage in and out,
and source inventories are folded under **Coverage by suite**. Each suite keeps
its own denominator and baseline; a missing record or baseline is named rather than counted as zero.
The coverage readings travel in `review.json`, so `--from-run` prints the same
evidence without reading the laptop’s recordings.

In CI the review runs after the suite, over the recording your base branch saved
to the runner cache (the directory [the cache](cache.md)
describes). On GitHub, `Variance-Authority/action/review` restores the
mainline's record before running your test command. On a pull request it
builds the source index and runs the test files the change needs. A mainline
push runs the whole suite by default. When selection has no recording to read, a
pull request runs [the test files that import a changed
file](selection-safety.md#before-the-first-recorded-run). The action reviews and saves what
ran, writes the review to the step summary and to the pull request as one
comment updated in place, and marks each changed function no case covered on
the diff.
[Review coverage on every pull request](review-coverage.md)
has the whole job:

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: yarn test
```

`--fail-on-uncovered` makes the review a check a project can require. It prints
and writes the same review, then exits `1` when the count of changed functions
holding code no case ran is above zero, and names that count on stderr. There is
no percentage and no threshold. With `--coverage` it reads every suite, and each
file is judged by the suites that ran it as it stands; without `--coverage` it
reads the named suite alone. It exits `2` when no suite ran a changed file as it
stands, since which functions ran is then not known, and when source changed
outside the record and nothing shows a run of this change. A source file a run of
this change did not load is not counted, whether its functions are new or edited:
a run that never loaded a file has no answer about it. It is named on stderr
instead, and the exit stays `0` if nothing else is counted. A JVM project cannot
require this check: the agent's rows do not name the text they ran, so a change to
a recorded file always exits `2`. The action takes it as
[`fail-on-uncovered`](https://github.com/Variance-Authority/action#requiring-that-a-changes-functions-ran).

`--fail-on-lost` asks the other question a project can require: whether the
change stopped running what its mainline ran. It reads the comparison `--coverage`
prints, whether or not `--coverage` is named, and exits `1` when a suite's base
ran a region no case runs now, naming the count per suite on stderr, or ran a
file the checkout still holds and the suite no longer loads, naming the file. A
region deleted with its code is not lost, and one the comparison could not pair over an
edit is not counted. A suite with no base, or one that could not be read, is said
on stderr and does not fail: nothing was compared. The action takes it as
`fail-on-lost`.

The markdown's first line names what it read: the commit reviewed, the commit
the change starts from, the commit the cases ran at, and the commit of each
recording coverage is compared with. In CI on a pull request the checkout is
GitHub's merge of it, so the comment names the pull request's head, the merge
it was tested as, and says it describes an earlier commit once the head moves
on. Each changed place links to its lines at that commit.

When the changed functions sit in more than one package, the verdict is followed
by **Where this change lands**: one row a package, as its nearest `package.json`
names it, with its changed functions counted by mark, how many of them hold code
no case ran, how many of the rest hold code no case is known to have run, a
column shown only when one does, the packages whose tests ran them (`own` for
its own), and how many other packages import its changed files through any
number of imports, type-only ones included. A function is counted under the mark
the table of what ran gives it, for the nearest test that entered it, so a
function a case entered is never counted under 🔴; a branch in it no case ran is
counted in the next column, beside the functions no case entered. Packages with
code no case ran come first, then those with code no case is known to have run,
then those with the most functions no test importing their file ran. The table
stays within 10 rows in a repository of any size: past that, the packages whose
every changed function a test importing its file ran, in full, are folded into
one row, and the packages that do not fit above it into another. `review.json`
lists every package under `changedPackages`.

Changed functions are listed in one table: how the edit wrote each (new,
modified, or moved and from where), the cases that entered it, and the cases
that ran a changed line in it. A case entered a function when it called into
it, and ran a changed line when it entered the function and `variance covering
--line` names it for a changed line in it, so a test that calls the function and
takes the branch the change left alone is counted in the first and not the
second. The cases added and removed come
first, the legend for the marks above the table, and the table's 100 rows name
the first three test files of each function; the cases by title are in
`review.json`. Files not in the record, cases moved against the base and each
changed file are folded under **Recording scope and limitations**, which lists
the first 40 moved regions, test files whose reach moved, and files not
compared, and counts the rest.

Under the table, folded, the changed functions are drawn as a Mermaid diagram,
those no case ran included: each under its file, coloured by how near the
nearest case that ran it is, with its edit and both counts, and an edge from
each test file whose cases called into it. A red function with no edge is one no
case ran; a ❔ function is one a case ran in a text an edit wrote over, so no
case is known to have run it. The diagram draws 24 functions, those no case ran
first, then those no case is known to have run, then those a file only loaded,
then those furthest from their nearest case, and the 8 test files that reach the
most of them, and counts the rest.

GitHub rejects a comment longer than 65,536 characters, so a longer markdown
review is cut at a line break before that length, and its last line gives the
number of characters not shown.

When the cases that entered a function recorded more than one value of a
precondition, its row names every value — `ran under flags:discount=false,
flags:discount` — so you see which states ran the change without asking
`covering --where`. When they read a breadcrumb, the row splits them by what
they read — `flags:express read false by 1, true by 1, not by 6`, where `not`
counts the cases that entered the function and never read the key — so new
code behind a flag that only the flag-on case reached shows
`flags:express read true by 1`. `review.json` keeps each case with the
preconditions it recorded and the reads its code made, as `preconditions` and
`reads`, and any misused breadcrumb as `misused`, the way `covering` prints
them. For a record made before cases recorded preconditions, the
state they ran under is printed as unmeasured, and cases from a runner that
does not record preconditions are counted apart from the cases that recorded
nothing.

A comment shows part of the answer, and `review.json` holds all of it. It
names each case once, under `cases`, ordered by test file, title and id, and
each changed region lists the cases that entered it under `called` by their
place in that list, so a change that moves most of a suite weighs its regions
plus its cases, not one times the other. The places hold within one file only:
to compare two reviews, match cases on `id`. A region's test files are those of
its cases, so the file leaves them out. `version` names the shape, `2` for this
one. Upload the `--out` directory as an artifact, and anyone with the GitHub
CLI can print the whole review in their own terminal:

```bash
variance review --from-run https://github.com/acme/shop/actions/runs/36531792356
```

`--from-run` takes a run id or the URL of a run or one of its jobs. It runs
`gh run download` for the artifact `variance-review`, or the one `--artifact`
names, and prints the `review.json` inside in the format asked for. It reads
one written before `version` too, and one larger than a single string holds, a
member at a time. The review
is the one the run made, so `--since`, `--against`, `--suite` and `--out` are
refused beside it. When `gh` is not installed, or the artifact has expired, the
message names which.

A suite split over several invocations at one commit keeps the base's cases for
every file any of them ran. Once an invocation runs a file a second time, that
file's replaced cases are this commit's own, and the review no longer names a
commit for them.

`variance index` comes first because the review reads from the file graph which
tests import each changed file, and under CI the graph is read from what `index`
published, never built on demand. A region covered only by a test the published
graph does not list, such as one added after `index` ran, is counted on its own
line, because its distance was never measured; it is not counted as further than
one import away.

### Coverage: how much each kind of suite runs, and what changed it

`coverage` counts the regions each suite ran, over every region any suite
loaded, and prints how many regions more than one kind of suite runs and how
many only one kind runs. It reads the case index each suite already wrote, so
there is no second instrument and no second run:

```bash
variance coverage
```

```text
coverage at 7556a03a, recorded at 63e1d779 — 4,812 regions in 311 files the suites loaded
  any suite           4,344  90.3%                        over this text; ran in any text 4,356 (90.5%): 12 over an older text
    checkout  e2e     3,900  81.0%  recorded at 7556a03a  over this text; ran in any text 3,900 (81.0%): 0 over an older text
    stories   visual  677    14.1%  recorded at 63e1d779  over this text; ran in any text 718 (14.9%): 41 over an older text
    unit      unit    3,352  69.7%  recorded at 7556a03a  over this text; ran in any text 3,352 (69.7%): 0 over an older text
  more than one kind  2,910
  one kind alone      1,446  unit 380 · e2e 986 · visual 80
  nothing ran         339
  ran only at load    117
```

Each number is a count of regions, the functions and branches the recording
cuts a module into. A region counts as run when a case called into it. A
region that ran only while its module loaded is counted on its own line,
because loading a module runs its top level for whichever test imported it
first, so the count is lower than a line coverage tool reports for the same
run. Every suite's share is taken over the same total, so `visual 14.9%` is
14.9% of the code any suite loaded, not of the code the visual suite loaded. A
suite the root config declares and that has not recorded is printed as
`unrecorded`, never as `0%`. When two suites cut one module into different
regions, the regions one cut has and the other does not are counted as not
joined.

When none of the requested suites has a case index, `coverage` exits `2`. For
a requested suite configured to share whose checkout has no record of its own,
the refusal gives `variance share --suite <name>` once a mainline can be chosen
for the share; with none, it names no command. Run that command from the
checkout named by the refusal, then ask for coverage again.

Each row leads with what ran over the text you hold, and the last column says
what ran in any text and how much of that ran over another. A suite recorded
before your last edit to a file ran the file as it was then: a region the edit
touched is counted over an older text, and a region it left alone counts as run
over yours. `any suite` counts a region over an older text only when no suite
ran it over the text you hold. Run over your text means the region's own text
is the one a case ran, not that its behaviour was verified: a region whose
callee changed since the run still counts as run over your text. Texts are compared by the name git
gives them as blobs, the name the [source index](cache.md)
holds for each file, so `coverage` reads a file only to diff two texts whose
names differ. A file gone from the checkout ran over a text you no longer hold,
so its regions count over an older text. A row that names no text counts as
not known, and a line under the table says why: a record made before rows
named their text, a JVM record, or a run whose file changed again before it
landed. So does a suite that does not say which text it ran, beside one that
does, and a file the source index does not hold that is not gone: one it does
not read, or one git ignores. In CI the index your `variance index` step
published is brought up to the checkout first, paying only for the files that
differ, and an index that cannot be brought up counts every region run as not
known. `--format json` gives the parts as `over.this`, `over.older` and
`over.notKnown`, beside `run`, which counts what ran in any text. The total
over the source carries the same split.

`--format badge` prints the share `any suite` leads with as a
[shields.io endpoint](https://shields.io/badges/endpoint-badge), for a badge
in your `README.md`:

```json
{"schemaVersion":1,"label":"regions run","message":"90.3%","color":"blue"}
```

With no region counted there is no share to print, so it prints nothing and
exits `2` with the reason. The review action's
[`badge` input](https://github.com/Variance-Authority/action#publishing-a-badge)
publishes this file on every push to your default branch.

`--format html` writes the same answer as one page to open in a browser, on a
desktop or a phone. It opens on what changed since the base: the ratio before
and after, each suite's regions that started and stopped running, the test
files whose reach moved and the source files where regions started and
stopped running, and a line for what no suite loads. Then it shows each suite's regions run, run only at
load and loaded. With `--packages` it lists every package with its files, the
packages with the most regions not run first, and with `--fan-in` the test
files that cover each file, by kind. Folded under them is what each kind of
test runs alone and what several share, and last, every directory no suite
loads. The page draws what the flags count and counts
nothing more, and it refuses `--session` and `--bridges`, which it does not
draw. It fetches nothing, so it opens from an artifact as it is. With
`coverage-page: 'true'`, the review
action uploads it as `variance-coverage-<suite>.html` and links it from the
comment.

With a base, each count is printed at the base and now, beside the parts that
add up to the change:

```text
coverage at 7556a03a against each suite's base — 4,812 regions (4,790 at the base) in 311 files the suites loaded
  any suite           4,356  90.5%                                                                  over this text; ran in any text 4,310 → 4,356 (90.0% → 90.5%): 0 over an older text
    checkout  e2e     3,900  81.0%  +51 newly run · −2 no longer run · +19 run in 22 added regions  over this text; ran in any text 3,832 → 3,900 (80.0% → 81.0%): 0 over an older text
    stories   visual  718    14.9%  −716 no longer run · −3 no longer run after a case stopped      over this text; ran in any text 1,437 → 718 (30.0% → 14.9%): 0 over an older text
    unit      unit    3,352  69.7%  +4 newly run · −9 no longer run · +4 run in 22 added regions    over this text; ran in any text 3,353 → 3,352 (70.0% → 69.7%): 0 over an older text
  stories: src/checkout.stories.tsx no longer runs Checkout, Basket, Address, Payment in src/checkout/checkout.tsx and 208 more functions (716 regions) at the base
  unit: src/checkout/total.test.ts no longer runs total in src/checkout/total.ts (3 regions) at the base
```

Each part is signed by what it does to the count. `newly run` and `no longer
run` are regions whose cases changed, the `gained` and `lost` of
[What a change moved](#what-a-change-moved); `no longer run after a case
stopped` is its `hidden`. `unmeasured` regions had, or may have had, a case that has
not run since the code of that file changed, so they are not counted as no longer
run. `run now, and not known to have run before` counts the regions the base
marks such a case for, so they are not counted as newly run. `had run in 1 region the edit left
unplaced` counts the base regions an edit left beside others of their name, so
that nothing says which region each is now, and `run in 2 regions it may be now`
counts those others. They are not counted as added, removed, newly run or no
longer run. `added regions` and `removed regions` are regions
only one of the two records has, in a file both have, and `newly loaded files`
and `files no longer loaded` count the files only one of them has. `run by
fewer cases` is unsigned, because those regions still run. The signed parts add
up to the change in the count, and the markdown says so when they do not. The test files whose regions changed most
are named under the table, up to three that stopped running regions and three
that started, each with the functions its moved regions sit in, file by file,
or a count of them when there are more than four; a count says how many test
files were left out, and `--format json` lists every one.

Each suite's base is the record its mainline published to the
[share](sharing.md), for a suite the root config gives to it with
`"carry": "share"`. For one suite, `--suite <name> --against <record>` names a
case index instead. The comparison is printed only when every recorded suite has
a base, because every share is taken over the regions all the suites loaded,
and a suite missing from the base changes that total for all of them. Each
suite with no base is named with the reason.

A base's regions are paired with the current ones through git's diff from the
commit the base was recorded at, as `covering --against` pairs them. A base that
names no commit, or one your clone does not have, is not compared: `coverage`
and `review --coverage` exit 2, name the commit, and print how to fetch it. In
CI, check out every commit with `fetch-depth: 0` on `actions/checkout`.

A record holds only the modules some suite loaded, so a file that no suite
loaded is in no record. `coverage` reads the rest from the
[source index](cache.md), which stores the size of every JavaScript
and TypeScript file it parsed: its bytes, the lines that hold code, the regions the recording would
cut it into, and how many names it exports. The files no suite recorded are
listed by directory, and the share is printed again over every region in the
source:

```text
source: 338 files reached from the entry points of packages/apps/main
  before reach                     4 files   212 lines    61 regions
  recorded by no suite             27 files  1,203 lines  388 regions
    packages/apps/main/src/legacy  12 files  610 lines    201 regions
    packages/apps/main/src/admin   9 files   402 lines    131 regions
    libs/ui/charts                 6 files   191 lines    56 regions
  total coverage for 4,417 of the 5,261 regions: 84.0%, 1.4% before reach; of what a suite ran, 4,347 over this text, 9 over an older text
```

Tests, `*.config.*` files and declaration files are not source here, because no
recording instruments them.

*Before reach* is what the test harness loads: the files the runner's config
reaches through its imports, as the recording names it
([changes before and beyond reach](changes-before-and-beyond.md)).
Only the part of it the scope's entry points reach is counted, so the config
itself is in no scope. Those files ran under every test and no record holds a
region of them, so the second share counts them as run and prints how much of
the run they are: code every test runs and no test is aimed at.
`--format json` names every file.

Without `--from`, the source is what every declared directory's entry points
reach, and a table under the share gives each directory a row; a file none of
them reaches is not counted. With no entry points declared, the source is every
file the index holds. `--from <dir>` counts one part of a repository on its own. The
source is then what the directory's entry points import, followed through every
import, so a shared package the application imports is counted with it and a
sibling application is not. Every count above the source lines is narrowed to
the same files. The root `variance.config.json` declares the entry points, as
paths relative to each directory, where `*` matches within one path segment and
`**` matches any number of segments:

```json
{
  "entrypoints": {
    "packages/apps/main": ["src/main.tsx"],
    "packages/apps/next": ["app/**"]
  }
}
```

A directory with no entry points declared starts from every file under it, and
the first line prints that. A pattern that matches no file is named.

The same declaration starts production in the code map, beside each package
manifest's entries: `variance ask orient --roles <folder>` reads a file they
reach as production, and a file no root and no test reaches as a loose end.

To leave a part of the repository out of the count — a marketing site nothing
measures, say — declare the repository root as the directory (`"."`), with a
pattern for each top-level directory you do count. What the patterns do not
name, and nothing they name imports, is not in the source.

`--packages` gives every workspace the root `package.json` names a row of that
table:

```text
                  own     before reach  with imports  before reach
  packages/cli    81.9%   0.0%          85.7%         1.1%
  packages/sense  59.5%   3.3%          65.3%         3.2%
```

*Own* counts the package's own files. *With imports* counts everything its
files reach, including the other workspaces they import. Each is followed by
how much of what ran is before reach.

One coverage figure hides how the code was run. A package at 100% can be run
entirely by the tests of the packages that import it: split a component into
three files and move two of them to a shared package, and the coverage stays
where it was while the shared package has no test of its own. So the next table
parts each package's coverage over its own regions (the figures are
illustrative):

```text
coverage of each package, over its own regions: what its own tests ran within one import hop and further, what only its consumers' tests ran, what nothing ran, and each kind of suite's own tests; `own` is a share of every source file in the package's folder, or in its declared entry points and what they import, generated code, helpers and files no suite loaded among them
                 regions  coverage  own ≤1 hop  own further  consumers only  nothing  unit   e2e    by
  packages/cli   9,790    81.9%     38.2%       43.7%        0.0%            18.1%    72.4%  41.0%
  packages/help  2,327    88.9%     21.4%       57.7%        9.8%            11.1%    79.1%  12.3%  packages/cli 229
  all            12,117   83.2%     35.0%       46.4%        1.9%            16.8%    73.7%  35.5%  packages/cli 229
run only by other packages' tests
  packages/help/src/  229  packages/cli 229
    tools/            210  packages/cli 210
      uses-of.ts      32   packages/cli 32
      uses.ts         28   packages/cli 28
what nothing ran, by file
  packages/cli/                   1,772
    src/generated/parser.js       1,204
    src/commands/coverage.ts      311
    in files no suite loaded      257
  packages/help/                  258
    src/tools/render.ts           258
```

Every share is over the package's own regions, test files left out, and the
four middle columns part them: *own ≤1 hop* is what a test of the package ran
from a file that imports the code directly, *own further* what only its tests
further away, or at a distance the walk did not measure, ran, *consumers only*
what only other packages' tests ran, and *nothing* what no test ran, a region
that ran only while its module loaded among it. *Coverage* is the *own* figure
of the table above, so a region that ran before reach is in it and in no part,
and a line under the table counts those. Each kind of suite the config declares
gets a column of what the package's own tests of that kind ran. The hops are
the import walk `--at-distance` uses: without `relations` in the suites, and
under `--at-distance`, whose band is already the distance, the two own columns
are one, and *nothing* reads *not in band*: a region a test outside the band
ran is in it. With more than one package, `all` adds up every package the run
covers, a package no test ran among them, though that package gets no row: a
line under the table names each one.

A region is the package's own when one of the package's tests ran it, whoever
else did too. A region that only other packages' tests ran is counted apart,
under each package that ran it. The tree walks the five packages with the most
such regions down to their files, largest first, so the first file named is the
first place to ask whether the package needs a test of its own. A region a test
entered only while its module loaded counts for no package, and test files are
left out. A package here is a row of the table, and a file belongs to the
deepest one that holds it, so a suite kept at the repository root belongs to
`.` and everything it runs elsewhere is another package's. `--format json`
lists every file under `ownership`.

The list after it names the files behind the *nothing* column: for the five
packages some test ran with the most of it, the package's figure, the five
files holding the most regions no case called into, and what files no suite
loaded hold. *Own* is a share of every source file in the package's folder, or
in its declared entry points and what they import, generated code and helpers
among them, so a low share can be one file, and the list names it first. The
files and the line for what no suite loaded add up to the package's figure.
Under `--at-distance` it names the files behind *not in band* instead.

Owning a region is not the same as testing it closely. A package's own
integration test can reach a helper four imports down, and an import chain can
run inside one package as easily as across two. `--at-distance <hops>` counts
each region by the nearest test that ran it, in any suite, in the band
`covering --at-distance` takes:

```bash
variance coverage --at-distance 0-1
variance coverage --at-distance 2-
```

```text
coverage at d2f48eba, recorded at a7a1bd13 — 41,601 regions in 1,186 files the suites loaded, counted where the nearest test that ran the code is 0-1 import hops away; 2,235 regions run from no measured distance, in no band
  any suite    24,998  60.1%    over this text; ran in any text 24,998 (60.1%): 0 over an older text
coverage at d2f48eba, recorded at a7a1bd13 — 41,601 regions in 1,186 files the suites loaded, counted where the nearest test that ran the code is 2 or more import hops away; 2,235 regions run from no measured distance, in no band
  any suite    10,438  25.1%    over this text; ran in any text 10,443 (25.1%): 5 over an older text
```

A test's own file is `0` hops from it and a module it imports directly is `1`,
walked over the modules the test entered. A region counts under `2-` only when
no test ran it from closer, so the bands split what ran: here 24,998, 10,443
and the 2,235 no walk placed add up to the 37,676 regions run with no band.
Within a band, only the crossings of the tests in it are kept, so `--packages`
under `--at-distance 0-1` names the regions only another package's near tests
ran. The band also composes with `--from`. A test file the graph does not hold
is left out of every band and counted in the heading, and so are the regions
only an unplaced walk ran. The hops are measured on the import graph of the
tree as it is now, so no suite is compared with its base under a band, and each
says so.

`--packages` also counts each suite in and out over the same regions. A region
is in when a test of its own package ran it from at most one import hop, and out
when any other test ran it: another package's, or the package's own from
further away. Out and never in is accidental coverage, and in is earned:

```text
in: its own package's tests within one import hop ran it · out: any other test did · accidental: out, never in
               regions  in             out            accidental
  chromium     29,797   466     1.6%   5,642   18.9%  5,408       18.1%
  integration  29,788   1,365   4.6%   6,109   20.5%  5,496       18.5%
  unit         39,849   23,596  59.2%  27,157  68.1%  11,971      30.0%
  any suite    40,368   24,145  59.8%  28,455  70.5%  12,347      30.6%
  2,204 accidental regions ran only under tests at no measured distance
```

In and out are separate coverages, so each can reach 100%: a passing end-to-end
suite runs everything out, and the unit next to each file runs it in. They
assume the farther a test is from the code, the less it is about that code;
whether it checks what it ran is for mutation testing to say. A hop is any
runtime import, a re-export or a helper as well, and `--at-distance` leaves in
and out counted over every test. A test no walk placed is
never in, and the regions only such tests ran are counted on the last line.
`--format json` carries the counts under `earned`, per suite and joined.

`--fan-in` counts how many test files called into each region, for every file
at once. A test file counts once per region however many of its cases ran it,
and a case that ran a region only while its module loaded does not count, so an
edit runs at least these; `covering --file` names the rest:

```text
test files that called into each region
               test files  regions ran  one test file         median  p90  max
  e2e          55          5,871        2,894          49.3%  2       14   39
  integration  83          6,866        3,174          46.2%  2       11   54
  unit         1,001       35,729       9,983          27.9%  3       25   453
```

Three lists of ten files follow: the most regions only one test file ran; the
most test files called into the file, as a share of the suites that recorded it
and of their time, and per kind; and the files whose test files exceed their
median region's by the most: the most a split could save a selection by file,
since a split file still sends every test file that called into either part.
None has a threshold. Under `--at-distance` the counts read only the band. `--format json` lists
every file under `fanIn`. For one file or line, `covering` names the tests.

`--at-load` lists what modules call, construct and extend while they load, with
how many test files ran each before their first test:

```text
run as an imported module loads: 90 in 46 files
  at                                               test files                name                  from
  packages/core/src/format/drive.ts:124            1,357       called        freezeClockAt
  packages/core/src/relate/carried.ts:344          950         called        allowedKinds
  packages/sense/src/test-selection/suites.ts:121  811         extended      OperatorError         ../operator.js
  packages/sense/src/language.ts:169               697         called        languageOf
  packages/sense/src/language.ts:170               697         maybe called  carriesCode
```

`from` is the import, `require` or `import()` the name came from, and is empty
for the module's own. A static field, a decorator and a computed class key run
at load and are listed; an instance field, a function body and a callback that
did not run are not.

`maybe` marks a use the record cannot confirm: one operand of `&&`, `||` or
`??`, a branch of a conditional expression, a default value, an optional call
or its computed key, a `case` test after the first, the update of a `for`, the target of a `for…of` or
`for…in`, the test of a `do…while`, anything in a `try` block.
A record made with `mode: 'entries'` has no branches, so there every use inside
an `if` is marked too. The test files are then those that ran the code around it.

Not listed:

- what a recorded test file does at its own top level;
- calls to globals and to Node's own modules;
- what a named function calls when loading calls it: `init()` is listed, the calls in its body are not;
- a function passed by name to another call;
- `new this()` and `this.make()` in a static part of a class;
- a call through a name that is reassigned, chosen by a condition or bound by a loop;
- what a module loads with a `createRequire` made for another file.

What only a setup file loaded is a second list, told apart by the source index
`variance index` writes; when no index holds a setup file there is one list, and
the command says so. A recorded test file the index does not hold is named, since what only
it imports may stand with the setup.
A module is named as not read when it is not JavaScript or TypeScript, or when
its text has changed since the record and no copy of the recorded text is left.
`--at-distance` does not narrow the lists, and `--format json` lists every row
under `atLoad`.

`--module-state` lists the top-level variables that a module's functions write,
and each write. Such a variable keeps its value from one test to the next in the
same file:

```text
module state that functions write: 2 in 1 file
  at               name    writes
  src/cart.ts:3    total   assigned 7
  src/cart.ts:4    prices  set 8, clear 12
  not seen: a value changed through another name or by a function it was handed to, a write in a field or a static block of a top-level class, a method named by a computed key, and a method called on anything but a variable declared with a new array, Map, Set, WeakMap or WeakSet
```

A write is an assignment, a change of a member, or a call of a method that
changes an array, a `Map`, a `Set`, a `WeakMap` or a `WeakSet`, each with its
line. The method counts only on a variable declared with that collection. What
a module writes outside any function is not listed, and neither is a write by a
function that is not in the record or in a test file; a module whose record holds none of the
functions that write is named as not read. `--format json` lists every variable under `moduleState`.

`--deferrable-imports` lists the imports that only the top level of a file uses,
the one that brings in the most code first. Each row names the lines that use
the import:

```text
imports only the top level uses: 2 in 1 file
  import                              lines  test files  used at
  src/routes.tsx -> src/chart.tsx     550    2           Chart 9
  src/routes.tsx -> src/editor.tsx    200    2           Editor 10
  a static import runs what it imports when the file loads, whatever uses it: import it lazily, and move the use into a function
  not counted: code that another static import loads too or that waits behind an `import()`, installed packages, and what a test file imports itself; code a setup file loads too is counted; an import that adds no code by itself has no row
```

`export const Wrapped = memo(Chart)`, a route table that names a page,
`styled(Button)`, `createContext(defaultTheme)` and `const icon = <Icon />` are
uses at the top level. `<Chart />` inside a component is not, and an import that
any function uses too is not listed, a function the file calls at once included.
An import that a file exports again is not listed, and neither is
`import './setup'` or an import that a test file writes.

An import is listed only when it adds code by itself. When two static imports load
the same module, making one of them lazy still loads it, so neither is charged for
it, and an import with nothing else to bring in has no row. An import used only
for a type counts as such a second import unless it is written `import type`. An
`import()` of the module elsewhere does not count as one when the test file
reaches the static import through static imports alone: the static import is
charged, and it is what defeats the `import()`. When the file that holds the
static import is itself loaded by an `import()`, as a lazy route is, the module
has two lazy ways in, and neither is charged. The record does not say which files are setup files, so
what a setup file also loads is still charged to an import, and deferring that
import saves less than its row says.
Code reached in a way the source does not show, such as a computed `require`, is
charged to the import that does show.

`lines` is the length of every module that loads as the import runs and would not
have loaded without it, counted in the test file where that is the most. `test files` is how many test files it adds code to. A module that one row brings
in can have a row of its own, so the rows do not add up. A test that uses the
import still loads it, later. The lines under `used at` are those of the
checkout as it is now. The twenty largest are named, and
`deferrableImports` in `--format json` holds the same twenty. `--from <dir>`
asks about the files the entry points of one directory reach. `--at-distance` does not narrow the list.

`--bridges` names the files that calls fan into and out of: two or more files
call in, and the calls go on into two or more others. A barrel, a file that
hands on names other files declare, runs nothing when a call goes through it, so
no recorded call holds it. The command follows each recorded call's import to
the function it names, and keeps the files that handed the name on. That walk is
the one `variance index` prepares. A suite whose walk is missing or out of date
is named with why, and `variance index` prepares it.

```text
bridges: files whose own code was called and called on, 10 of 209
  file                             exports  callers  reached  pairs crossed         cases
  packages/sense/src/published.ts  6        15       11       98 of 165      59.4%  1,178
  …
  exports: a file with two or more can be split between them; a file with one holds everything behind it
bridges: barrels a called name was imported through, 10 of 55
  file                               callers  reached  pairs crossed        cases
  packages/core/src/format/index.ts  101      19       139 of 1,919   7.2%  5,758
  …
```

The first list is files with code of their own: a caller called a function
there, and in the same case that code called on into another file. `exports`
counts the values the file declares and exports, types left out, and `--format
json` names them. A file with several can be split between them. A file with one
cannot: if many files call it and it calls into many, it may be doing too much
behind one name, and the change to look at is a refactor of what is inside.
`?` means the index names no export of the file. The second list is
barrels: the caller called a function it imports through the barrel, by name or
whole. A barrel with code of its own can be in both. `pairs crossed` is how many callers
were seen reaching how many of the files, of callers times reached. A file on both
sides is not paired with itself, so such a row stays under 100%. And
`cases` is how many recorded cases crossed the file. Test files are on neither
side. Each list is ordered by its narrower side and names ten files; `--format
json` lists every one under `bridges`. `exports` is no verdict: nothing here says
a file should be split.

Only observed calls count, and a case keeps one caller for each function it
called, so a caller may reach more than its row shows. The last line
counts the files that import two and are imported by two and were not seen
crossed on both sides, which does not show that no call crosses there.
`--from` limits which files are named, and `--at-distance` does not change the
lists. Selection never reads them.

`--session <name>=<path>` sets a run you made yourself beside the record: V8
coverage exported from a browser or a Node process on your own machine, with
the app built as you would ship it. Give it once per run. It reads Playwright's
`page.coverage.stopJSCoverage()` written as JSON, CDP's
`Profiler.takePreciseCoverage` result, or a `NODE_V8_COVERAGE` directory, and
follows each script's source map back to the files the record holds. A page's
scripts are named by URL, so `--served <dir>` says which directory the server
served them from:

```bash
variance coverage --suite e2e --session flow=flow.json --session manual=manual.json --served dist
```

```text
sessions
          functions ran  loaded, not run  ran in another text
  flow    29             6                0
  manual  26             9                0
ran by a session, by no recorded case — 5 functions
src/main.tsx
  reduce/filter.arg0    20     manual
  exportTodos           34–36  manual
  exportTodos/map.arg0  35     manual
  Shell/anon#2          46     manual
  Shell/anon#6          50     manual
```

A session is read function by function, in the regions the record cut, and is
never written into the record: no session becomes a case, so `select` and
`shards` answer as they did. A function whose text in the session differs from
the checkout's is counted apart, since no case can be counted for it. Every
script or source a session ran that no function is named from is named with its
reason: a script no file on this machine answers, one whose file no longer
holds the text Node ran, a map it could not read, a source outside the checkout
or in `node_modules`, and a text that could not be parsed. `--format json` lists every
function of every file a session loaded under `sessions`, with each session's
verdict and the test files that entered it.

`--format markdown` prints a table for a job summary, and `--format json` prints
every count. `coverage` exits `0` whenever it could read the records, whatever
the numbers are: a threshold is a line in your own workflow.

### Watch: ask about a suite that has not finished

A finished run leaves a file, so any number of processes can open it whenever
they like. A run in flight leaves nothing, and the only copy of what it reported
is in the memory of whatever was listening at the time. So somebody has to be
listening *before* the suite starts:

```bash
variance watch
```

It prints the one line the suite has to be started with, and stays up:

```
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:54321
```

That variable goes wherever `VARIANCE_AUTHORITY_EVENTS` goes, and **none of it
is about visual regression** — a test that takes no screenshot reports exactly
what one that does reports. Start the suite in one shell and ask from another:

```bash
variance ask self --at http://127.0.0.1:54321
variance ask run-signals --at http://127.0.0.1:54321
variance ask waiting --at http://127.0.0.1:54321
variance ask ran --at http://127.0.0.1:54321
variance ask test-signals --test 'checkout settles' --at http://127.0.0.1:54321
```

`--at` defaults to `VARIANCE_AUTHORITY_VANTAGE`, so a shell that already exports
it for the suite asks with nothing extra typed. Ask `self` first: it prints
where the watcher is listening and what it has heard, which is what separates a
run that reported somewhere else from one that has not started. `run-signals`
marks the test still going with `▸`; `test-signals` gives everything one test
announced, in order, with the realm that announced each and the work that
started without finishing — the answer a timeout cannot give, because a runner
reports only the condition a test was waiting for. `waiting` lists tests paused
at an observation. Use the address your watcher printed in place of `54321`.

`ask diff --at` works here too, against the reading the watcher handed out last.
The watcher keeps that state, not a file, because this process exits
between questions and there is nothing to write down: the run lives in memory
that ends with the watcher. Stop it and the run is gone.

The same questions are served over stdio by `variance-authority-mcp --watch`,
from [`@variance-authority/mcp`](../packages/mcp/README.md), for a client that speaks it.
Same functions, same text.

### Push: put a build in front of a reviewer

A [`tribunal`](../packages/tribunal/README.md) deployment stores builds, a **docket** — one
entry per root cause, grouping every subject that cause reached — and recorded
decisions. `push` is what gets a run there — the report the run already
wrote, with the images beside it.

The `review` section sets where `push` sends it — an `endpoint` and
the token to present:

```jsonc
// variance.config.json
{
  "project": "snkr-shop",
  "profile": "chromium",
  "retention": "durable",
  "viewport": { "width": 1280, "height": 800 },
  "subjects": { "kind": "collector", "collector": "variance/collector.mjs" },
  "baselines": { "kind": "directory", "root": "baselines" },
  "report": "out/report.json",
  "review": {
    "endpoint": "https://variance.example.com/api",
    "token": { "env": "VARIANCE_INGEST_TOKEN" }
  }
}
```

```bash
variance run
variance push --branch "$GITHUB_REF_NAME"
```

The token is the deployment's **ingest** token, never its review one: review
promotes a baseline every later run is compared against, and a value that can do
that has no business in a config a run reads. A build is filed under three
things — its `build` id, the `commit` it was rendered from, and the `branch`
somebody is deciding about — and the first two come from `--run` and `--commit` or
from the CI environment, on exactly the terms `run` reads them. Neither is
invented: a build filed under an id nobody chose cannot be found again.

A push also sends where the build came from, so its page is named by the commit's
title and links the commit, the pull request and the CI run. The title comes from
git, and the addresses from the environment of the GitHub Actions job that
pushes. The pull request comes from the job's event, or from the title GitHub
gives a merge. A pull request's own run checks out a commit its author never
wrote, so no title is sent and the build keeps its id as its name, unless
`--commit` names another commit. What a push cannot read is left out.

It is separate from `run` on purpose. A sharded suite produces N reports and one build,
so `push` takes the same report arguments `report` and `comment` take and pushes
the merge, with each image read from beside the report that names it; a service
that was down does not turn a correct run red; and a build that failed to post
can be posted again from the artifact, on a machine that never opened a browser.

A candidate whose sidecar cannot be read is **withheld and named**, not sent.
Approval promotes an image keyed by its document digest, so bytes under an
invented key would be an approval that could never settle a later run. The
subject still goes up with its verdict, its regions and its `before`; what it
loses is the button.

Both ends report their version. `push` requests the deployment's API version
before it reads a byte off disk and prints the pair on the line it reports. When
the deployment is older, it names each thing the deployment lacks that the push
uses: before API 2, a push uploads every image it has rather than naming the
ones already there, and that looks like a slow network until the version check
shows otherwise. When the deployment is newer, it prints that this CLI is the
older half. When the project's `share` is an `http` share under the deployment's
endpoint, `push` also names a deployment older than API 3, because such a
deployment answers 404 under `/share/`. `variance --version` prints this tool
alone.

While it works, `push` writes its phase to stderr: one line rewritten in place
on a terminal, one line per phase in a log, and a clock on both, so the wait
between the last file read and the first byte acknowledged is legible rather
than silent. Calling `push` from your own code, the same events arrive through
`onProgress`, and `formatPush` renders the result the command prints.

### Changelog: explain a baseline update

A baseline update's report records what the new baseline is, not what the change
was. `accept` can write that explanation into the thing that survives — a
commit:

```bash
npx --no-install variance report --config variance.config.json --format html --embed-images > variance-report.html
```

Review `variance-report.html`, then name only the subject ids you approved:

```bash
npx --no-install variance accept story:checkout--empty --message-file .variance/commit-message.txt
git add -- .variance/baselines
git commit -F .variance/commit-message.txt
```

`--message-file` writes a commit message: prose a reviewer reads in `git log`,
and opaque versioned trailers a parser reads back. `--message` sets the subject
line and defaults to `chore(variance): regenerate baselines`. Nothing is
committed here — committing, to which branch and as whom, is left to the
calling workflow; `accept` only ever promotes images the run itself produced.

Reading it back:

```bash
variance changelog --component Card --limit 50
```

```
a1b2c3d4e5f6  2026-08-21T10:14:02+10:00  run 4242 @ 9f8e7d6c5b4a --shape
  tighten the card
  v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card src/Card.tsx 11/14
```

A change line leads with the fingerprint because that string is what
`accept --shape` takes; `11/14` is promoted-of-reached, and a bare number means
the shape reached exactly those. `Card src/Card.tsx` is where the shape was
attributed, and reads `unattributed` when the run could not name a component —
the promotion is no less real; it just cannot be pinned to one source. The line
under the commit is that run's `--intent`, which is why a run started without
one prints no such line.

`--subject` narrows to one subject id, `--since <rev>` reads forward from a tag
or a SHA, `--limit` caps how many commits are read.

A `remote` store's baselines are not commits, so its history is the record the
deployment made when a reviewer approved them. `variance changelog` reads it
from the deployment with your share token, which reads what review settled and
never decides; declare the share as
`{ "kind": "http", "endpoint": "<deployment>/share", "token": { "env": "VARIANCE_SHARE_TOKEN" } }`.
The same filters narrow it, `--since` takes an instant there rather than a
revision, and `--limit` caps how many approvals are read. Each change reads in
the columns above, with the builds that carried it and who approved it.

Three failure modes are handled explicitly:

- **git missing, no repository, or an unresolvable revision** each exit `2`
  with a message, instead of printing an empty history that looks the same as
  "nothing has changed since the last baseline."
- **A shallow clone bounds what can be read.** CI checkouts at depth 1 see one
  commit; the output prints a `note:` saying what it could not see.
- **A project that keeps no baselines is refused by name.** Under `ephemeral`
  retention there is no baseline to explain, and an empty history would read
  as a broken writer.

### Journeys: which part of a module two subjects took differently

Every other reading here answers *which subject*. A recurrence count names a
subject that keeps changing, a second reading names a subject that disagrees
with itself, and none of them can show **where in the source** the two readings
parted, because none of them was inside the module while it ran.

A build instrumented with `testSelectionProbes()` from
`@variance-authority/sense/journal` was. It records which regions of which
modules each subject crossed while it was painted, and two subjects that render
one module and cover different regions of it have parted:

```bash
variance journeys --file app/src/components/CartCard.tsx
```

```
app/src/components/CartCard.tsx  3 observers
  parted     function CartCard/onClick  51-58
    entered  story:cart-card--removing
    missed   story:cart-card--item, story:cart-card--verbose
  unentered  branch CartCard/empty  62-64

pool: 3 observations the journal recorded whole, out of 3 subjects the report names

note: recorded at 4f2a1c9d0b73
```

`parted` is the finding; `unentered` is its weaker sibling — a region with source
of its own that nobody in the pool covered at all. `--file` narrows to the one
module at that path in the checkout, `--limit` caps how many modules are named, and
what a cap left out is counted, not dropped.

It exits `0` whatever it finds. Every suite with two stories per component has
partings, so gating on one would fail every suite; this is where to look once
something else has reported a change.

**The pool is printed whether or not anything was found**, for `changelog`'s
reason: an empty answer from a pool of one and an empty answer from a pool of
forty are opposite facts. The journal accumulates across runs, so the default
pool is the subjects the configured report names — this run's question, about
this run's subjects. `--all` reads the accumulated record on purpose, and a
checkout with no report to read gets that record *with a sentence saying so*,
because a pool nobody chose must not print as one somebody did.

Three more ways the pool is not what it looks like. Each is named rather than
left to be inferred:

- An observation recorded incomplete is dropped from the pool and noted, rather
  than counted as a subject that agreed.
- A named subject the journal never recorded is listed by name, because this
  run observed nothing that would settle it either way.
- A pool of fewer than two observations is printed as such. A parting is a
  disagreement between two observers, and a single observer has not found
  nothing — it has not been able to look.

With no journal at all the answer is *nothing*, not *nothing found*: the command
names the file it looked for and what writes one.

### HTML report

```bash
variance report --format html > out/report.html
```

Write the HTML beside `report.json` and include both files and the accompanying
image directory in the CI artifact. This portable report directory needs no
report server or account.

It renders the same docket the pull-request body does: one entry per root
cause, grouping every subject that cause reached, instead of one entry per
subject. A subject that several causes reached is in the entry of each. Causes
come first, with `file:line`. Each card shows the subject id in its heading, the changed
region with its component and `file:line`, and the commands for that id. It also
lists each component that changed, marked `cause` or `collateral`, with the
elements added to it or removed from it, and the style properties that changed in
it with their values before and after. The commands are already filled in, to copy
out:

```
variance accept checkout/empty
variance report --subject checkout/empty
```

A pixel-diff **region** — a bounding box of changed pixels — that the semantic
tier could not attribute to a component is marked *largest region, not a named
cause*, so it is never read as an explanation. Coverage failures, meaning
subjects the run could not observe at all, sit above the **findings**, so the
page cannot look complete when it is not. An **Errors** section above the changes
lists each logged error that fails the check, with the subjects that logged it.

**Image paths are relative to the JSON report.** Keep the HTML beside it and
preserve the image directory layout when copying or uploading the artifact.
Scripts and styles are inline, fonts use local system fallbacks, and images
remain separate files.
`--subject` is refused for HTML so the page retains the whole run's coverage
accounting.

When the page will be opened somewhere its images are not, add
`--embed-images` and it carries the pictures its cards show:

```bash
variance report --format html --embed-images > variance-report.html
```

One file then opens anywhere. On GitHub Actions, upload it
with `actions/upload-artifact@v7` and `archive: false`, and the artifact link
opens the page in the browser instead of downloading a zip.

The file grows with the subjects that changed. An unchanged subject carries no
picture, because the page shows no card for it. A full page is carried whole, so every card keeps its wipe, blend, blink and
trio, unless it is longer than 16,384 pixels, the largest image Chromium draws
in one piece, and its run cut a change picture. Such a page is carried as that
crop, and its card names each full page it leaves out, with its size. Those
pages stay beside `report.json`, so the run's artifact still holds them.

Every subject's card comes first in the file, then the picture each card opens
on, then the pictures behind its other views. You can filter, read regions and
copy commands while the pictures are still arriving, and every card's change is
on screen before any card's other views have loaded. Each picture keeps its
place at its own size before it arrives, and stays text until a view near the
screen shows it, so opening the page decodes only what you are looking at. The
page's script turns each carried picture into an image, so a viewer that runs
no script shows the cards without their pictures. The command writes the page
as it goes, one picture at a time, so its memory does not grow with the run.

### Detect instability with `run --flakes`

Every run reads a *changed* subject a second time before believing its verdict.
`--flakes` reads **every** subject twice, whatever the verdict, which is a
different question: not *is this change real* but *which of these subjects would
flake tomorrow*.

```bash
variance run --flakes
```

A subject that agrees with its baseline and disagrees with itself is a flake one
run before anybody has to look at a red build, and no verdict shows it — a green
suite settles on its digests and never builds a comparison at all. The answer
names the component, the file and the **band** — one of five categories (`a11y`,
`geometry`, `token`, `content`, `texture`) a change is classified into by what
kind of thing changed:

```
[unstable] story:case-surface--ticking: … Clock cases/storybook-case/src/ds.jsx:118 read differently
  (geometry, token, content)
```

It costs one collection per subject and never a render, so a sweep of 300
subjects is 300 cheap collections — the shape that pays for itself nightly.
A positive `alone.limit` caps ordinary investigations. A sweep re-collects
every subject in its scope. With `alone.limit: 0`, `run --flakes` reports a
configuration error (exit `2`) before collection. Set a positive limit to
enable sweeps.

Unstable subjects exit **1** even when every verdict is green — a sweep that
found six and exited 0 would have given CI nothing it could act on.

Stability is demanded only inside the boundary a subject declares. A
**sensitivity level** names the set of bands a subject is actually asserted on —
`strict` (every band, the default), `layout` (`a11y` and `geometry` only), or
`content` (`a11y` and `content` only). A route with `sensitivity.level: layout`
declares that it does not assert on what the page is painted with, so a clock
ticking inside it is listed under *not asserted on*, does not gate, and is not
refused by `accept`. `strict` absorbs nothing.

### Reporting without gating

`--exit-zero-on-changes` turns a change's exit 1 into exit 0 on `run` and
`report`, for a job that reports instead of blocking the merge — which is how
most of this category is actually run. A subject that could not be observed
still exits 1, and so do an `error` diagnostic and a report that does not say
what it skipped: each is a hole in what the run says, not a change for a
reviewer, and a job that reports rather than blocks still has to see it. On
GitHub Actions the line saying a change was suppressed is a `::warning::`
annotation, since a passing step no longer carries it to the check.

The reason it is a flag and not a line of shell: `|| true` swallows exit **2** as
well. A job whose browser never launched observed nothing and therefore found
nothing, and `|| true` posts a green tick over it. This suppresses exit 1 only,
leaves operator errors at 2, and writes one line to stderr saying the code was
suppressed — a run whose exit was quietly rewritten is otherwise indistinguishable
in a log from a run that found nothing.

### Exit 2 from your own collector

Exit `2` means the run did not happen as configured; anything else that escapes
is reported as a defect in this tool, with a stack trace, because telling
somebody to go and edit a config that was never wrong costs them an afternoon.

A collector is loaded from your `node_modules`, not the CLI's, so it cannot
be recognised by its error's class — two installed copies of the same class are
not the same class. It is recognised by a property instead:

```js
throw Object.assign(new Error('this collector needs `subjects.kind: "list"`'), {
  varianceOperatorError: true,
});
```

That is the entire integration, and it is worth doing: without it the adopter
sees a mistyped path in your own collector as a stack trace claiming this tool
is broken. Leave the marker off anything they cannot act on — a bug in the
collector should still read as a bug.

### Finalize and stitch journey coverage

A Jest run configured with `withJourneyCoverage` leaves its journals beside the
artifact path. Finalize them after Jest exits, so Jest reports the test result
before the native fold uses CPU and memory:

```bash
variance journeys finalize .variance-authority/journeys.bin
```

The command needs no `variance.config.json`. It removes the `.pending`
directory only after the artifact has been written, so a failed finalization can
be retried.

Give each CI shard a different output path and upload each finalized file. After
downloading them, stitch the shard artifacts without expanding their crossing
relations in JavaScript:

```bash
variance journeys stitch \
  shard-0.bin shard-1.bin shard-2.bin \
  --into journeys.bin
```

### Sharding: `journeys` takes more than one file too

The execution journal shards the same way the report does. A suite split
across CI jobs records one snapshot per job — each runner's seam takes a
`coverageFile`, and the job uploads it as an artifact with the runs record the
seam writes beside it, `coverage.runs.json` beside `coverage.bin`, which names
the install the shard ran on — and every question anybody asks is about the
suite. Name them all and `journeys` folds them into
one snapshot, lands it, and reads it:

```bash
variance journeys shard-1/coverage.bin shard-2/coverage.bin shard-3/coverage.bin
```

```
folded 3 snapshots into <cache>/test-selection/1f3a…/coverage.bin
  342 observations over 1204 modules, recorded at 4f2a1c9d0b73
  cases of 3 snapshots laid over <cache>/test-selection/1f3a…/coverage.bin

app/src/components/CartCard.tsx  3 observers
  …
```

For a CI job that only combines records, `journeys combine` writes the one
record an unsharded run would have written, and nothing else:

```bash
variance journeys combine shard-1/coverage.bin shard-2/coverage.bin \
  --into artifacts/coverage.bin
```

```
journeys: combined 2 records into artifacts/coverage.bin (342 tests, 1204 modules, 51873 crossings, 2210 cases, recorded at 4f2a1c9d0b73)
```

It reads the shards and nothing else: no configuration, no checkout, no
source index. The output is the same bytes whatever order the shards are named
in. `--into` names a new file: a path that is already there, a shard among
them, is refused, because combining over a record would discard it. To lay the
shards over a record that is already there, name it to `journeys` instead:
`variance journeys <shard.bin>... --into <record>`. Paths resolve from the
working directory. Landing the combined record, in this checkout or another,
is `journeys`'s; the rules below apply to both commands, because `journeys`
combines its shards the same way and lands the result as one.

Each test file keeps the duration its shard measured: a test file runs in one
shard, and a file two shards recorded is refused below. A shard that recorded no
test files changes nothing, whatever commit or recipe it names.

The fold refuses shards that were not one run, naming both files: recorded under
different probe recipes, or at different commits — and a shard recorded outside
a checkout names no commit, which is a disagreement rather than a blank. A test
file two shards both recorded means the split overlapped, which only the
operator can resolve. A module one shard could not instrument is answered by the
shards that did: that row records that one build could not read the module, and
is no evidence about the tests another build watched run it.
Shards whose selection read two records fail the build, naming both. A shard
whose record names that read `unknown`, as a JVM shard's does, is combined
without that check, and the output names it.

The cases are refused by the shard that holds them, with what to do. A test
file whose cases two shards both ran names both shards: two runs of one file's
cases cannot both be the suite's, so you combine only one of them. A case index
this build cannot read, the row spelling of older versions among them, is
recorded again with this version. A case whose lines stand on a file two
shards cut into different regions is refused, because its lines name regions
by their order; record every shard with one build. Two shards that hold
different Eyes journals for one attempt of one case, or a journal of a case
the combined index does not record, are refused by name. Shards that started
from different records fail the build: each record names the record its run
was laid over, or none, and shards that name two, that stand on before layers
at different commits, or that stand on one file at different text, each split
the suite against another plan, so a test may have run in no shard. The
message names the shards and their records, says nothing of the build is
combined and the record before it stands, and names what starts shards alike:
every one restoring the same cached record. A shard that names no record at
all, as one an earlier version wrote, is not combined either: nothing in it
says where it started.

Where it lands is this checkout's own cache, the file every run on this
machine layers over — the record of the suite `--suite` names, when the root
config declares suites — unless `--into <path>` names somewhere else — a job that
folds and uploads names the artifact it uploads. Landing is a layer, not a
replacement: what was already there is merged under the fold, so the result
stands at the fold's commit, retires every observation the fold re-recorded
whole, and keeps the ones it did not. The exception is a cached record under
other probes than the shards': it can take no layer, so `journeys` replaces it
and prints one line naming the file and both sets of probes. One `--into` names
is refused and left as it is.

The case index lands with the snapshot, because it is part of it: a seam that
records cases writes them into the record, so each shard's one file carries
them. `journeys` lays each shard's cases over the landed record's, replacing the
cases of every test file that shard ran to the end, in the same write as the
coverage, and `covering`, `coverage` and `review` answer from the result. If you
land a shard that ran a test file to the end and kept no cases, the landing
drops the index, because no index can hold which of that file's cases run a
line, and a run of your own that does the same drops it too. Those commands then
print that nothing is recorded until a run writes one. A run that keeps cases
writes an index into a record that holds none only once it has run to the end
every test file the record holds that your checkout still has, since an index
of some of them would say no case of the rest runs a line; until then the record
keeps none, and `journeys` names a test file the shards did not run to the end.
A shard keeps no cases when its seam recorded none, and one that kept cases
beside one that kept none is refused, because their combined record could
answer for the cases of only some of its files. A Vitest, Jest or Rstest shard whose
every test was skipped before it started is not such a shard: its record says
the run had no case there, and it combines with the others. If another run is writing
the record when you land, nothing is written and `journeys` exits non-zero; land
again once that run ends.

That is the whole of the recipe for a laptop:

```bash
base=$(git merge-base origin/main HEAD)
# fetch the snapshot your CI folded and uploaded for $base, however it stores artifacts
variance journeys ./coverage-$base.bin
```

The full suite on the default branch records the floor; each local run layers
its own evidence on top; and a selection made against the result is measured
from the commit the fold named, which is what `variance run --since` and the
journal both read.

### `index`: publish the file graph once

`select`, `reach`, `covering --since` and `run --since` all answer from the
import graph of your checkout. They read it from the
[source index](source-index.md), which `variance index` publishes:

```bash
variance index
variance select
```

```
source index updated: 2215 files, 0 read again, at <cache>/test-selection/<digest>/source-index.bin
code map: 71 packages in 16 areas, 2 deep, over 8 dependency layers
journeys, suite unit: 5718 cases walked; a caller is placed for 216327 of the 253543 functions the cases entered, counted once per case that entered each (85%); 8895 distinct calls, 204 distinct package flows; 2 import specifiers the index did not resolve were resolved by the walk
dependency lexicon: 213 workspace-dependency pairs, 309 public entrypoints, 213 reused, 167 unavailable, at <cache>/test-selection/<digest>/dependency-lexicon.bin
questions: published at <cache>/test-selection/<digest>/source-index.bin.help.bin
```

It scans the whole checkout, rebuilds only the records of files whose bytes
changed, and appends them as a new layer, so one run costs the size of your diff
and not the size of your repository. `select` and `reach` bring a published
index up to the checkout themselves before they read it, so on your machine
neither needs this command after each edit. The second
line describes the code map it writes beside the index, which
`variance ask orient` prints a page at a time. An unchanged index and unchanged
manifests keep the map that is there. A checkout with no packages to put on it
prints `code map: none, because …` with the reason, and a map that could not be
written prints `code map: not prepared: …`; in both cases the index is
published. Each line after those two describes one suite's journeys, which it walks from that suite's latest
recording and writes beside the index, and which `variance ask orient --files`
reads for the calls into and out of a file and the
[package flows](orientation.md#choose-the-entrance-from-what-you-have)
its tests take. A checkout with no declared suites prints one `journeys:` line.
A suite with no recording prints `not prepared: nothing is recorded at …`. A
recording made at a commit git cannot read here prints `not prepared:` with
git's reason, and the step that makes the journeys exits `2` once every line is
printed. The
dependency [lexicon](lexicon.md) and questions lines are what `variance ask` answers from, and each prints why when it
could not be written, and the step that writes them then exits `2`. The code map, the dependencies and the questions are each
kept while the index's content and every file they were read
from outside it stand, after a compaction or a file touched without a change
too, and the questions line then prints `questions: kept at <time>` with the
reason. On Unix, under a Watchman watch that has caught up, a
`grep index:` line follows a published or kept questions line and says how many
files the [grep index](source-index.md#publishing-it)
has signed. An index the file system refuses
to write prints `source index not written: <reason>, at <path>` and exits `2`.

On your machine the command returns once the index is written. The code map,
the journeys and the lines after them are made by a process it starts for them,
and a `follow-ups:` line names that process and the file its lines go to. The
next `variance` command that reads any of them waits for it, and prints that on
stderr, so no answer comes from a map older than the index. `variance select`
reads none of them, and waits only while the process brings the index up to
date and folds its working layer into its base, which it does before the follow-ups. A process that ended before it
finished is not waited on: the next command that reads them makes them itself
and prints their lines. `--wait` waits for that process before `index` returns, and
prints its lines and exits as it did, which is what it always does in CI.
`--follow-ups` is what the started process runs.

`--fast-index` writes the index and stops. Use it in a job that only selects
or orders tests, such as a test shard: the code map, the journeys, the
dependency lexicon and the questions are for other commands, such as
`variance ask`, `layers`, `restrictions`, `view` and the MCP server, so that job
would wait for them and read none. A later
`variance index` without the flag makes them from the index already there.

In CI, run it as its own step after you restore the cache. A reader that finds
nothing published there exits `2` and names the missing step, because an index
built quietly by the reader would hide a cache that never arrived. On your own
machine a reader that finds nothing builds the index once and prints that on
stderr.

`--no-git` reads every file's contents from the working tree rather than from
Git's object store. Git still lists the files and names each blob, so the index
is the same one either way. Use it for a partial clone or an object store on a
network filesystem. `select` and `reach` take the flag for the build or the
update they make before they read the index.

Set `VARIANCE_AUTHORITY_INDEX_STAGES=1` to see where an update's time and memory
go. Each stage of the update writes one line to stderr — listing, open, walk,
records, encode and write — with its wall time and the process's peak resident
memory at its end. Reading, parsing and resolving overlap inside the walk, so
its line adds the time each took summed over every core. After them, `index`
is the wall time the walk spent building the indexes Rust, Python, Swift, Java
and Kotlin resolve through, before it resolved anything:

```
variance stage walk: 1.644 s, peak 2.13 GB (thread time: read 2.310 s, parse 15.255 s, resolve 12.482 s; wall: index 0.083 s)
```

The index and the parse stores start opening as git starts listing, and the
update takes them opened. That open writes its own line, `open beside listing`,
which overlaps the listing's, so it is not added to the others. The update's
`open` still holds what it does before the walk.

The listing's line names its parts, each with its wall time, always in the
order below, and leaves out a part that did not run:

- `locate` finds the checkout, its root and its index.
- `held` reads the listing kept from the last update, asks Watchman whether it
  still stands, and takes Watchman's clock and the stamps of git's inputs for
  the next one. Each question it asks Watchman waits about a second at most. A
  watch that has not answered by then is no answer, and git lists.
- `inventory` reads tracked paths and blob ids from Git's index through
  git-oxide. `git ls-files`, part of it, asks Git to expand a sparse index or
  read an index the native reader cannot decode.
- `worktree` compares local changes against the same loaded index. `git status`
  asks Git for its changes when a monitor, untracked cache, sparse checkout,
  submodule or `assume-unchanged` index entry requires Git's comparison. Under a
  watch, it compares only the files Watchman reports moved since the kept
  listing, which answers for the rest.
- `overlay` reads the changes and checks which are files, and `hash-object`,
  part of it, hashes the files that changed.
- `merge` puts the changes into the indexed file list and sorts it.
- `seeds` and `assemble` build the list the update reads.

`inventory` includes `git ls-files`, and `overlay` includes `hash-object`, so
nested times can add up to more than the line. Work no part names is counted
only in the line's wall time.

A directory git does not list prints a listing line with no parts. Each stage
starts its sums from zero, so time spent before it is not counted, but the sums
belong to the process: a second update running in the same process at the same
time adds to them.

A stage can print more than once: a directory git does not list prints git's
listing and then the disk's, and a writer that lost a race opens and walks
again.

No visual run configuration is required. The root config's cache and suite
settings are read when present.

### `select`: what your own runner may skip

`variance run --since` narrows the subjects this tool renders. `variance select`
answers the same journal for a suite this tool does not run, under any runner
that recorded it or that a shell script hands paths to, by naming the test files
that diff cannot reach. A runner config wrapped by `withTestSelection`, where [the runner
reads it](supported-frameworks.md#leave-out-the-tests-a-change-did-not-reach), reads the same answer when you set
`VARIANCE_AUTHORITY_SINCE`, and the runner drops those files itself, with no
path on its command line:

```bash
VARIANCE_AUTHORITY_SINCE= vitest run
VARIANCE_AUTHORITY_SINCE= jest
VARIANCE_AUTHORITY_SINCE= playwright test
variance select              # the same reading, printed
```

[Sense](../packages/sense/README.md#let-the-runner-skip-them)
says what a wrapped run prints and when it does not select, and
[playwright-test](../packages/playwright-test/README.md#leave-out-the-specs-a-change-did-not-reach)
says the same for Playwright.

The journal is what the suite's recorder wrote the last time it ran:
[`@variance-authority/sense`](../packages/sense/README.md)'s
seams record Vitest, Jest and Rstest,
[`@variance-authority/playwright-test`](../packages/playwright-test/README.md#record-what-each-spec-executed)
records Playwright, and
[`@variance-authority/sense/runner`](../packages/sense/README.md#record-a-runner-this-package-has-no-seam-for)
records any other runner.

When the root `variance.config.json` declares
[suites](execution-record.md#one-record-for-each-suite),
each suite records on its own, and `select` reads one of them: the one
`--suite <name>` names, or the only one declared. With more than one declared
and no `--suite`, it stops and lists them. `variance run --since` and
`variance journeys` read the same way.

When your checkout has not recorded the suite, as in a fresh clone, `select`
reads the record your mainline published, if the root config gives that suite
to the [share](sharing.md) with `"carry": "share"`. The record is
kept in [the cache](cache.md), never where the suite records, and
stderr names which of the two `select` read:

```text
record of "unit": read from mainline main, published at 51ab09e…, 3 commit(s) behind the merge base with this checkout.
```

Once the suite runs in your checkout, its own recording is read instead. The
record a branch published to the share, on its `branch/<name>` line, is never
read: only a mainline's is. When the mainline's record cannot be read either,
stderr names what the share answered, and imports select, as below.

It prints a **skip** list, never a run list, and that is the whole of its safety.
A run list has to be complete to be correct, and this journal is never
complete: it records the tests that finished whole, at one commit, in one
recipe. A skip list that comes back empty runs your suite. A run list that came
back empty would run nothing, and the suite would go green in seconds.

So stdout gets paths and nothing else, and every sentence about the reading
goes to stderr, where a `$(...)` cannot pick it up and hand it to a runner as a
path. `--format plain` writes one path per line, relative to the repository,
for a runner with no seam. `vitest` and `jest` are deprecated, and say so on
stderr: a large selection outgrows a command line, which the variable never
touches. `vitest` writes `--exclude=` arguments naming each file's absolute path, because
a workspace is many projects and a project matches an exclude pattern against
its own directory rather than the root the journal counts from; `jest` writes
`--testPathIgnorePatterns=` arguments and re-states jest's `/node_modules/`
default, which that flag would otherwise replace.

`--format json` is for a program that decides for itself, such as a CI step or
an agent, and it says why each test file runs. `ground` names the reading:
`read` when the record answered, or the reason it could not: `no-journal`,
`no-coverage`, `no-diff`, `no-install`, or `before` when the diff moved what
the suite rests on, with the changed files under `rests`. `widened` is present
when every test file runs, which is what `before` asks for. `fell` is present
when imports selected. When the record narrowed, `selected` lists each test file the
change reached with the positions of its reasons in `reasons`, which names each
reason once however many test files it selected. A reason is a changed
`region` the test file entered, a changed `precondition` it declared, a
`reader` of a value the change moved, or an `importer` trail from a changed
file the record did not measure to the file whose tests answered for it. A
region of a file under `install.files` is one a bump or a moved manifest made
the reading treat as changed whole, which the diff never touched; `through` is
the chain from the bumped package. A journey file names the tests it reached
and not why, so a reading of one carries neither list. `incomplete`, when the
record keeps one, lists the recorded test files whose observation was not
whole, which run whatever changed, and the test files the record does not hold
that are changed or import a changed file. Any other test file the record does
not hold is under `skip`. A test file in no list runs. An excerpt:

```json
{
  "ground": "read",
  "skip": ["test/alpha.test.ts"],
  "reasons": [{ "kind": "region", "file": "src/pad.ts", "name": "pad", "path": "pad", "startLine": 1, "endLine": 3 }],
  "selected": [{ "test": "test/beta.test.ts", "reasons": [0] }],
  "incomplete": []
}
```

A failure near the change comes back sooner when the nearest tests run first.
`--at-distance <hops>` cuts the selection to one leg, the selected test files
that many imports from the change, and adds the rest to the skip list. Run
`0-2`, then `3-`, and every selected file runs in one of the two:

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0-2 vitest run   # or jest, playwright test
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=3- vitest run
```

A leg is still a skip list. A selection with no hop counts, because imports made
it or a `before` file changed, is the same in every leg. The passes of one `--shard` run are the exception: a later pass runs only
what the record placed in its range, so a new file, and every file of a
selection that declined, runs in the pass that starts at 0 hops alone. A test the change entered by no import it executed has no hop count, and
runs in the *end leg*: the one leg that holds the furthest hop measured, so
`0-2` is the end leg when something is placed and nothing past two hops, and
`3-` then is not. With nothing placed, the end leg is the *open leg*, the one
with no upper bound, such as `3-`. A test recorded incomplete, such as one a
partial run over an edit left, that the change did not enter, is placed by the
shortest import path it ran to a changed file it loaded, and runs in the leg
its hops fall in. With no such path it runs in the open leg only. stderr counts
the entered tests at each hop count and names the leg that runs those with
none, counts the incomplete tests this leg runs because of their path to the
change, and names how many selected files the leg left and the command that
runs them. `--format json` gives the leg as `leg`, those files as `left`, and
each entered or placed test's `hops`, `bearing` and, where no distance was
measured, `because`, as `distances`.

Each part of a change is answered by itself, and a test file runs when any part
selects it. The journal answers for the test files it holds. For the others, the
ones that import a changed file or a moved package run, by the
[source index](#index-publish-the-file-graph-once), which is built if it is
missing. Imports answer for every test file with no record of the suite, neither
this checkout's nor the mainline's, a record with no coverage in it, or a diff
git would not produce from its commit. A changed file the index does not hold and
a lockfile that cannot be compared select none, and stderr names them; the rest
of the change selects as it would without them. When imports answer for every
test file, the
first line names the doubt; stderr names the test files the importers left,
which stay on the skip list, and `--format json` gives them under `fell`, with
its `rung`, `importers`, `left`, and `only`, the files that may run: a runner's
seam runs none outside it. With nothing changed, nothing is selected.

A diff that moves what the suite rests on runs every test file, out loud on
stderr and with an empty stdout, unless `VARIANCE_AUTHORITY_BUDGET` sets a
ceiling on the seam: then only the test files the diff edited run, the timed ones
as many as fit and a new one besides, and the rest is left for CI. With a
`--since` git cannot read, or no diff from any base, the command exits non-zero
and says how to fix it.

A changed file the journal records nothing about does not change that. Prose, a
workflow, or a fixture your tests read with `fs` keeps no test in the run, and
stderr names it beside the answer, as `json` does under `unread`:

```
$ variance select
skipping 212 of 240 test files recorded whole: none covered a changed line;
a test file this record does not hold runs when it imports a changed file.
the journal records nothing about 1 changed file (fixtures/cart.json), so it
keeps no test in the run; a file read without importing it is named by a
`/// <depends>` in the module that reads it.
```

When a test does read that fixture, name it in the module that reads it, as
`/// <depends path="…" />`: a change to it selects the tests that load that
module. A `preconditions` entry would select every test of the run.

A changed lockfile is compared as an install, from the install the suite ran on
to the one in your tree. A recording keeps the lockfiles and manifests that
differed from its commit while it ran, so an install you had not committed yet
when you recorded is the one compared from, and selecting over it with nothing
else edited skips the whole recorded suite. A test keeps that install after you
commit and run only the selected tests: it is compared from what it last ran
on. Shards landed with `variance journeys <shard>...` ran on the install every
shard's runs record names. Where a shard came without its runs record, or the
shards ran on different installs, no install was kept. Where no install was
kept, tests are compared from the commit they last ran at. Where the kept texts
are not in this cache, they are compared from that commit too, and stderr names
each such commit: a shard keeps the texts of its install in the cache of the
machine it ran on, so shards that ran over an uncommitted install elsewhere are
compared from their commit. A suite that ran with its
lockfile deleted has no install to compare, and stderr says it ran without one.
Every package the lockfile resolves differently is walked back through the
packages that depend on it to the files that import them, and those files are
read as changed whole. stderr names the lockfile, the packages, the package
most of each one's files imported it through and the files, and `json` gives
the lockfile, the packages, the moved manifests and the count of files under
`install`:

```
$ variance select
skipping 13 of 198 test files recorded whole: none covered a changed line or
entered a file the install moved; a test file this record does not hold runs
when it imports a changed file.
pnpm-lock.yaml resolves 1 package differently than at c921284daa53 (tinyglobby
through vitest), so 185 files importing it (src/a.test.ts, src/b.test.ts,
src/c.test.ts and 182 more) were read as changed whole.
```

Each changed source file also gets a line on stderr saying how the parser read
it, or why it could not, and `json` lists the same readings under `readings`.
Over a journey file `json` also gives `byLines: true`: a `values` or a `load`
there charged the changed lines alone.
`variance run --since` adds the same lines to the run's warnings:

```
read src/limits.ts: values (LIMIT) — the readers of the changed values and the changed regions are charged
unseen test/fill.test.ts: loaded src/limits.ts by an import the file graph does not list; named, not selected
read src/cart.ts: unread (the diff does not apply to the recorded text) — its changed lines are charged
```

An `unseen` test loaded the file through an import the file graph is missing.
It is named rather than selected, because the missing edge is what you fix.

The journal's own commit is what the diff is measured from, because its line
numbers are coordinates in that commit's text. `--since <ref>` names a base only
for a journal recorded outside a checkout, which names no commit of its own.
No visual run configuration is required. When the root config declares suites,
`select` reads their settings and needs `--suite` if more than one is declared.

#### Selecting a merge queue's group of one

`--ran-at <commit>` names the commit whose run a pull request passed at, which
a merge queue merged onto `--since`, the mainline commit whose run passed too;
nothing checks either run, so name only commits that passed. A test file only one side's change reaches is
skipped, a file both reach runs, and a lockfile change on either side runs what
it reaches. Each skip is named with the side that ran it. A HEAD whose clean
tree is the tree `--ran-at` names skips every test file, since
that commit's run already ran them there. Otherwise, anything but a HEAD
whose tree is the clean merge of that one pull request, by a merge commit or a
squash, selects as without `--ran-at`, with a note saying why.
`variance shards --ran-at` counts shards from the same selection, and the
runner can read it from `VARIANCE_AUTHORITY_RAN_AT` beside
`VARIANCE_AUTHORITY_SINCE`. A sharded queue takes its selection from the
planner's `--hand` reading. See the
[merge queue setup](selecting.md#a-pull-request-in-the-merge-queue).

#### Selecting from a journey file

A journey file from [`journeys finalize` or `journeys stitch`](#finalize-and-stitch-journey-coverage)
records which cases entered which function, so it can skip a test that imports
a changed file but never ran the changed branch. It names no commit, so you
hand it the change:

```bash
git diff origin/main | variance select --execution journeys.bin --diff -
variance select --execution journeys.bin --diff change.patch
```

Without `--diff`, the change is `git diff` against `--since`, or `HEAD` when you
give no ref. The change does not have to come from git history: a replayed
commit, a synthetic patch and an edit nobody committed are read the same way.
Run it from the repository root, because the file names paths relative to it.

The change has to be a patch, because a journey file selects by changed lines.
A list of paths from `git diff --name-only` is refused: it can only be answered
by the import graph, and that is [`reach`](#reach-what-a-diff-reaches-for-a-pipe).

- **A changed line.** It goes to the innermost function or branch holding it,
  and only the test files whose cases entered it run. A line that opens one, such
  as `if (ready) {`, goes to the code around it as well, because every case that
  evaluated the condition ran that line. These are the tests `variance covering
  --line` names for it.
- **A file the patch names and shows none of**, such as a binary or a rename, or a
  file the journey has no row for. Every test file that imports it runs, read off
  the import graph, together with every case the journey saw enter it.
- **A line in code that runs while its module loads.** The journey saw every
  importer run it, so the import graph answers it as a whole file.
- **A changed lockfile.** It is compared as an install, not as text. The patch's
  `index` line names both versions of the file, git produces them, and every
  package that resolved differently is walked back through the packages that
  depend on it to the files that import them. Every test file those imports
  reach runs, and so does every case the journey saw enter one of those files.
  A lockfile the patch changes without naming its blobs keeps every test.

A changed test file runs itself. A mock is installed before the file's first
case, so what a case crossed ran for real and selects it even in a module its
file mocks; only what the module did while it was evaluated is cut by the mock.
A path neither the journey nor the import graph has keeps no
test in the run and is named on stderr. The whole reading happens in the native
addon, so a stitched file with hundreds of millions of crossings is answered in
milliseconds without expanding it in JavaScript.

### `hook`: a map before the text of a large file

An agent that reads a file of 1,500 lines to find one function carries all of
them for the rest of its session. `variance hook` runs after each tool call the
agent makes, and when the call read a whole JavaScript or TypeScript file of more
than 10,000 bytes, the agent receives a skeleton instead: each declaration with
its line range and signature, the functions and long blocks inside it, and what
it uses. The agent reads the range it needs, or repeats the call for the text.

It is off until you add it to your agent's settings, and no command adds it for
you. It writes one line per call it can read to a log on this machine, so you can
see whether the skeletons were enough. [The hook
reference](../packages/cli/skills/variance-authority/references/hook.md) holds the settings
and the log's fields.

### `job`: record what a build read

`variance job` runs a command and records the files it read and wrote, whatever
language the command and its children are written in. The suite it records is
one row, so `variance select --suite <name>` selects the whole job from that
record: a changed file the job read selects it, and a file it only wrote does not.
A job that read an installed package is also selected by a change to
[the lockfile that installed it](file-tracer.md#a-file-it-read-selects-the-job-a-file-it-wrote-does-not).

```json
{ "suites": { "site-job": { "kind": "job", "relations": false } } }
```

```bash
variance job --suite site-job -- yarn install --immutable
variance job --suite site-job -- yarn build
variance select --suite site-job
```

Every `variance job` at one commit adds to the same record, so a job of several
commands is recorded by wrapping each. Only a suite of kind `job` can be recorded:
anything else is refused before the command runs, because the row replaces the
suite's record.

[The file tracer](file-tracer.md) explains what
the record holds, why a job runs whole, and what it cannot see.

It needs `strace`, so it records on Linux. On a Mac, start from Docker rather than
waiting for CI: run the same commands in a Linux container with `strace`, in a
clean clone of the commit placed at the primary checkout's own path, with that
checkout's cache directory mounted at its own path and named by `VARIANCE_AUTHORITY_CACHE`. A
config that names `cacheRoot` wins over the variable, so there the mount goes
where that `cacheRoot` resolves inside the container. The cache is keyed by the
checkout's path as seen from the cache directory, so the record lands where the checkout and its worktrees read, and
`variance select` answers from it at once. The clone builds the commit, not your
edits, and the record holds what the Linux build read, as CI's does.

Where `strace` is not installed the command still runs and its exit is the job's: a record from another commit stands,
and one this job wrote at this commit is held incomplete. Where `strace` cannot
trace the command, or a file it read differs from the commit, the record is held
incomplete. A job with an
incomplete record, or none, is selected. So is one whose command failed. A command
that reports what it found by its exit names that exit with `--complete-on <exit>`:
the record stays whole, and the exit is still the job's.

### `cargo`: record a Cargo suite

`variance cargo` builds a crate's tests with rustc's coverage counters, runs each
test alone, and writes the suite's record: one row per file that declares tests,
one case per test, and the functions each one ran. `variance select` and
`variance covering` then answer a Rust change as they answer a Node one.

```bash
variance cargo --suite unit -- --workspace --lib --locked
variance covering --file src/lib.rs --function add
```

What follows `--` goes to `cargo test`. It exits `0` when every test passed and
`101` when a test or the build failed. [Rust tests](rust-reference.md) covers
the build directory, the regions and the cost.

### `python`: record a pytest suite

`variance python` runs pytest with a recorder that reads CPython's own line
events, and writes the suite's record: one row per file that declares tests, one
case per node id, and the functions each one ran. `variance select` and
`variance covering` then answer a Python change as they answer a Node one. It
needs CPython 3.12 or newer.

```bash
variance python --suite unit -- tests/ -q
variance covering --file pkg/calc.py --function add
```

What follows `--` goes to `pytest`. It exits `0` when every test passed and `1`
when one failed. [Python tests](python-reference.md) covers
what a function is and what is not recorded.

### `janus`: the old tests on the new code

`variance janus` runs the tests as they stood before a change on the code after
it. [Janus](janus.md) explains why, and why a
run of it can be trusted; this section is its reference:

```bash
variance janus --since origin/main --file src/value.test.js -- <test command>
```

Each `--file` is rolled back: the command reads its text at the merge base with
`<ref>`. Every other file is the checkout's. A file the change deleted is served
at its base text, so a base module that imports it loads; a file the change
added is hidden, so a lookup, a listing or an open of it finds nothing, as at
the base. A whole
commit rolls back this way, its added and deleted files with its edits. A file
neither side holds is refused, and so is a deleted file whose folder was
deleted with it.

Two preloads in `NODE_OPTIONS` serve the files through
`fs` and Node's module loader, in every Node process the command starts: their
text, their existence, their stats, their place in a folder's listing and how a
`require` or an `import` of a path resolves to them, past a hidden file to what
the base would have found. A served file opened for a descriptor read or a
stream opens at a copy of its base text in the run's temporary folder, removed
when the run ends. Every other file stays the disk's.

The exit is the command's. A run in which no process read a file it was served,
deleted or not, cannot have run that file's base, so it fails and names the
files: a runner reading them below `fs` and the module loader, or a command that
runs fewer tests than were named. A hidden file has no such proof: only a lookup
that found it absent shows the run missed it. The run names each file one side
lacks, and for a hidden one whether any process looked it up; one nobody looked
up fails nothing, since the base not looking for it is often the point. An open
is not a read here: Rstest opens a test file it then compiles from the disk.

Jest, Vitest, Playwright Test and `node:test` read test files through Node, and
run the rolled-back text. Rspack under Rstest, and Rolldown under `vite build`,
read source themselves, so the recording hands them the rolled-back text: the
`withTestSelection` loader under Rstest and the `testSelectionProbes` plugin
under `vite build`; without it every such run fails as unread. An app Rspack
builds through `testSelectionRule`, such as an Rsbuild app or a Storybook
preview, is not served, and its run fails as unread. Jest 30
and Vitest on Vite 8 resolve imports in Rust, below both preloads: under them a
deleted module is not found, so the run fails and names it unread, and an added
one is not hidden from their resolution. A deleted test file runs only under a runner that finds its test files through
`fs`: `node --test` looks up the files it is given below `fs`, so it does not
find one.

A runner that caches transformed files by path and modification time can answer
from the head's cache entry: run it with its cache off.

A failure is a test the change broke or a test the change was right to rewrite;
the run does not tell them apart.

### `trial`: what selection would have skipped

`variance trial` says what [test selection](selecting.md) would have done on pull
requests that ran every test, so you can judge it before you
[turn it on](selection-safety.md#try-it-before-it-skips-anything). `run` wraps
your test command in CI, and `report` reads what those runs kept:

```bash
variance trial run --suite unit -- npx jest
```

```bash
variance trial report --suite unit --since 4w
```

Where `VARIANCE_AUTHORITY_SINCE` asks for a selection, `run` computes it from
[the mainline's record](sharing.md#a-suite-your-checkout-has-not-recorded), then
runs the command without that variable, so every test runs. Afterwards it reads what
ran, how long it took and what failed, and prints one line on stderr. A run over
uncommitted edits is not counted, and the line says so. Where the
variable is not set, it runs the command, and the line says that selection is off.
It exits with the command's own code, and a trial that fails is reported in that
line and never stops the tests.

In a GitHub Actions step, `run` also keeps the run in a file and sets three
outputs: `trial` is the path of that file, `trial-artifact` the name to upload it
under, and `trial-line` the line it printed. The [review action](review-coverage.md#add-the-job) uploads
the file and adds the line to its review.

`report`'s `--since` takes days or weeks and is `14d` when left out. The command downloads
the artifacts named `variance-trial-<suite>` that the repository's runs uploaded
in that time, with the GitHub CLI signed in. A run that left no record is
counted apart, and the report gives the reason and the pull request. When you start a run again, only its first
attempt counts: a later one selects from a record that already holds the first
one's failures.

When no selection can be computed, the report counts the run as one of the whole
suite, with the reason. When the test command exits with an error and the record
names no test that failed, the run is not counted, because the runner may have
stopped before it reached every test. The report names its pull request, so you
can open the run and see what failed.

A test file that selection would have skipped and that a failed run did not
finish is listed as `Not known`, since the record cannot say whether it fails. A
file that throws in a hook or while it loads is one of these, so read its run: it
may be a missed failure. Its pull request is left out of the share of misses,
unless another file was missed.
Run the whole suite while you try selection, without a stop at the first failure
such as `--bail` and without a list of files: a skipped file the command never
started is `Not known` as well.

The share of misses is counted over pull requests, because the failures of one
pull request share one change. Only those that failed a test and had tests to
skip count. The bound printed with it is the exact one-sided 95% limit for a
share.

### `culprit`: why a run on a branch went red

`variance culprit` runs the tests a red GitHub Actions run failed again, until
it can say why they failed:

```bash
variance culprit --run 1234567890 --records 'variance-shard-unit-*' \
  --setup 'npm ci && npm run build' -- npx vitest run {files}
```

| Verdict | What was seen |
| --- | --- |
| `flake` | the file passed on the tree it failed on, or passed and failed on one tree |
| `order` | it passes alone, fails beside the files its run held, and they pass without it |
| `environment` | it also fails today on the last tree the same workflow passed on |
| `commit` | it fails with one commit of the branch and passes on the tree before it |

Each verdict comes with the failing cases and how many runs it stands on. Where
none can be given, the answer is `undecided` and says what is left: `--setup`
fails on the trees that would tell two commits apart, the file wavers on a tree
before the one it broke on, or the commit only renamed it. Files that failed for
different reasons get a verdict each, and the last line says how many files ran,
how many times, and on how many trees. `--format json` prints the same for a
program, as `verdicts` and `ran`: each verdict has its `kind`, its `text`, and for a
`commit` the whole commit id. Nothing is reverted and nothing is written
to GitHub. To have the revert opened as a pull request whenever your main branch
fails, [set up the action that calls it](https://github.com/Variance-Authority/action#reverting-a-break).

A tree that was not made ready fails every test, so before a failure there is
blamed on anything, one of up to three files that passed in the red run has to
pass on that tree. Where none does, or none is recorded, `environment` is never
the answer. A command run whole has no such file, so it is told a flake or a
commit and never the environment.

`--records` names the artifacts in which the run uploaded its records, as `gh run
download --pattern` reads them, and the failing files go where the command says
`{files}`: every file the run did not finish with all its cases passed. Name the
records of one suite, the one the command runs: a file of another suite cannot
run under it. A project that declares no suites has one record, and it is read
the same way. The root `variance.config.json` at the commit the run tested says
which records those are, and a record anywhere else in the artifact is not read,
such as one kept from before the project declared its suites. Neither is a record
made at another commit, which a restored cache can leave in the artifact, and
stderr says how many were passed over. A record that names no commit is read as
the run's. A record that cannot be read ends the command, which names it: it may
hold a failure. So does a root config that cannot be read at that commit.

A run with no record of its tests, such as a Rust one, takes the command whole,
with neither:

```bash
variance culprit --run 1234567890 -- cargo test --locked parser
```

The run may still be going, as it is when one of its jobs asks, once a job or a
step of it has failed. The answer then covers what has failed so far, and the last
line says that the run still goes.

The suspects are the commits that landed on the branch after the last green run
of the same workflow. The record puts the commits that changed a file the failed
files read first and removes none, so a commit it did not reach is still found;
that one is printed with an `escape:` line, which says that the commit changed no
file the record holds the test file as having read. A settled outcome is three
runs that agree; that the other files of an order failure pass without it is seen
once.

Run it on the platform the run failed on: a failure only Linux shows passes on a
Mac, and reads as a flake there.

A verdict is of a file, not of a case: where two commits broke two cases of one
file, the first is named. The cost is `--setup` once for each tree, a little over
the base-two logarithm of the number of suspects, and at least twelve runs of
each file a commit broke. A run that failed in many files is cheaper to explain
from a few of them, with the command given whole.

Each tree is checked out by itself in the temporary directory, made ready by
`--setup` in a shell, and removed after; the checkout you run it from is not
touched. The command runs from the tree's root, with every `VARIANCE_AUTHORITY_*`
setting removed, so it cannot select nothing and pass. What it prints goes to
stderr, and the verdict to stdout.

It needs the [GitHub CLI](https://cli.github.com), signed in or given a token in
`GH_TOKEN`, and a clone with history back to the last green run. It reads the
runs of a branch; a pull request's run tests a merge that no branch holds, and is
refused. The search takes the tests to have broken once: where they broke, were
fixed and broke again since the last green run, it names one of the breaks.

### `shards`: how many CI jobs a suite is worth

A runner config wrapped by `withTestSelection`, under [the runners that
shard](supported-frameworks.md#split-a-run-across-ci-jobs), places the files of `--shard k/n` by the time each took on the last recorded run, so the
shards finish close together; [sharding](sharding.md) shows a build that
does it. `variance shards` says what `n` to start, from the same record and
what one shard spends before its first test:

```bash
variance shards --suite unit --setup 90 --workers 8
```

```text
2 shards, the last done 335.2 s in: 90.0 s of setup and up to 1629.5 s of tests each, about 245.2 s on 8 workers.
From 782 test files, 3259.1 s in all, recorded at 789bdbddee97.
More shards finish no sooner: packages/sense/src/test-selection/journey-trace.integration.test.ts alone takes 245.2 s.
```

Every shard is charged its `--setup`, and the count is the one whose wait and
setups come to least, so a shard is added only when it shortens the wait by more
than it spends. Without `--setup` the count weighs no setup, and the answer says
so. `--budget <seconds>` asks instead for the fewest shards whose last
one finishes within it; a budget no longer than `--setup` is out of reach at any
count, and the answer is the count that finishes soonest, naming the setup as
the reason. Either way the count stops at the slowest test file,
which no shard can finish before; the answer names it, and its slowest case when
the run kept its cases. `--workers` is how many files one shard's runner runs at
once.

`--since <ref>` leaves out the files the change lets the run skip, as the seam
does under `VARIANCE_AUTHORITY_SINCE`, so a change that reaches no test answers
`0 shards`. The change is measured from the commit the record names. For an
ordinary selection, a ref turns it on. Pass `--collected <file>` with it, the runner's list of the suite's
test files, as `share --collected` reads it: the record holds only the files it
has seen, and a file on the list it has not is priced at the median of the timed
ones. Without the list, only recorded files are counted, the answer says so in
`notes`, and a change that skips every one of them answers `1 shard`, with `why`
set to `unlisted`, for whatever it adds. `--at-distance <hops>` counts one leg of that selection, as `select
--at-distance` cuts it: a near wave under `VARIANCE_AUTHORITY_AT_DISTANCE=0-2`
is counted with `--at-distance 0-2`; without `--since` it cuts nothing, and the
answer counts the whole suite and says so. `--hand <file>` writes the reading
`--since` made to that file; a runner's seam handed it in
`VARIANCE_AUTHORITY_READING` cuts every shard's selection and placement from it
instead of reading the change from git, so the shards of one run place one
selection, and a file it cannot read stops the shard. So does a record that is
not the one the reading names, no record where the reading names one, or a
record where the plan read none. When `--hand` is used with `--ran-at`, pass
full commit IDs to both `--since` and `--ran-at`.
Without `--since`, only the recorded files
are counted. With nothing recorded the answer is `1 shard` and says so, unless
`--unrecorded <n>` names the count to start until it is, and starts one when it names none. `--format json` prints the count, a `matrix` of
`k/n` strings, each shard's load, and why, with `notes` naming anything the
count could not weigh. A pull request's build can start its
matrix from it; the push to your mainline runs without `--since`, so its shards'
records fold into the one the next build is placed by, as
[sharding](sharding.md#start-only-what-the-change-needs) shows.
The plan reads the record once and hands it to the shards, so they place by one
record however far your mainline moves, and a shard re-run days later takes
the files it took. The example runs Vitest; under Jest the two runner lines are
`npx jest --listTests` and `npx jest --shard`:

```yaml
# a pull_request workflow
plan:
  outputs:
    shards: ${{ steps.count.outputs.shards }}
  steps:
    - id: count
      run: |
        set -o pipefail
        npx --no-install variance carry hand "$RUNNER_TEMP/base"
        npx --no-install variance index --fast-index
        npx vitest list --filesOnly > "$RUNNER_TEMP/collected.txt"
        mkdir -p "$RUNNER_TEMP/reading"
        shards=$(npx --no-install variance shards --suite unit --setup 90 --since origin/main --at-distance 0- --collected "$RUNNER_TEMP/collected.txt" --hand "$RUNNER_TEMP/reading/unit.json" --format json | jq -c .matrix)
        echo "shards=$shards" >> "$GITHUB_OUTPUT"
    - uses: actions/upload-artifact@v7
      with:
        name: variance-base
        path: ${{ runner.temp }}/base
        retention-days: 30
        if-no-files-found: error
    - uses: actions/upload-artifact@v7
      with:
        name: variance-reading
        path: ${{ runner.temp }}/reading
        retention-days: 30
        if-no-files-found: error
test:
  needs: plan
  if: needs.plan.outputs.shards != '[]'
  strategy:
    matrix:
      shard: ${{ fromJSON(needs.plan.outputs.shards) }}
  steps:
    - uses: actions/download-artifact@v8
      with:
        name: variance-base
        path: ${{ runner.temp }}/base
    - run: npx --no-install variance carry receive "$RUNNER_TEMP/base"
    - uses: actions/download-artifact@v8
      with:
        name: variance-reading
        path: ${{ runner.temp }}/reading
    - run: VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0- VARIANCE_AUTHORITY_READING="$RUNNER_TEMP/reading/unit.json" npx vitest run --shard ${{ matrix.shard }}
```

### `reach`: what a diff reaches, for a pipe

`select` answers a journal about a suite this tool recorded. `reach` answers the
import graph about a checkout it has never run anything in, and its languages
are JavaScript, TypeScript, Python, Rust, Java, Kotlin and Swift,
with the script and style blocks of Vue and Svelte single-file components. It
does not read a component's template, or an alias declared only in a bundler's
configuration.
[The source scan's
limits](source.md#limits) say what each leaves
out. Print the reached files before choosing a runner:

```bash
npm exec -- variance reach --since origin/main
```

For example, if the answer includes files in a crate at `crates/pricing`, check
that crate by its manifest, not by passing Rust source paths to Cargo:

```bash
cargo check --manifest-path crates/pricing/Cargo.toml
```

[Run a mixed-language change](polyglot.md#run-the-tests-a-mixed-language-change-reaches)
shows a script that checks `reach` succeeded before handing paths to runners.

An import over-approximates: `import x` means this file *may* depend on that one,
so the list is a superset of everything affected. That is what makes the graph
alone enough to answer from with nothing recorded, and it is the same direction
of error every narrowing in this tool is allowed.

This one prints a **run** list, which is the dangerous shape, so it has no short
answer at all. Either stdout lists every file the diff reaches — every changed
file that runs differently among them — or the command writes nothing to stdout
and exits `2`. It refuses when the diff is empty, when a changed file in a
language it reads is not in the graph, when no changed file is in a language it
reads or named by a file that is, and when every changed file runs what it ran
before:

```
$ variance reach --since origin/main
none of the 2 changed files is in a language this build reads (README.md and
yarn.lock), so this diff says nothing about what it reaches. Rather than print
a file list this cannot stand behind, `reach` stops here: a short list piped
into a runner is a green build over a change nobody read.
```

A changed path in no language it reads is walked from when a file it does read
names it: a `.json` that is imported, or the template an Angular component names
in `templateUrl`. Any other — a lockfile, a workflow, a Dockerfile — is left out
of the walk and named on stderr, so you can see the part of your diff the answer
is not about. So is a JavaScript or TypeScript file whose edit
was a comment, a type or formatting: it is read from both texts, runs what it
ran before, and reaches nothing. A JSX pragma and a type in a decorated class
are not that kind of edit, because the compiler writes both into what runs. A
file whose edit changed only some of its exports is walked from those exports:
a file that imports `label` from it is left out when only `total` changed, and
stderr names `total`.
[How different languages are handled](polyglot.md#walked-from-what-the-edit-changed)
says where the walk stays whole. Everything else a person needs goes there too,
including how many files were reached from how many. `--format json` gives
the same facts for a program that decides for itself.

`--whole-files` walks from every changed file whole without reading the edit,
which is the list a file-by-file import graph gives. It is never shorter than
the default list, so running both shows what the reading left out.

No visual run configuration is required; the root cache settings are read when
present. There is no default for `--since`: without a ref there is no diff, and
the honest answer would be every file in the checkout.

### `collect`: the suite index without a visual run

The suite index says which subject renders which component, at which landmark,
declared in which file. A `run` writes it as a side effect of comparing pixels;
`collect` writes it with no baseline, no comparison and no image, so a suite
that never takes screenshots still gets an index an agent can look subjects up
in.

Each CI job collects its shard into a part, and one more job merges the parts:

```bash
variance collect --shard 1/4 --workers 2 --out evidence-1.json   # and 2/4, 3/4, 4/4
variance collect merge evidence-*.json --out suite.index
```

`--workers` counts browsers per job, not per suite: four shards with two
workers each open eight browsers at once. A shard splits the plan the way
`run --shard` does, so a shard that owns no subjects still writes a part, and
the merge can tell it from a missing one.

Every part records the plan it split, the build it read (the Storybook build's
digest, the commit, and every source file under `source.dirs` as it is on
disk, uncommitted and git-ignored ones included), the config that shaped the reading, and an outcome for every subject it
owns. The merge refuses parts that disagree on the plan, the build or the
config, a missing or repeated shard, sharded and unsharded parts together, and
a subject no part accounts for, and says why: by the part or the shard when
one is to blame. The index it writes is the
same whatever the shard count or the order you name the parts in.

A subject that failed to render keeps the index at `--out` as it was: the merge
writes what the parts hold to `<out>.incomplete`, names each failed subject
with the command to collect it again, and exits `2`: `variance collect --shard
k/n` for the shard that owns it, or `variance collect` when the collection was
not sharded. The parts stay where they are, so you collect only that part again
and merge.

### Sharding: `report` takes more than one file

A suite big enough to split across CI jobs runs `variance run --shard k/n` once
per job:

```bash
variance run --shard 1/3    # and 2/3, 3/3 in the other two jobs
```

Every job computes the same split without talking to the others, and the split
follows three rules:

- **A file goes to one shard whole.** Every story one CSF file declares, and
  every width of one route, are observed by the same job. They import the same
  modules, so two jobs would each pay to load them.
- **Recorded cost decides first.** Each observation in a report records
  `costMs`, the time from its collection to its verdict, and `declaredIn`, the
  file that declares its subject. The run reads the costs
  your mainline's line holds, `subject-costs-v1`, and places
  the longest files first, each on the shard with the least work so far. A
  subject with no recorded cost is priced at the median of the ones that have
  one.
- **File count decides when nothing was recorded.** Every file weighs the same
  and is placed by the same rule, ties broken by path and then by the lowest
  shard, so the shards differ by at most one file. Adding a file can move
  others: the placement is a function of the whole plan.

The shard that finishes last is the file `variance ask costs` lists first: it
prints the slowest files with their summed time, then the slowest subjects, from
the same line the split reads.

A shard keeps neither the suite index nor the costs, since each counts part of
the suite. It writes its part of the index beside its report
(`report.suite-part.json` next to `report.json`). Name every shard's report to
`share --publish` in the job that merges them, and it composes the index one
run over the whole suite would have written and publishes it, with the costs,
under the commit the shards share:

```bash
variance share --publish shard-1/report.json shard-2/report.json shard-3/report.json
```

It publishes nothing, and says why, when a report has no part beside it, or an
unsharded run is named with shards or beside another unsharded run. It exits
`2` when a part cannot be read, or a shard is missing, given twice or cut two
ways, and one shard's report named alone is a build with the rest missing. An
unsharded run publishes its own index and needs no merge.

The lookup is the same one the [suite index](sharing.md#looking-up-mainlines-record)
uses, and every shard of one build reads the same line, so they place alike. A
checkout with no share, or a line that holds no costs, places by file count.

`--subjects <glob>` is the other way to split, when you want to choose the
slices yourself.

Either way each job ends with one report. Name them all and `report` answers
about the suite, not about a slice — one exit code, one body for `comment`:

```bash
variance report shard-1.json shard-2.json shard-3.json
```

`comment` takes them the same way, so the pull request gets one body rather than
one per job:

```bash
variance comment --body-file body.md shard-1.json shard-2.json shard-3.json
```

Naming report files replaces the configured one; it does not merge into it.

The merge refuses shards whose renderer identity, retention, or `--intent`
(the free-text label recorded for what a run was meant to do) differ, naming
both files — those were not one run. Two shards observing the same subject
means the slices overlapped, which only the operator can resolve.

`report` exits `2`, before it merges, when the shards named are not every shard
of one `--shard` count, and so does every command that reads shards' reports:
`comment`, `ask`, `adjudicate` and `share --publish`. `report` over one
shard's report alone exits `2` too, and so does a named report that is not
there. Each shard's part beside its report names its `k/n`, so
the count is never typed again: a shard that never uploaded, a shard given
twice, or shards cut two ways are named in the refusal:

```text
these reports are not one build: shard 3/3 is missing.
```

In CI, [`Variance-Authority/action`](https://github.com/Variance-Authority/action)
does the merge in one step: given the shards' reports as `reports`, it runs
`report`, posts the `comment` body and publishes with `share --publish`.

What it does accept is the arithmetic nobody wants to do by hand. Each shard
records every subject outside its slice as `excluded`, so three shards report
each subject as excluded twice and observed once; the merge resolves those
against what was actually observed. **A subject that every shard left to another
is promoted to `failed` and turns the merged run red** — each shard exits `0`
because each ran exactly its slice, and the merge is what finds that the
suite is missing a component. A story that splits by width is observed once any
of its widths is; a width its owner could not read stays `failed`. With `--shard`, an exclusion names
the shard that owns the subject and what placed it there, so two jobs that read
different costs show it in their reports.

`comment` renders the same report as a pull-request body. The first screen holds
the count, the leading cause, the report link and how to accept, plus any
warning that changes whether the images can be trusted. Every cause, the
collateral count, what was skipped and what painted the images sit under one
fold. It renders **nothing when the check is green** — an empty body, because a
bot that comments on every clean pull request teaches the team to filter it out,
and the filter does not distinguish the clean ones. It writes to `--body-file`
when given one and to stdout otherwise, and it posts nothing itself. `--marker`
prints the HTML comment the poster searches for to find and rewrite its own
previous docket; it is printed by a separate flag because it is needed in
exactly the case where there is no body to read it out of. It names the config's
`project`, so two configs gating one pull request keep a comment each.
`--cleared` prints what a poster writes over its previous docket once a later run
finds nothing to review, and is apart from the render for the same reason. Add
`--by <name>` when that run accepted the changes, and the text says who accepted them.
`--did-not-run` prints what a poster writes after a run that did not happen, such as one that
exited `2`: no verdict was reached, there is nothing to accept, and `--run-url` links the job
whose log says why. Exit `0`
means *this rendered*, never *the run was clean* — the verdict belongs to `run`,
which already decided it.

`--intent <text>` declares what the change was *meant* to do, overriding the
config's `intent`. **It is a label, and it changes no verdict.** The string is
recorded in the report and printed by the summary, the docket, the HTML page and
the MCP tools, so a reader knows what the run was for; nothing reads it back.

`adjudicate` is where a declaration is read back. It takes claims as a file
rather than a flag because a claim is a root, a reason and a bound, and
`--intent "tighten the card"` is a sentence:

```bash
variance adjudicate --claims claims.json
```

```jsonc
{ "claims": [
  { "root": "component:Button", "reason": "new brand accent", "maxSubjects": 3 },
  { "root": "component:Card", "reason": "tighten the gap above the action" }
] }
```

A `root` is `component:<name>`, or `shape:<fingerprint>` when the run resolved
no component and grouped the change by its shape alone — which is what the
unclaimed lines below print, and what a suite with no source attribution has to
claim by. A bare name is read as a component; any other prefix is read as part
of the component's name, so a misspelt one comes back as a component that never
rendered, not as an error.

It answers three things: what you declared and delivered; what moved that you
did not declare; and **what you declared that did not happen** — `Card`
rendered in two subjects and changed nothing, which means a wrong file, a dead
branch, an overridden rule, or a stale build. That third answer is distinct
from `Card` never rendering at all, which the run's own subject count already
shows and is not evidence of anything on its own.

Declare before reading the diff — claims copied out of a report score the run
against itself; the tool does not stop you, but nothing is gained by it.
Over-claiming is not an escape either: a claim reaching more subjects than it
declared comes back `overreached`. It changes no verdict and no exit code; it
reports on the run `run` already judged. `variance serve` exposes the same
check to an agent as `variance_adjudicate`.

Those commands cover capture, inspection, approval and delivery. `push` uploads
a finished run and its images to the configured review endpoint using the
operator's ingest token. `comment` generates a comment body and posts nothing;
posting it is the platform integration's half. The exit code and report are what
a CI job gates on.

## Exit codes

```
0  nothing needs review
1  changes need review
2  operator error
```

`variance review` has no verdict of its own and exits `0` or `2`, unless a project
asks for one with [`--fail-on-uncovered` or `--fail-on-lost`](#review-what-a-change-did-for-the-person-merging-it).
`variance grow --closes` exits `1` when it rejects the test, and `variance
restrictions` when a rule is broken. `job` and `janus` exit with the command they
run, and `janus` with `1` when that command passed without reading a file it was
served; `cargo` exits `101` when a test or the build failed, and `python` `1`
when pytest did not pass. `culprit` exits `1` when a failure is left undecided.
Each command's
`--help` gives its own codes.

**A verdict and a crash never share a code.** A red build that could mean either
"a component changed" or "the store did not answer" is a red build nobody
investigates, and the second case is the one where continuing destroys a
baseline. `variance doctor` exists so the second is diagnosable before a run
rather than after one.

## Use as a library

Everything the `bin` does is exported as an ordinary function. A custom host can
therefore load configuration, select its own collector, renderer and store,
write the same report, and use the same exit-code contract without spawning the
executable.

When calling a source question from `QUESTIONS`, pass `invocationOf` the root
and readers your host supplies. It returns the invocation with the CLI's
`variance ask` shell, so suggested follow-ups use the same command spelling as
the executable.

```ts
import {
  EXIT_REVIEW,
  collectorPath,
  exitFor,
  loadCollector,
  loadConfig,
  rendererFor,
  run,
  storeFor,
  writeArtifactToDisk,
  writeCliRunReport,
} from '@variance-authority/cli';

const config = await loadConfig('variance.config.json');

const report = await run({
  config,
  // Everything the run touches, handed to it. This is what the `bin` assembles.
  deps: {
    collector: await loadCollector(collectorPath(config.subjects), { config }),
    store: await storeFor(config),
    // `rendererFor`, not `createPlaywrightRenderer`: it is the one expression that
    // reads `browser` and `renderer` out of the config, so a composition cannot
    // quietly launch a local Chromium for a run configured to paint elsewhere.
    renderer: () => rendererFor(config),
    now: () => new Date().toISOString(),
    writeArtifact: writeArtifactToDisk,
    writeReport: writeCliRunReport,
  },
});

const code = exitFor(report);
if (code === EXIT_REVIEW) console.log('changes need review');
process.exitCode = code;
```

`deps` owns every integration seam: `Collector`, `RunDeps`, `CandidateReader`,
`DoctorProbes`, and the `now` clock used for report timestamps. Supply only the
hosts the integration owns; the workflow remains independent of a global
browser, store, or wall clock.

### Library option boundaries

The executable assembles these objects for you. Import them when an integration
owns its own collector, renderer, storage, or review surface:

- `run` receives a `config` plus injected dependencies. Its `flakes` flag requests
  a stability sweep. When `alone.limit: 0` disables the second reading, the
  request is refused before planning subjects. `identity` records a run in the optional
  history store; and library `since` is the already-computed `{ changed, ref }`
  selection that the executable's `--since` flag derives from Git. A missing
  `identity` or `since` means that concern is not requested, not that the run
  guessed one.
- `run` also takes `against`, which is a different question from `since`:
  `since` narrows *which subjects render*, and `against` leaves the plan alone
  and reads *what the commit reaches* — the diff against that ref, walked
  through the import graph to the components each subject renders. A changed
  subject the commit does not reach is the strongest finding a report can hold,
  and it is unavailable to anything that only compares images.
- `run` also takes `index`, which narrows nothing. It is where the recorded
  [execution index](execution-record.md) stands — the commit it was written at and how many files the
  working tree differs from it by — and it travels into the report so a reader
  can see what `--since` would have cost on this run. `narrowingFor` resolves
  `since`, `against` and `index` together from the refs a caller was given.
- `run` takes `shard` as `{ index, total }`, the library form of `--shard k/n`,
  and `costs` as `{ commit, costs }`, the subject costs that place files on
  shards and order each worker's queue longest first. The executable reads
  `costs` from the share; without them each file is placed by count.
- `formatReport` takes a `format` of `text`, `json`, or `html`. `subject` narrows
  text or JSON to one id and is refused for HTML because a narrowed page would
  hide coverage. Use the CLI's `report` command when the report must be loaded
  from disk first.
- `accept` receives the report directory as `reportDir`, the baseline `store`,
  and a candidate `read` function. `all` selects every observation and evaluates
  promotion eligibility for each one; individual candidates can still be refused.
  `layer` is a second store that also receives each accepted subject, which is
  how a pull request keeps its own accepts apart from its base's baselines.
  Explicit subjects make the intended scope clear. `shapes` selects a fingerprint only when it is
  the whole change. `project` scopes optional history rows; omit it when no
  history store is supplied.
- `renderComment` accepts `runUrl` when the published artifact has a reviewable
  location, `toAccept` for how a reviewer accepts in your repository,
  `lostBaselines` for why the baselines your repository recorded are missing,
  `imageRoot` for where the report's images are published, and `limits` when a
  caller needs smaller docket bounds. Limits merge
  over `DEFAULT_LIMITS`; the renderer still states what it omitted.
- `push` takes `reportDirOf`, which returns the directory a subject's images are
  read from. Shards write their images in different directories, so it is given
  the subject's id. For a single report, return that report's directory.
- `suiteBase(root, { suite, cacheRoot, env, fetch, beneath })` answers which execution record a
  runner of your own measures a change from: the checkout's own, else the
  `suite-v1/<suite>` your mainline published to the share, or the one fetched on
  this machine earlier when the remote does not answer, else, in a worktree that
  has recorded nothing, the primary checkout's. The last is an offline fallback,
  and the answer has a `missed` field with the reason the mainline's was not
  read. `mainlineRead` and `mainlineMissed` print the same `record of
  "<suite>":` line `select` does. The mainline's record is read with the runs
  record the publishing run carried beside it, at `mainline.runs`. In a fresh CI
  checkout, `layMainline(root, mainline, instrumentation)` copies the record,
  which carries its cases, into the checkout's own layer, with that runs record
  as a seed that lists no run, so the run the job makes lands on them, as a cache
  restore would. `instrumentation` is the probes that run records under: a
  record written under other probes is not copied, because no run could be laid
  over it, and comes back as `passed`, which `mainlinePassedOver` prints. Pass
  `undefined` for a landing that lays no coverage. `env` stands in for
  `process.env` when the line is read, `cacheRoot` for the cache, and `fetch`
  says whether the remote is asked: `'never'` makes a read that fetches nothing
  and rewrites no record, `'always'` asks it whatever was fetched. `beneath`
  passes over the checkout's own record, as one shard of a run does, so a shard
  measures from the record it was handed, not from what it already ran. After the shards ran,
  `landSuite(cwd, shards, suite, alone?)` lands their records on `suite`'s record
  in the checkout, as `variance journeys <shards> --suite` does, and returns what
  the landing said without the reading; `alone` lands them over nothing, reading
  no record already there. A CI fan-in does not compose these:
  `variance share <record>...` lays the mainline's record and lands the records
  over it, and `share --publish <record>...` publishes the run they make: alone
  to a mainline, over the mainline's record to a branch.
- `recordedExecutionFile(root, suite)` names the record `distill` and `review`
  read for a suite, and refuses as `unrecorded` when no run kept
  its cases. A script that reads a record with the sense readers starts here,
  so its counts are the ones the CLI prints.
- The executable's `config` path selects the source; `parseConfig` takes that
  value and `baseDir` through `ParseOptions`. Relative paths resolve against
  `baseDir`, not the process working directory, so a library caller can load
  the same file from any invocation directory.

## Run order

1. **Collect** — subjects from a list or from a Storybook index.
2. **Settle what the cheap tiers can settle.** A subject whose document digests
   to what the baseline was painted from cannot differ, and is answered by 32 hex
   characters, not by an image.
3. **Render only the residue.**
4. **Write a report that accounts for every subject** — including the ones it did
   not observe.

That last one is the failure this whole system exists to make impossible. A
summary that prints "nothing to review" because eleven subjects failed to render
is worse than no summary at all.

### Where a run spent its time

Each observation in the report carries `steps` beside `costMs`: every phase the
subject went through, in the order it ran, with its wall time in milliseconds.
The collector's phases come first under `collect.` (`collect.navigate`,
`collect.wait-for-fonts`, `collect.capture`), the run's own follow
(`inspect`, `settle`, `baseline`, `decode`, `compare`, `write`), and a painted
subject adds the renderer's under `render.` (`render.load`,
`render.screenshot`). A phase the subject skipped is absent, not zero: a settled
subject has no `decode`. A route read's `collect.transfer` is the remainder: the
read's time less the steps the page timed itself, so it holds the crossing from
the page and anything the page did not time. A settled route subject, with its
steps cut to five:

```json
{
  "subject": "docs/reference",
  "verdict": "unchanged",
  "costMs": 452.4,
  "steps": [
    { "step": "collect.navigate", "ms": 50.6 },
    { "step": "collect.capture", "ms": 63.5 },
    { "step": "collect.normalize", "ms": 53.3 },
    { "step": "inspect", "ms": 0.8 },
    { "step": "settle", "ms": 2 }
  ]
}
```

The report's `steps` sums each phase over the subjects that ran it and counts
them, and `workers` says how many worlds collected side by side. With more than
one, a phase's total is subject time, not wall time: it can exceed the run's
duration, and each span includes what the other worlds cost it. Timings are
part of no digest, so two runs that differ only in timing write the same
images, records and baselines.

## Acceptance does not produce an image

It promotes one the run already produced. A command that could re-render on
acceptance is a command that can record something nobody looked at.

## Configuration

A file the operator wrote. Nothing is inferred from the network and nothing is
downloaded, so the run's inputs are the ones in the repository.

`$schema` is the one key that configures nothing. It points at
`schema/variance.config.schema.json`, shipped in the CLI package, which describes
every key a config may contain, the values each one accepts and what it decides.
An editor reads it for completion and an in-place refusal; an agent reading the
repository gets the same answers without running anything. The parser accepts the
line and ignores its value, so a wrong path costs completion and never a run.

```jsonc
// variance.config.json
{
  "$schema": "./node_modules/@variance-authority/cli/schema/variance.config.schema.json",
  "project": "todomvc",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": {
    "kind": "storybook",
    "index": "storybook-static/index.json",
    "collector": "variance/collector.mjs"
  },
  "baselines": { "kind": "directory", "root": "baselines" },
  "fonts": ["Inter/400/normal/sha256-abc"],

  // Where components are declared, which is what `--since` narrows against.
  // `relations` reads what imports what, so a changed stylesheet reaches the
  // components that rest on it instead of running everything; `changes` borrows
  // a monorepo tool's answer across a package boundary the scan cannot map
  // back to source.
  "source": {
    "dirs": ["src"],
    "relations": true,
    "unrendered": "whole",
    "changes": { "tool": "turbo", "task": "build" },
    "taints": ["variance.taint.json"]
  },

  "browser": "chromium",
  "report": "out/report.json",

  // What is not the subject. Every rule needs an id and a reason, and every rule
  // must name a `select` or a `fingerprints` — a rule scoped only by band would
  // be a tolerance.
  "ignore": [
    { "id": "clock", "reason": "renders wall time", "select": "header time" }
  ]
}
```

`subjects` is one of three kinds. `{ kind: "list", ids, collector }` and
`{ kind: "storybook", index, collector }` name the subjects up front — **both
need a collector**, and for Storybook that collector is the module in
[step 1](#1-write-the-collector-module). For anything else, neither a list of
ids nor a story index defines how to mount, and the mounting half is code you
write. `{ kind: "collector", collector }`
is the third: the collector discovers the subject list itself, which is what a
`sitemap` or a `directory` route collector needs, and the trade is the operator's
— a page that stops being discovered stops being watched with no diff to approve,
and is reported after the fact as a baseline the run found and did not plan. `baselines` is
`directory`, `lfs` or `remote`.

`source` is the only thing `--since` can narrow against, and it is five settings
in one. `dirs` names where components are declared *and* declares the scope: a
changed file inside it that reaches no component forces a whole run, a changed
file outside it was never claimed to affect a render. `relations: true` reads
what imports what, so `tokens.css` is answered by walking to the components that
rest on it instead of running the suite — it costs one scan of the tree, which
is cached by content and by tree shape and so is paid once. It is a setting for
narrowing: `--against` without `--since` reads the graph from `dirs` alone, and
needs `relations: true` only when `--since` is passed too. In CI both need a
source index published by an earlier [`variance index`](source-index.md) step.
The graph reads the
mocks as it goes: a test that calls `vi.mock('./api')` is not reached by a
change to `api.ts`, at any depth, because its run never covers that module.
`taints` names JSON tables that list what else a file imports beyond, or short
of, its text — a framework's own import notation, a module loaded under a name
the code never writes — keyed by file with `-` and `+` rows. The same graph
answers the execution journal for a changed file it has no row of: the importers
of that file, and theirs, until one the journal did record. `unrendered` answers
the case where the walk succeeds and lands nowhere: a change landing only on
components no baseline records narrows like any other, and the run names what it
could not match — either nothing here watches that surface, or something here
paints it without recording it, which a server component always does. Set it to
`"whole"` for the second, and the run observes everything instead. `changes`
runs `nx` or `turbo` to find what a diff affects and folds their answer in as
**more changed input**, never as a second opinion: it is the edge a specifier
scan cannot see when a workspace package imports its neighbour's built output
and no `tsconfig` names the source that output is emitted from. `turbo` needs a
`task`, because it filters a task graph rather than describing a workspace. If
the tool cannot be run, the run refuses — an empty project list is a legitimate
answer meaning *this diff crossed no package boundary*, and a failure that
produced it would skip every consumer of whatever changed.

`renderer` points the run at a machine that is not this one:
`{ "endpoint": "http://pinned-runner:7777" }`, served by `serveRenderer` from
`@variance-authority/remote`. It takes no token because
`serveRenderer` has no authentication — a field accepting a credential nobody
transmits would read as the endpoint being protected. It is refused together with
`browser`, since the engine belongs to whichever machine paints. `variance doctor`
reports a remote renderer as **not checked** rather than unavailable, and exits
clean: doctor makes no network calls, and an unasked question is not a failed one.

`ignore` is the one setting that makes a run *less* observant, so it is the one
with the most rules attached. Each entry excludes a subtree (`select`) or a
difference shape (`fingerprints`, copied out of a previous run's regions), may be
narrowed by `subjects` or by `tags`, and may set an `until` date after which it
stops absorbing. A subject whose only differences were absorbed reports
**`ignored`**, never `unchanged`, and every run prints a ledger naming the rules
that absorbed nothing — the two states that make a masked suite rot.

The remaining top-level keys:

| key | what it decides |
|---|---|
| `history` | the history service to call. Setting it is what makes `variance run` record observations and `variance accept` record approvals |
| `images` | what a run writes alongside its report |
| `blank` | replaces an image on the wire with a transparent one of the same intrinsic size |
| `sensitivity` | narrows a named subject to a sensitivity level |
| `decoder` | which decoder reads captures and kept baselines |
| `timezoneId`, `locale` | the IANA timezone and BCP 47 language the collectors read in and the renderer paints in; `UTC` and `en-US` when unset, never the host's. Part of the render identity, so changing one names the moved pair as the cause of every change until it is accepted again |
| `concurrency` | how many subjects may be rendered and compared at once, split evenly across the worlds and rounded up, so at least one per world |
| `workers` | how many browser worlds one run collects in; half the machine's logical cores when unset, never more than a `concurrency` you set and never more than there are files. Each world collects one subject at a time; a world that finishes takes the next file from a shared queue, longest file first. A collector without `openWorker` collects in one world, and the run warns when you set `workers`. Set `1` when the server under test cannot take concurrent pages. The report records the worlds it used in `workers` |
| `intent` | the default `--intent` label |
| `suites` | each test suite the repository runs, and its kind: `unit`, `integration`, `e2e`, `visual`, or `job` for a build `variance job` records. Each suite records on its own. Read only from the file at the repository root, as the [execution record](execution-record.md#one-record-for-each-suite) page describes |
| `tiers` | line budgets, largest first, that `variance layers` places each package in by how much code it pulls in, and that a `maxTier` rule in a `.relations.json` names. Tier 0 is the first entry and has no limit. Read only from the file at the repository root; see [tiers](boundaries.md#tiers-say-how-much-code-a-package-pulls-in) |
| `typescript.tsconfig` | `"auto"` (default) resolves runtime imports through files and package manifests. An unresolved package can use `customConditions` from the checkout's root `tsconfig.json`, then an explicit matching `paths` entry if the package still has no target. Both settings can come from `extends`. Type requests use the project that owns the importing file. A project path from the repository root applies its mappings and conditions, including referenced projects, to both kinds of import. `false` disables project mappings and custom conditions. `variance doctor` lists configs with `paths`, `baseUrl` or `customConditions`. Read only from the root `variance.config.json` |
| `conventions.next` | `true` (default) names routes in `variance ask orient --roles` by the Next.js file convention, in packages that depend on `next` or `vinext`; `false` names none. Read only from the file at the repository root |
| `conventions.react-router`, `conventions.tanstack-router` | `true` (default) names routes in `variance ask orient --roles` by the table an application gives its router, in packages that depend on `react-router` or `react-router-dom`, and on `@tanstack/react-router`; `false` names none. Read only from the file at the repository root |
| `daemon` | `true` (default) runs [the daemon that keeps the source index current](source-index.md#running-it-with-your-agent) while an agent is connected to `variance serve`, except in CI, with `--just-answer` and outside a git checkout. `false` starts none. `variance daemon` works with either. Read only from the file at the repository root |
| `alone.limit` | how many changed subjects a run re-collects to investigate a change. Zero disables second readings and conflicts with `run --flakes`. A positive value enables sweeps over their full scope. |

`history.token`, and `baselines.token` on a remote store, take either a literal
string or `{ "env": "NAME" }` naming the environment variable that supplies
it. A config file in a repository is the wrong place for a credential.

`browser` is `chromium` (the default), `firefox` or `webkit` — one engine per
run, because the engine is part of the identity a baseline is stored under, so
two engines produce two separate sets of baselines. Switching it is safe:
a run under a new engine finds nothing under its key and reports every subject
`new`, instead of diffing two engines and blaming a component for a font
stack. `retention: "ephemeral"` needs no baselines at all — both images are
produced by this run.

## Run it in CI

The exit code is the whole interface, so any CI that can run a command already
has the gate. On GitHub Actions that is one step:

```yaml
- run: npx playwright install --with-deps chromium
- run: npx --no-install variance run --config variance.config.json
```

`run` exits `0` when nothing needs review, `1` when it found something a person
must look at, and `2` when the run did not happen as configured. Do not grep the
output: the three integers are the contract, and a check whose colour depends on
a sentence changes meaning the day the wording improves.

On GitHub, [`Variance-Authority/action`](https://github.com/Variance-Authority/action)
does the rest of the job around that step: it posts the result to the pull
request as one comment updated in place, restores and saves what
[`carry`](#what-the-next-job-reads) names, and accepts when the job sets its
`accept` input, which the workflow ties to a push or a dispatch, or when a
reviewer ticks the box in the comment. A project with no surface
to observe uses `Variance-Authority/action/review` instead, which
[posts the review](#review-what-a-change-did-for-the-person-merging-it) and runs
no gate. `v1`
is the major of its inputs and outputs:

```yaml
permissions:
  contents: read # the checkout: a declared block sets the rest to none
  pull-requests: write # the comment

steps:
  - uses: actions/checkout@v7
  - run: npm ci
  - uses: Variance-Authority/action@v1
    with:
      config: variance.config.json
      github-token: ${{ secrets.GITHUB_TOKEN }}
```

It runs the CLI from your `node_modules`, whatever version your lockfile holds,
and downloads nothing during the run.
Do not copy these steps as your setup: the comment they post has no pictures and
nothing to accept with. [The whole job](placement.md#the-whole-job) prints the
workflow files that give a reviewer both.
Its inputs are in its
[`action.yml`](https://github.com/Variance-Authority/action/blob/main/action.yml).

### What the next job reads

A job ends and its machine goes away, and three things it wrote are what the
next job compares against: the baselines, each suite's recording, and the
report. The config names where each one is written, and its `carry` names who
moves it to the next machine:

- `actions-cache`: the host's cache, from one job to a later one in the same
  repository.
- `share`: `variance share --publish`, to the line a checkout on another
  machine reads back. [Sharing](sharing.md) says where a line lives
  and who may write it.

A file with no `carry` stays on the machine that wrote it.

```jsonc
// variance.config.json, beside the project
{
  "project": "todomvc",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": { "kind": "storybook", "index": "storybook-static/index.json", "collector": "variance/collector.mjs" },
  "baselines": { "kind": "directory", "root": ".variance/baselines", "carry": "actions-cache" },
  "report": { "path": ".variance/run.json", "carry": "share" },
  "share": { "kind": "git" }
}
```

Suites are declared in the `variance.config.json` at the repository root,
each with its own `carry`:
`"suites": { "unit": { "kind": "unit", "carry": "actions-cache" } }`.

`variance carry restore` and `variance carry save` print what `actions/cache`
takes: each file's paths, its key and, on a restore, the keys to fall back
to. With `--format github` the lines are step outputs, such as `baselines-path`,
`baselines-key` and `baselines-restore-keys`. On a pull request the baselines
it accepted are an entry of their own, `accepted-path`, `accepted-key` and
`accepted-restore-keys`: restore both, and save only `accepted`, which is what
`carry save` prints there. `Variance-Authority/action` reads
them itself: it restores the baselines before its run and saves the ones an
accept wrote, so the workflow names no path and no key:

```yaml
- uses: Variance-Authority/action@v1
  with:
    config: variance.config.json
```

`carry restore --transform jest` also restores Jest's transform cache for every
declared suite, where the project resolves Jest's `jest-config`:
`transform-<suite>-path` is Jest's default `cacheDirectory`, and the key holds
the suite, the shard `--shard <k>/<n>` names, and the ISO week. A shard keeps its own entry, the
cache action writes it once, on the week's first green run of that shard, and no
restore key names an earlier week, so a new week starts from an empty cache.
Each shard then transforms only the files that changed since that run.
[`Variance-Authority/action/jest-cache`](https://github.com/Variance-Authority/action#restoring-jests-transform-cache-in-a-shard)
is that restore, as one step:

```yaml
- uses: Variance-Authority/action/jest-cache@v1
  with:
    suite: unit
    shard: ${{ matrix.shard }}/3
- run: npx jest --shard ${{ matrix.shard }}/3
```

A config that sets its own `cacheDirectory` is not read: Jest writes there,
nothing is restored to it, and nothing is saved.

A suite with `"carry": "share"` gets no key: its record travels through
[`variance share`](sharing.md), which lays the
mainline's record of every such suite into the checkout, or of the one
`--suite` names. Under `--format github` those suites are printed as one line,
`shared-suites=<name> <name>`, separated by spaces, for a matrix of suite jobs:

```yaml
- run: npx --no-install variance share
```

`variance share --suite <name> --format github` prints `commit=<sha>`, the
commit the mainline's record of that suite was made at, and `commit=` when the
mainline has none, and `based=true` when the record it laid keeps its cases, so
a selection can start from it; the `record of "<name>":` line goes to stderr.
Without `--suite` each line is keyed by its suite, `commit-<name>=`. A pull
request merged with that commit, rather than with the base tip, is measured
from the record alone, and `variance carry merge <commit>` makes that merge:

```yaml
- id: merge
  if: github.event_name == 'pull_request'
  env:
    COMMIT: ${{ steps.record.outputs.commit }}
  run: npx --no-install variance carry merge "$COMMIT" --on-conflict stay --format github >> "$GITHUB_OUTPUT"
```

It reads the head from the pull request's event, or from `--head <sha>`, and
stands the checkout on the head merged into `<commit>`, the same commit in
every clone. Under `--format github` it prints `merged=true` and
`checkout=<sha>`, or `merged=false` when `<commit>` is empty or, under
`--on-conflict stay`, the head conflicts with it. A conflict fails the step
without `stay`; a merge stopped by anything else always fails it, and every stop
leaves the checkout where it was. A job that passes `--expect <sha>`, the
`checkout` another job made, fails when its own merge differs. A checkout with
changes nobody committed is refused before anything moves.
[Sharing](sharing.md#a-pull-request-that-runs-the-mainlines-changes-too)
has the steps around it.

With a config, `--format github` also prints `project=<segment>`: the config's
`project` as one path segment that a git ref and an Actions artifact name both
take. Every UTF-8 byte but a letter, a digit, `_` or `-` is written as `%XX`,
so `@acme/web` stays one segment and `a b` stays apart from `a-b`, and a project
holding a lone surrogate, which has no UTF-8 bytes, is refused. The composite
action names its report page artifact and its images ref with it, and
`variance comment --marker` spells the project the same way.

`base` is the commit where the change starts, for `--since`. On a pull request
it is the first parent of the checked-out merge: the base tip, or the commit
given to `carry merge`. When the head left the branch it targets at a newer
commit than that, `base` is that newer commit, so the files other pull requests
merged in between are not listed as this one's. The suite keys still name the
first parent, because the recording was made there. `base` stays the first
parent when git cannot find where the head left the branch, as in a clone
without `refs/remotes/<remote>/<branch>` (`share.remote`, or `origin`), and when
the branch already holds the checkout or the head. It can stay the first parent
too when the head shares several latest commits with the branch, because it also
merged another branch that has since landed.

A key is `variance-<file>:<branch>:<commit>`. The branch is the one a pull
request targets, so a pull request restores what its target saved. What a pull
request accepted has the key `variance-<project>-accepted:pr-<number>:<commit>`,
and only that pull request restores it. `variance run` lays it over the restored
baselines, so an accepted subject compares against what was accepted and every
other subject against the newest baseline of the branch. A save appends the run id, because the Actions cache
never overwrites a key. A restore falls back to the newest key on the branch,
then to the newest key on each other mainline. So a pull request into a branch
that saves nothing, for example the base of a stacked pull request, restores
what a mainline saved.

Only a push to a mainline saves a recording. On any other run `carry save`
prints no key for it, and stderr names the reason. The mainlines are the first
of these that answers: the config's `share.mainlines`, the branch the remote's
`HEAD` names, the repository's default branch in the event. When none answers,
nothing is saved, and the message names the answers that were missing.

A pull request's next push still runs only what it must: what changed since
the last push ran, and every test file that push left incomplete, a failed
one included. On a `pull_request` run with a suite the cache or the share
carries, `carry restore` and `carry save` also print `pushed-path`,
`pushed-key` and, on a restore, `pushed-restore-keys`: a key the pull request
owns, `variance-pushed:pr-<number>:<commit>`, which neither the mainline nor
another pull request reads. `variance carry take` lays what the last push kept
over the mainline's record, and `variance carry keep` keeps what this push
ran, red or green:

```yaml
- id: carry
  run: npx --no-install variance carry restore --format github >> "$GITHUB_OUTPUT"
# … restore suite-unit-path from suite-unit-key and suite-unit-restore-keys with actions/cache/restore, or read the share when the suite is shared …
- if: steps.carry.outputs.pushed-key != ''
  uses: actions/cache/restore@v6
  with:
    path: ${{ steps.carry.outputs.pushed-path }}
    key: ${{ steps.carry.outputs.pushed-key }}
    restore-keys: ${{ steps.carry.outputs.pushed-restore-keys }}
- id: take
  if: steps.carry.outputs.pushed-key != ''
  run: npx --no-install variance carry take --format github >> "$GITHUB_OUTPUT"
- run: npx --no-install variance run --since "${{ steps.carry.outputs.base }}" --suite unit
- if: ${{ !cancelled() }}
  env:
    AGAINST: ${{ steps.take.outputs.against-unit }}
  run: npx --no-install variance review --since "${{ steps.carry.outputs.base }}" --suite unit ${AGAINST:+--against "$AGAINST"}
- id: keep
  if: ${{ !cancelled() }}
  run: npx --no-install variance carry save --format github >> "$GITHUB_OUTPUT"
- if: ${{ !cancelled() && steps.keep.outputs.pushed-key != '' }}
  run: npx --no-install variance carry keep
- if: ${{ !cancelled() && steps.keep.outputs.pushed-key != '' }}
  uses: actions/cache/save@v6
  with:
    path: ${{ steps.keep.outputs.pushed-path }}
    key: ${{ steps.keep.outputs.pushed-key }}
```

Only selection reads the pushed record. `take` prints the mainline's cases
as `against-<suite>`: for each declared suite the record the restore laid, set
aside under `.variance/against`, which ignores itself, before anything replaces it, and for a suite it
takes where the restore laid none, the cases the share holds. `keep` leaves it there, so the
review may run before or after `keep`. Pass it to `variance review --against`,
so the change's cases are compared with the mainline's rather than the last
push's. A suite it does not take and the restore did not lay prints none: a
review reads a shared suite from the share, and any other needs the restore
before `take`.

The record names the commits its tests last ran at: the merge commits of
earlier pushes, which no branch holds. A workflow that merges a pull request
itself, as `carry merge` does, makes commits no remote holds, so `keep` keeps
them beside the records in `commits.bundle`, with every commit they need that
`origin/<base>` does not hold, and `take` reads them from there. It fetches the
rest from `origin` by name, each alone in a shallow clone. A suite whose
commits cannot all be had keeps the mainline's record and `take` names it, so
that push runs as a first push does. So does a suite the last push recorded
under other probes than this build records under, after an upgrade of
variance: no run here could be laid over it. Both read `.variance/pushed` unless you
name another directory: `variance carry take <dir>`. Under `--format github`,
`take` prints `taken=<suite> <suite>` and `left=<suite> <suite>`, and `keep`
prints `kept=<suite> <suite>`; the lines saying why go to stderr.

When `take` moves the suite onto a newer mainline record, it reports how many
prior-push test files kept their observations and why the others use the
mainline record.
Subsequent reads can keep the verified observations through another mainline
update. A partial rerun keeps the earlier observations of the cases it did
not run.

`take` removes the suites it left from the directory and names the ones it
took there, in `taken.json`, so one job can take the last push and hand the
directory to the run's other jobs as an artifact. Each of them runs
`variance carry take <dir>` over it, and it exits 2 when it cannot take a suite
the first job took, so no job reads another record than the rest. A shard runs
`variance carry take <dir> --as-base` after `carry receive` instead: it lays the
last push where the received read sits, so the shard selects from the record the
plan read, and its own record holds only what it runs. The bundle
reads only in a clone that holds `origin/<base>` where `keep` cut it, so check
out with `fetch-depth: 0`; elsewhere `take` says it did not read and fetches by
name:

```yaml
# the job that restored the cache, after `take`, when it took a suite:
- if: steps.take.outputs.taken != ''
  uses: actions/upload-artifact@v7
  with:
    name: variance-carried
    path: ${{ steps.carry.outputs.pushed-path }}
    include-hidden-files: true
# …and its job exports `carried: ${{ steps.take.outputs.taken != '' }}`.
# every other job, which `needs` it, before its tests run:
- if: needs.base.outputs.carried == 'true'
  uses: actions/download-artifact@v8
  with:
    name: variance-carried
    path: ${{ runner.temp }}/carried
- id: take
  if: needs.base.outputs.carried == 'true'
  run: npx --no-install variance carry take "$RUNNER_TEMP/carried" --format github >> "$GITHUB_OUTPUT"
```

Jobs of one run read one record, and a re-run of one of them reads it too. The
share moves while a run goes on: two jobs that each ask it can read two records
and select two sets of tests, and a shard re-run after your mainline published
reads a record the run never saw. `variance carry hand <dir>` asks the share
once, for every suite whose `carry` is `"share"`, and writes what it read to
`<dir>`, which the host moves to the run's other jobs as an artifact.
`variance carry receive <dir>` lays it down before anything in that job reads a
record, in place of any record the checkout holds, and every reader there answers
with it, however far behind the merge base, without asking the share or the
primary checkout of a worktree. Keep the artifact as long as a run can be
re-run: GitHub re-runs for 30 days, and `retention-days` defaults to the
repository's setting. A re-run of a failed job takes the artifact the first
attempt uploaded, so it selects what that attempt selected.

Run `variance index --fast-index` before `hand`, and each test file's distance
from the change goes with the record. A shard that runs every file then starts
the nearest first with no index of its own. `hand` says so for each suite, or
why it hands no distance. Keep `<dir>` outside the checkout, or ignored by git:
files git lists there count as changed, so the shards find another change and
pass over the distances. A shard that selects still builds its index.

`hand` refuses a `<dir>` that holds files.
`receive` stops the job when `<dir>` holds no manifest, or holds a record that
does not read, rather than ask the share on its own, and the checkout's record
stays. Once the read stands, `hand` and `receive` both remove that record. A
suite the run read and this checkout does not carry is passed over. A suite the share had no
record of, or that `hand` held no credential to ask about, comes through as that
answer, so the job runs what a suite with no record runs. A record that goes
missing after `receive` is the same answer, never a new read of the share. Under
`--format github`, `hand` prints `commit=<sha>`, the commit the records were
made at, empty when the suites' differ or none was read. When suites read
different commits, `hand` says so in a notice. The mark is for CI's
fresh machines: a laptop that receives stands on that record until `carry hand`
or `share --suite` asks again, and a cache kept from run to run keeps the mark,
so every job there receives first. It lies in the cache `receive` wrote, so a step
that sets `VARIANCE_AUTHORITY_CACHE` differently reads the share on its own.

`carry` also prints `report`, `images` and `review`, which are paths to upload
and the directory to pass `variance review --out`. They have no key, because
an upload is not looked up again.

Posting the report back to the pull request is the one thing a command line
cannot do for itself. On GitHub the action posts it. Elsewhere, render
the body with `variance comment` and post it with your platform's API:

```yaml
# bitbucket-pipelines.yml
image: mcr.microsoft.com/playwright:v1.64.1-noble

pipelines:
  pull-requests:
    '**':
      - step:
          name: variance
          script:
            # The image's Node carries no Corepack, and `--force` replaces its Yarn 1.
            - npm install --global --force corepack && corepack enable && yarn install --immutable
            - yarn build
            # The gate. Nothing parses this output; the exit code is the verdict,
            # and `set -e` is what turns 1 into a failed step.
            - yarn variance run --config variance.config.json --profile chromium
          after-script:
            # `after-script` runs whether or not the step passed, which is the
            # point: the run that failed is the run whose docket is worth posting.
            - yarn variance comment --config variance.config.json --body-file body.md
            - bash ./bitbucket-comment.sh body.md
          artifacts:
            - .variance/**
```

The poster is the platform-specific half, and it needs one thing from this CLI:

```bash
variance comment --config variance.config.json --marker
```

That prints the invisible marker the rendered body embeds, and nothing else. It
names the config's `project`, so each config's poster finds its own comment.
`--cleared` prints the text to replace that comment with when the render comes
back empty, and `--did-not-run` the text to replace it with when the run did
not happen and there is no report to render.
Finding a previous comment by it and updating that comment — rather than adding
one per run — is the whole of the "one comment, updated in place" rule; on
Bitbucket that is a `GET` of
`/2.0/repositories/{workspace}/{repo}/pullrequests/{id}/comments`, a search for
the marker in `content.raw`, and a `PUT` to the one that has it or a `POST` if
none does. A docket rendered before the marker named its project carries
`<!-- variance-authority: pr-docket v1 -->`: the poster of the gate that wrote
it takes a comment carrying it over, when none carries its own marker, and keeps
an open pull request at one comment through the upgrade. A gate that never
commented before leaves it alone, because it is another gate's docket. The
composite action does the same steps against GitHub's API, and adopts the
old marker the same way unless `adopt-unkeyed-comment` is `'false'`.

The YAML is a platform example. Its `script` invokes the same `variance` binary
used locally, while `after-script` owns the platform-specific API call that
publishes the body. The CLI renders the body and marker but does not post
anything.

Two flags make the body something a reviewer can act on from a phone.
`--run-url` links the report you published, and `variance report --format html
--embed-images` makes that report one file a browser opens. Without `--run-url`,
the comment prints no command that reads the run's files, such as
`variance accept --shape`. `--to-accept` sets
how accepting works in your repository, because the comment has no way to find
out whether that is a workflow to dispatch, a box to tick, or `variance accept`
on a checkout:

```bash
variance comment --body-file body.md \
  --run-url "$REPORT_URL" \
  --to-accept 'run the **variance** workflow on this branch with **accept** ticked'
```

`--lost-baselines` is for a run that found no baselines although your repository
recorded some, for example because a cache removed them. The
comment prints your text under its heading, even when the run observed no
subject. Write why the baselines are missing and how to record them again, and leave out `--to-accept`: accepting there records
images that nobody compared with anything.

`--image-root` puts pictures in the comment: the leading cause's change on the
first screen, and each further cause's in the fold. A subject is pictured once,
so a further cause shows one not pictured yet, or no picture. The change is the
`change.png` a run writes beside a subject's diff: each of the largest changed
regions with the rows around it, before beside after, at one image pixel per
pixel. Each row sits level with the row it became, with striped filler opposite
rows only one side has; a section redrawn at another height is shown old
beside new from its top, with filler under the shorter side. Every window is the
same width, framed, under the
subject's name and a label per column: `Before` the baseline, `After` this run.
What changed is washed in red on the before and green on the after, and a blue
arrow between them runs beside rows that only moved; a blank gap or
plain box whose height changed is marked there too, with a line across it. A subject with no region to crop shows
its whole before and after instead. Give it
the address you published the report's directory under. The comment joins each
image path the report records to it, with every segment percent-encoded, so the
file `images/story%3Abutton.before.png` is asked for as
`images/story%253Abutton.before.png`. On GitHub, a commit's `raw` address works,
`https://github.com/<owner>/<repo>/raw/<sha>`, and the composite action's
`image-ref-prefix` input publishes one, which `Variance-Authority/action/images`
deletes when the pull request closes.

`--edits-file <path>` with `--diff <path>`, the pull request's own diff, also
writes the comments for the edited files, as JSON, for a poster that can comment on a diff. `comments` holds one per edited
file that `run --against` followed to a changed component, the file with the most
changed subjects first: a `body`, and the `path` from the top of the repository. A file with one changed block in the diff also
has `on`: the `start` and `end` line of that block, and the `side` of the diff
that numbers them, `new`, or `old` when the block only removes lines. A comment without `on`
goes on the whole file. Take the diff from the pull request and not from a CI checkout,
which is often a merge whose lines have moved. Every body starts with `marker`,
which names the project. A poster edits the comment on that file that starts with
it, or posts one, and gives any other that starts with it the body in `gone`. It
posts no more once the pull request holds `most` of them. A file with no picture to
show is left out, so `--image-root` is needed. The
composite action does this with `comment-on-edits: 'true'`.

## Integration troubleshooting

| Symptom | What it means | Next check |
| --- | --- | --- |
| Exit `2` before any docket | The run failed operationally rather than finding a reviewable change. | Run `variance doctor` in the same environment; then inspect browser, collector, renderer, and store diagnostics. Do not suppress this with `|| true`. |
| Every change names a different renderer, browser, font or recipe as its cause | The run compared against a baseline painted under another [renderer identity](start-playwright.md#where-the-baseline-is-written), and names what is different as the cause. | If you meant the upgrade, review the changes and accept them all. `accept --all` also rewrites the unchanged baselines under the new identity. If you did not, restore what it names: the engine, platform, scale, fonts or renderer options, or the earlier version of this tool. |
| A planned subject is absent from the report | Coverage accounting failed; a complete run must account for observed, excluded, or failed subjects. | Inspect collector failures and, for shards, verify the subject globs cover the whole plan without overlap. |
| HTML report images are broken | Image paths are relative to the JSON report. | Upload or move the HTML report together with its report and image directory, or write it with `--embed-images` so it carries its pictures. |
| A ready selector times out | The collector opened the subject but its project-owned completion marker never appeared. | Check the collector module's id-to-selector map; do not replace the marker with an arbitrary sleep. |
| A clean pull request has no comment body | This is expected. `variance comment` emits an empty body for a clean report. | Keep the CI gate on `variance run`; let the posting integration delete or skip its prior comment. |
| A merged shard report is refused | The shards did not describe one compatible run or observed the same subject twice. | Align renderer identity, retention, and intent, then make the subject globs disjoint. |
| A change is green but reported as `ignored` | Differences existed and declarations absorbed all of them. | Read the ignore and sensitivity registers; `ignored` is intentionally distinct from `unchanged`. |
