# Running less of the suite

A change to a few lines should not run every test that imports the file. With
[**execution recording**](execution-record.md), [Variance Authority](README.md)
records **which parts each test actually covered**. It selects the tests that
reached those lines and shows when no test did —
[what a record shows that no graph can](#what-a-record-shows-that-no-graph-can).

[Run the tests an edit needs](test-an-edit.md) puts that selection inside each of the
[supported frameworks](supported-frameworks.md#leave-out-the-tests-a-change-did-not-reach), or prints it with `variance select`.

Suppose one changed component reaches **two subjects in a 300-subject suite**.
Selection observes those two when the evidence supports that decision. Every
doubt but one widens the run, and the report explains each. A suite you do not yet
trust that far [declares a coarser precision](#how-precisely-a-suite-selects).

Selection reads the record across tests. [Distill](distill.md) reads the same
evidence inside one test, looking for work its promise does not need.

[How the test-to-code map stays small](how-selection-scales.md) explains why
that relation can remain practical at monorepo scale without being materialised
as one stored pair per test and region.

For rendered subjects, selection joins possibility to observation. A
[source graph](#the-expensive-row-and-what-retires-it) shows which components
the changed files can reach. A stored baseline records what the subject
**actually rendered**. A subject can be skipped only when both agree that the
change did not reach it.

Other products make different, useful choices. Chromatic's TurboSnap traces a
change through the bundler's dependency graph and tests the stories it reaches.
Percy and Argos leave selection and sharding with the team. The
[product comparison](compare-visual-review.md) explains those operating models in context.

A change still has to travel from a file to a component, and for that there is
[an optional file graph](#the-expensive-row-and-what-retires-it) read from the
source itself — a scan, not a build. It answers only that half: a subject is
skipped when its own baseline records none of the components the change reached,
and never on the graph alone.

The graph is a parse of the repository. The component list is written beside the
approved image by the capture that was already reading it, and what that capture
needs is a name on each element: React puts it on the fiber and costs you
nothing, and every other framework needs a build step that stamps it, which is
the same step [attribution](composition.md) needs anyway.

For a route that list is the only link there is. A URL does not identify what
renders at it, so a change travels from a file to a page by way of the page
having been seen rendering that component — and the answer is exactly as current
as the last render you approved.

```bash
variance run --since origin/main
```

```json
{ "source": { "dirs": ["src"] } }
```

The file list is taken from the **merge base** of `origin/main` and `HEAD` to
the working tree, uncommitted edits included. Against the tip of `origin/main`,
a branch that is behind it would report every file anybody else merged as
changed here, and the selection would widen to the whole suite without a useful
explanation. The hunks the [execution index](execution-record.md) reads are taken from the commit
the index was recorded at, when it names one: its line ranges are in that
commit's coordinates, and a diff from anywhere else lands on lines it never
numbered.

A recording is made by *running* the suite, so the text its line numbers were
cut from is whatever was on disk at that moment, while the position written on
it is `git rev-parse HEAD`. Those agree on a clean tree and nowhere else, so
the run that records over an edit also keeps the text of every module git calls
dirty, in [the cache](cache.md), named by its hash. Each changed module is hashed
against the text it stands at in the commit the index names, and one whose two
do not agree is read from the text that run kept instead: the change is the
diff from what the tests ran over to what is on disk now. A module whose
recorded text was not kept — edited again while the suite ran, or the cache
cleared since — is charged **whole**, every subject that ever covered it, and
named in the run's notes; the next run that loads it records it again.

```mermaid
sequenceDiagram
  accTitle: Who answers each step of variance run --since
  participant R as variance run --since
  participant G as git
  participant P as parser
  participant F as file graph
  participant X as execution record
  R->>G: diff from the merge base
  G-->>R: changed hunks, and each file's text at the recorded commit
  R->>P: both texts of each changed file
  P-->>R: none, bodies, values or load
  R->>F: who reads a changed value, and who imports a file with no row
  F-->>R: the nearest measured files
  R->>X: the regions and files those answers charge
  X-->>R: the tests that entered them
  Note over R,X: every other test the record observed whole is skipped
```

Each party answers the question it owns. Git answers what changed, the parser
what the change does, the graph who uses it, and the record which tests ran
there. When one of them cannot answer, the run falls back to a coarser
answer, such as the changed lines instead of the edit, and names the file.
A system that already knows what changed can skip git and [ask one
stage](#ask-one-stage-without-a-diff) directly.

## What a CI checkout needs

Selection reads three things from git, and a checkout of one commit can answer
none of them:

- **The merge base** of `HEAD` and your mainline. `variance run --since <ref>`
  diffs from it.
- **The commit the record was made at.** `variance select` diffs from it,
  because the record's line ranges are numbered in that commit's text. A record
  published from the mainline can be any number of commits behind your branch
  point.
- **How many commits apart those two are.**
  [Looking up a published record](sharing.md#looking-up-mainlines-record)
  counts them, and the count decides whether the record is usable.

When git cannot list the diff, the run stops with an error instead of
narrowing, because an unreadable diff and an empty one look the same and an
empty one skips every test.

**Fetch every commit, and no trees.** On GitHub Actions:

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0
    filter: tree:0
```

With plain git, that is `git clone --filter=tree:0 <url>`. The clone has the
full commit graph, so the merge base and the count are exact, and it has the
trees and files of the commit it checked out. Git fetches the other trees and
files on the first command that reads them: a diff requests everything it reads
in one request. A checkout of a material-ui pull request, measured from one
laptop:

| What the checkout fetches | Time | `.git` |
| --- | --- | --- |
| every commit, tree and file | 42.6 s | 762 MB |
| every commit and tree, no files (`filter: blob:none`) | 22.5 s | 297 MB |
| every commit, no trees (`filter: tree:0`) | 20.0 s | 252 MB |
| the latest commit only (the default `fetch-depth: 1`) | 14.7 s | 231 MB |

On Kibana, whose full history is 17.7 GB, the `tree:0` checkout takes 79 s and
596 MB, and a depth-1 checkout with `blob:none` takes 97 s and 489 MB.

**The clone keeps its credential.** Every tree git fetches later uses the
remote's credential, so in a private repository leave `persist-credentials` at
its default. The job's code can then read the token, so give that job a token
that can only read, such as `permissions: contents: read`.

**On a pull request, two commits are enough for `run --since`.** The
`pull_request` event checks out the merge of your branch into its base branch,
and that commit's first parent is the base branch's tip. With `fetch-depth: 2`,
`variance run --since HEAD^1` diffs exactly your branch's changes. On Kibana
that checkout fetches 8 MB in 3.2 s. It has no merge base and no record's
commit, so it cannot use a published record.

A fixed depth is never safe, because both commits change while the pull request
is open: the mainline gains commits, and every publish names a new record. The
other ways to fetch less give a wrong answer or cost more:

- **A depth computed from the compare API** finds the merge base, but a shallow
  clone counts only the commits it has: 109 where the history has 133 on
  material-ui, 415 where it has 698 on Kibana.
- **`--shallow-since` the merge base's date** cuts commits from a branch that
  merged its mainline in, and the merge base is lost.
- **Deepening until the merge base appears** is correct only when it also
  checks that no shallow cut hides a newer common ancestor. On Kibana it took 4
  to 13 fetches and 13 to 62 s.

### Stacked pull requests

A stacked pull request merges into another pull request's branch instead of the
mainline. It runs the tests that its own change needs, and leaves the rest to the
pull requests below.

The job needs two things:

- **The checkout with `fetch-depth: 0` and `filter: tree:0`**, shown above. It also
  brings the base branch.
- **The mainline's record**, which `select` reads as in
  [any other pull request](sharing.md#a-suite-your-checkout-has-not-recorded).
  The branches between need none: `select` never reads another branch's record.
  Without the mainline's, it runs
  [the test files that import a changed file](selection-safety.md#before-the-first-recorded-run).

For test files, the command is the same as in any other pull request:

```bash
variance select --suite unit --since origin/main
```

Keep `origin/main` there. `--since` only says where to diff from when the record
does not name its commit. `select` takes your base branch from `GITHUB_BASE_REF`,
which GitHub Actions sets, and your own change starts at the merge base with that
branch. The output counts the tests it left, and names the range of the base
branch's commits that needed them:

```text
12 test files are left to the base branch `settings-form`, whose commits from 3f1c9a2be041 to 8d04b7e6c512 selected them: as recorded, they reach nothing this checkout changed since then
```

The base branch needs a run of its own. Commits pushed straight to a branch that
has no pull request and no run, such as a long-lived release branch, are left to
that branch, and nothing tests them there.

If the base branch is not in the checkout, `select` cannot tell its changes from
yours. It then runs the tests of the whole stack and names the branch to fetch.

[Visual review](path-visual-review.md) has its own command. `variance run` diffs from
the ref you give it, so give it the base branch: `variance run --since "origin/$GITHUB_BASE_REF"`.

## A pull request's next push

Each push to a pull request is a fresh CI machine, and measured from the
mainline's record it reruns the whole change, so a one-line fix runs as much
as the push before it. Your laptop does not: it keeps the record its last run
wrote, and a selection compares each test from the text it last ran over: the
commit it ran at, with the edits you had not committed. A run that did not
record those edits, such as one an older version recorded, is compared from its
commit. [An edit you undid](selection-safety.md) since is then missed. `variance
select` names the test files that could miss it.
Carry that record from push to push and CI does the same. The next push runs
what changed since the last push ran, and every test file that push did not
finish green: a failed one, and one the run never reached.

`variance carry keep` copies the record a push wrote into a directory that
`carry save` names, and the host cache saves it under a key only that pull
request restores, red or green, with the commits it names that no remote
holds. On the next push `variance carry take` reads those commits and lays the
record over the mainline's, re-based on any mainline record published since,
and writes those bytes back to the directory; a suite whose commits cannot be
had reads the mainline's record instead, as a first push does. Each other job
of the run takes the directory the first one handed on, so it reads the same
record, and stops when it cannot take what that one took:

```bash
variance carry keep                     # after the tests, red or green
variance carry take                     # next push, before the tests
variance carry take "$RUNNER_TEMP/carried"   # another job, over the handed-on directory
variance carry take "$RUNNER_TEMP/carried" --as-base   # a shard, which selects from it and records only what it runs
```

[What the next job reads](cli-reference.md#what-the-next-job-reads)
has the cache and artifact steps around them.

The carried record decides what runs, never what your change is compared
with. `take` prints the path of the mainline's cases: the record it set aside,
or the share's. `variance review --against` that path compares your change's
cases with the mainline's, not with the last push's.

## A pull request in the merge queue

A merge queue tests a pull request again on top of the mainline it will land
on. Both sides already passed: the pull request at its tested commit, the
mainline at its tip. A test file only one side's change reaches ran on that
side's tree with the other side's change out of its reach, so the queue need
not run it again. A test file both sides reach is where the two changes meet,
and it runs:

```bash
variance select --since origin/main --ran-at "$PR_HEAD_SHA"   # the pull request's last commit, whose checks passed
```

```text
one pull request, tested at 3f2a9c1e0b7d, meets the mainline at 8e41d07a5c22, so 2 test files only one side reaches are skipped
test/cart.test.ts: only the pull request reaches it; `--ran-at` names its tree 3f2a9c1e0b7d as tested
test/total.test.ts: only the mainline reaches it; `--since` names its tree 8e41d07a5c22 as tested
```

Nothing checks that either run passed: the skip rests on your word. A red
mainline did not pass, so leave `--ran-at` out until it does. `--ran-at`
must name the commit whose run of the suite passed, and `--since` the mainline
commit the queue merges onto, whose run passed too — never the base of a queue
that stacks one group on another, which no run tested.

A side reaches a test through the record's lines, and through the imports HEAD
holds, since the record predates the pull request's own. A lockfile or
`package.json` change on either side runs every test it reaches, whatever the
other side did. When the two sides reach no test in common, no test file runs,
and the report says so.

The pull request's check ran merged with the mainline of its day, which may
have held a change the mainline has since taken back, so the net change since
the merge base no longer shows it. A file two or more mainline commits changed
since the merge base is therefore read as it stood after each of them too, and
the tests its lines or packages there reach count as the mainline's.

A pull request already up to date with the mainline merges nothing new: the
merge's tree is the tested commit's tree. When HEAD's clean tree is the tree
`--ran-at` names, every test file is skipped, and the note names
the commit that ran them:

```text
`--ran-at 3f2a9c1e0b7d` skips every test file: HEAD's tree is the tree 3f2a9c1e0b7d ran its selection on
```

Otherwise the narrowing holds only for a group of one: HEAD's tree must be exactly the
clean merge of the tested commit onto `--since`, by a merge commit or a squash,
from one merge base, with nothing changed or added on top of it. Anything else
— a group of two, a pull request pushed past its tested commit, a merge
resolved by hand, a criss-cross history, a working tree that differs from HEAD,
untracked files included — selects as without `--ran-at`. So does a side whose
change alone selects the whole suite, touches a file the record holds nothing
about or cannot place, such as a runner config no `before` names, or reaches a
file whose imports HEAD's graph cannot all read, such as a name built at run
time or a module the other side deleted; and so does a git or a record that
cannot answer, or a [source index](source-index.md) that cannot be brought up
to HEAD, whose graph may lack the import where the two sides meet. So does a
side that changes a file the merge holds under another path, because the
other side renamed it. A note names the reason. When
the selection without `--ran-at` reads no record, or already runs every test
file, `--ran-at` does nothing, and a note says so. These are among the
[places selection widens](#where-selection-widens).

A queue that runs its tests through a runner's seam —
[Vitest's](../packages/sense/README.md#let-the-runner-skip-them),
[Jest's](../packages/sense/README.md#cut-a-jest-run-down-to-a-diff) or
[Playwright's](../packages/playwright-test/README.md#leave-out-the-specs-a-change-did-not-reach) —
names the tested commit beside the base, and `variance shards` takes the same flag, so the plan counts the shards
the narrowed selection needs, none when every file is skipped:

```bash
VARIANCE_AUTHORITY_SINCE="$BASE_SHA" VARIANCE_AUTHORITY_RAN_AT="$PR_HEAD_SHA" npx vitest run
variance shards --since "$BASE_SHA" --ran-at "$PR_HEAD_SHA" --collected collected.txt
```

The same two variables go in front of any runner that
[reads them itself](supported-frameworks.md#leave-out-the-tests-a-change-did-not-reach).

In a [sharded queue](sharding.md#start-only-what-the-change-needs), every
shard uses the selection the planner priced, even when a shard's checkout
cannot read the tested commit.

`VARIANCE_AUTHORITY_RAN_AT` beside an empty `VARIANCE_AUTHORITY_SINCE` is
refused, as `--ran-at` is without `--since`: the base must be the commit the
queue merged onto.

A file a test reads at run time without importing it, such as a fixture or a
snapshot, reaches only the tests a
[`/// <depends>`](#where-sourcedirs-starts-the-answer) names. Undeclared, a
change to it on one side reaches no test, and `--ran-at` skips what the other
side reaches, as the selection without it does.

## What a change to a module's top level runs

A line at a module's top level sits in no function, so by its lines alone it is
charged to the module: every subject that loaded the file. Most edits up there
run nothing new. A comment, a type or a new function does not change what the
module does as it loads, and a changed constant changes only the code that
reads it.

So each changed file is read from both of its texts, the recorded one and the
one your diff makes of it, and charged by what the edit does. A changed value is
charged where it is read, not where it is loaded:

```mermaid
flowchart LR
  accTitle: A changed value selects the tests that entered a function reading it
  change["limits.ts<br/>LIMIT = 10 → 20"]
  clamp["clamp() in limits.ts<br/>reads LIMIT"]
  onChange["onChange() in slider.ts<br/>reads LIMIT"]
  render["render() in slider.ts<br/>reads no LIMIT"]
  drag["slider.test.ts<br/>selected"]
  snap["snapshot.test.ts<br/>skipped"]

  change --> clamp
  change -->|"one import away"| onChange
  clamp -->|"entered by"| drag
  onChange -->|"entered by"| drag
  render -->|"entered by"| snap

  classDef quiet fill:none,stroke-dasharray:4 3;
  class render,snap quiet;
```

`snapshot.test.ts` loaded `slider.ts` and rendered it, and it still is not
selected: nothing it ran reads `LIMIT`.

| The edit | What it selects |
|---|---|
| A comment that sets no JSX pragma, a type outside a decorated class, formatting | Nothing |
| A new function | Nothing, until a change calls it |
| A function body | The subjects that entered the changed regions |
| A top-level value, such as `LIMIT = 10` becoming `20` | Every subject that entered code reading `LIMIT`, in the file or in a file that imports it. A call the module makes as it loads is such code, so a value passed to one reaches every subject that loaded the file |
| Anything that runs as the module loads, a JSX pragma such as `@jsxImportSource`, which decides what every element compiles to, and a type in a decorated class, which `emitDecoratorMetadata` writes into the class as it is defined | Every subject that loaded the file |

A read is followed one file deep, through each file that imports the value, and
further only through a re-export. A file that imports the module as a namespace
and hands it on whole is charged whole, because no name follows the value from
there.

A change travels by use. A new module selects nothing until something calls it,
and an import you add to a file charges the functions in that file that use the
imported names, not every subject that loads the file. A name you re-export,
with `export { Button } from './button'` or `export * as icons from './icons'`,
is charged to the code that reads that name through the file. `export * from`
lists no names, so adding or removing one selects every subject that loaded the
file. This assumes that loading a module only declares what it exports. When
loading it does more, say so where your bundler already looks: the `sideEffects`
field of the module's `package.json`. A file that field declares, by `true` or
by a matching pattern, is charged to every subject that loaded it. An import or
a re-export you add or remove is charged to every subject that loaded the
importer when it starts or stops loading a declared file, directly or through
what that file imports, that the importer did not already load. A selection
from a [journey file](cli-reference.md#selecting-from-a-journey-file) charges a
moved value, and a change to what loading does, by the changed lines alone. A test that
loaded a changed file through no import the file graph holds is named, not
selected: the edge the graph is missing is the thing to fix. The run prints a
line per changed file saying how it was read, or why it could not be — a diff
that does not apply to the recorded text, a text that does not parse — and a
file that could not be read is charged by its lines.

## Where selection widens

Selection is deliberately conservative because the two possible mistakes have
very different costs:

- A subject observed when it need not have been costs a collection.
- **A subject *skipped* when it should have been observed produces a green run
  over an unwatched surface.** It does so silently, because that subject is not
  in the report to be missing from.

So every uncertainty but one resolves toward observing:

| Situation | What happens |
|---|---|
| The subject has no baseline | Observed. It is new; nothing is known about it |
| Its baseline records no component list | Observed. Absent is *unknown*, never *renders nothing* |
| A changed file under `source.dirs` declares no component | **The whole suite runs.** A stylesheet, a token file or a shared helper repaints subjects without naming itself in any of them. This is the row [a file graph retires](#the-expensive-row-and-what-retires-it) |
| The diff reaches components and **no baseline records any of them** | Narrowed, and **named**: the run prints what it reached and could not match. The one row that does not resolve toward observing, and the one [`source.unrendered` controls](#a-change-nothing-has-been-seen-rendering) |
| The diff touched nothing under `source.dirs` | The whole suite runs, and prints that it did |
| The index was recorded over a dirty tree | Each module whose recorded text is not the text at the index's own commit is charged whole, and named. Its line numbers are coordinates in a text that is not this one |
| `git` could not list the diff | The run refuses. An empty diff read as "nothing changed" would narrow to nothing and report success |
| `--since` with no `source.dirs` | The run refuses, for the same reason |

The last three produce an explicit warning or stop. A run that stays whole
without printing that it did looks exactly like a selector that found nothing
affected, although those facts require different next steps.

These rows read the baselines and the file graph; the execution record's own
doubts are in [what a skipped test promises](selection-safety.md). When the suite also keeps an
[execution record](execution-record.md), the record reads the same diff next and
removes every subject it recorded whole that the diff did not reach, the
subjects the two whole-suite rows kept included. It also keeps every subject it
recorded entering the changed lines, including one whose baseline names none of
the components the change reached, so the run prints the subjects it kept that
way. A changed module it has no row for, such as a new file, is read as a module
with a row is, with every export counted as changed: the subjects that entered a
function reading one of them are selected. A path that reading cannot answer,
such as a stylesheet, a module whose loading does something, a module that
exports no name it can follow, such as one that assigns `module.exports`, or a
text that does not parse, is answered by the measured files that import it, and
one nothing measured imports keeps no subject in the run. A suite that declares
[`"relations":
false`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared) does
not consult the graph for imports: a file its record did not measure keeps only
the subjects [a `/// <depends>` line](#where-sourcedirs-starts-the-answer) leads
to, and the run names it declined. A suite can also list globs
under
[`ignore`](changes-before-and-beyond.md#what-a-suite-ignores),
such as a unit suite's stylesheets and images. A changed file that matches
selects only the tests behind a `/// <depends>` on it, or every test recorded
when it is a precondition, and the run lists it as ignored. A change to a file
named in
[`before`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
runs the whole suite whatever the record holds.

## How precisely a suite selects

By default a test is skipped unless it entered the code a changed line is in.
You may not trust that on the first day: a skipped test is a cost you cannot
see. So a suite declares its `precision`, and each step trusts the record a
little more. The coarse steps read what a test imports, through the file graph;
the fine steps read what it loaded and entered, from the record.

Each finer step drops the tests that went less far into the changed code. Take
one changed line inside `Query.fetch` in `query.ts`, and five test files:

```mermaid
flowchart LR
  all["5 test files"] --> file["file, symbol, file-use<br/>run the 4 that imported and loaded query.ts"]
  file --> fn["function-use<br/>runs the 2 that entered Query.fetch"]
  fn --> region["region-use, the default<br/>runs the 1 that entered<br/>the changed line's region"]
  all -.-> d0["1 never imported query.ts"]
  file -.-> d1["2 never entered Query.fetch:<br/>one imports the package index,<br/>one calls Query.setData"]
  fn -.-> d2["1 called fetch<br/>and took the other branch"]
  classDef chosen fill:#ff4a19,stroke:#ff4a19,color:#181b1d
  classDef dropped stroke:#756d67,color:#8f8580
  class region chosen
  class d0,d1,d2 dropped
```

Before the suite has a record, every step answers as `file` does: a test file
runs when it imports a changed file. [Before the first recorded
run](selection-safety.md#before-the-first-recorded-run) shows the output.

A suite declares its step in the configuration:

```json
{ "suites": { "unit": { "kind": "unit", "precision": "file" } } }
```

Each step runs a test on its own evidence, answers fully from a record at
least as fine as that evidence, and rests on its own assumption:

| `precision` | A test runs when | The `mode` to record | What it assumes |
|---|---|---|---|
| `file` | it imports a changed file, directly or through other files, or it loaded one | any `mode` | nothing the record has to see: the import graph finds every test that imports the change |
| `symbol` | it imports an export whose behaviour the change altered, directly or through other files, or it loaded a changed file | any `mode` | the graph tells which exports a change altered |
| `file-use` | it loaded a changed file | `loads` or finer | nothing more than `file` where every static import loads, as under Jest and Vitest; it runs fewer only where a module [loads where it is used](#from-file-to-file-use-load-a-module-where-it-is-used) |
| `function-use` | it entered the function a changed line is in | `entries` or finer | every test file that needs a module evaluates it in [a module graph of its own](#a-record-needs-a-module-graph-per-test-file), every runner project the suite runs loads the probes, and cases run one at a time unless `continuations` is on |
| `region-use`, the default | it entered the region a changed line is in | `presence` | the same |

A changed value runs the tests that read it, as [a change to a module's top
level](#what-a-change-to-a-modules-top-level-runs) describes. `region-use`
runs the tests that entered the region reading it. `function-use` widens each
region to the function that holds it, so it runs every test that entered a
function reading the value, at any line of that function. At both steps a
change that runs as the module loads runs every test that loaded the file.

Choose the step by where your suite comes from and how much of the record you
trust:

- **Start at `file`** if your suite comes from a graph selector such as `nx
  affected`. It runs every test that imports a changed file.
- **Declare `file-use`** to run what `file` runs, read from the record: where
  Jest or Vitest loads every static import, the two run the same tests. It runs
  fewer only once your modules load where they are used, and then it runs only
  the tests that loaded them.
- **Declare `region-use` once every project the suite runs records regions**,
  as [below](#record-as-finely-as-you-select).

In [TanStack
Query](selection-tanstack-query.md#two-lines-at-each-precision), a one-line
edit to `query.ts` runs this many of its 188 test files at each step, next to
running them all, with the default, `region-use`, last:

```mermaid
---
config:
  xyChart:
    height: 250
---
xychart-beta horizontal
  accTitle: Test files one edit to query.ts runs in TanStack Query, at each precision
  x-axis ["every test file", "file", "symbol", "file-use", "function-use", "region-use"]
  y-axis "test files, of 188" 0 --> 188
  bar [0, 0, 0, 0, 0, 9]
  bar [0, 149, 149, 149, 83, 0]
  bar [188, 0, 0, 0, 0, 0]
  bar [0, 0, 0, 0, 0, 0]
```

`file`, `symbol` and `file-use` tie here because Vitest loads every module a
test file imports. [From `file` to
`file-use`](#from-file-to-file-use-load-a-module-where-it-is-used) says how to
split them, and [from `file-use` to
`region-use`](#from-file-use-to-region-use-read-inside-the-file) what the finer
steps read.

### Record as finely as you select

`precision` is how much of the record a suite trusts. The recording's `mode` is
how much the record holds, and it sets what the run pays. A step finer than the
record answers with what the record has: on a `loads` record, `region-use` runs
what `file-use` runs, and on an `entries` record, what `function-use` runs. So
choose the two together, and record at the step you declare. `precision` is
the suite's, in the configuration above; `mode` is an option of the
`withTestSelection` you already wrap the runner in, under Vitest, Jest and
Rstest alike:

```ts
export default withTestSelection(defineConfig({ test: {} }), { mode: 'loads' });
```

| `mode` | What each module gets | The record holds | The finest step it answers | Added to a 12.5 s suite, TanStack Query |
|---|---|---|---|---|
| `loads` | one line after its text; nothing is parsed | the modules each test file loaded, and no cases | `file-use` | 5% |
| `entries` | a probe at the module and at each function body | the functions each case entered | `function-use` | 15% |
| `presence`, the default | a probe in every region: function body, branch arm, loop body, handler | the regions each case entered | `region-use` | 16% |

The last column is a short suite. On a suite of about three minutes, `presence`
adds 6.5%. Almost all of what a mode adds is transform and writing the record,
and on this short jsdom suite the transform is most of it; inside the tests no
mode costs anything measurable across a suite. Classic coverage adds 34% to the same short
run. The long suite, the short ones, the method and classic
coverage beside them are in
[what recording costs](#what-recording-costs-while-the-suite-runs).

Four more options decide what a case carries besides its regions, and where the
probes go:

| option | default | what it changes |
|---|---|---|
| `cadence` | on | each region's record names the line of the test statement that first reached it, which says what each statement of a test added; the transform puts a call before every test statement, and its cost stays inside the run's own spread |
| `continuations` | off | a case keeps the work it started after it returns, for a suite whose work outlives its cases or that runs them concurrently |
| `placement` | `'after-transforms'` | `'before-transforms'` probes each file as read, ahead of your transforms: one parse and no source map, for a run whose transforms only strip types or JSX |
| `unprobed` | none | the modules you name, such as one whose functions a test hands to `page.evaluate`, run with the `loads` line and no probe inside a finer recording, so a change to one selects every test that loaded it, as at `file-use`. Jest takes globs, Vitest and Rstest a predicate |

To leave out one loop and not a whole module, use
[a comment in the code](#leave-a-hot-loop-out).

A `loads` record has no cases, so `cadence`, `continuations` and stories do not
apply to it. Each `mode` records under its own probes, so when you change it the
next run replaces the record in [your cache](cache.md) and says so in one line.
A run fails rather than lay itself over a `coverageFile` made under another
`mode`: give it a new one, or delete the old record. Each option and its edges are in
[Sense](../packages/sense/README.md#options-on-the-vitest-seam).

### A record needs a module graph per test file

The record learns that a test used a module by watching the module run, and a
module runs its top level once per module graph. So `function-use` and
`region-use` rest on each test file getting a graph of its own: every file that needs a module then
evaluates it, and the record charges the module to that file. A graph shared by
several test files breaks that.

A graph per test file is the default of every runner Sense wraps:

| Runner | Its default | What shares a graph across test files |
|---|---|---|
| Vitest | `isolate: true`, in Node and in browser mode | `isolate: false`, or `--no-isolate` |
| Rstest | `isolate: true` | `isolate: false` |
| Jest | a module registry per test file | nothing in its configuration |

Under a shared graph, the second file to need a module finds it already
evaluated. When that file only reads a value the module computed, nothing in
the module runs for it:

```mermaid
flowchart TB
  subgraph own["a graph per test file: both files are seen"]
    direction LR
    a1["a.test.ts"] -->|evaluates| c1["limits.ts"]
    b1["b.test.ts"] -->|evaluates| c2["limits.ts"]
  end
  subgraph shared["one graph for both files: b.test.ts is not seen"]
    direction LR
    a2["a.test.ts"] -->|evaluates| c3["limits.ts"]
    b2["b.test.ts"] -.->|reads the cached value| c3
  end
  own ~~~ shared
  classDef unseen stroke:#756d67,color:#8f8580
  class b2 unseen
```

What the record then holds depends on its `mode`:

- **`loads`** charges each file with every module the graph already held, so
  no test is missed, but a file that imports little runs for changes it never
  used, and which files those are depends on the order the runner chose.
- **`entries` and `presence`** still charge each case with every function and
  region it entered. One kind of file goes unseen: a file that only reads a
  value another file's evaluation left, such as `b.test.ts` above reading a
  constant from `limits.ts`. A change to `limits.ts` runs `a.test.ts` and skips
  `b.test.ts`. A memoized result shared across files is the same gap inside a
  function, as [a result a cache returned](#a-result-a-cache-returned) shows.

How each mode records a shared graph is in
[Sense](../packages/sense/README.md#options-on-the-vitest-seam).
So a shared graph costs a `loads` record precision and a finer record
soundness. `file` and `symbol` read the import graph, which watches nothing
run, so they find every test that imports a change whatever graph the runner
shares. If your suite shares a graph across test files and records `entries` or
`presence`, declare `symbol`, or give each file its own graph again.

A page reused between subjects shares one graph the same way: Playwright gives
each test a new page unless you keep one, and the [Storybook
collector](cases.md#built-or-served-storybook) shows every story in one
preview. The page record leans the other way: whatever runs while a module
evaluates is charged to every subject on the page, so a change to a module's
top level runs every subject the page showed, and none is skipped.

### From `file` to `file-use`: load a module where it is used

`file` is the step for a suite that comes from a graph selector such as `nx
affected`: it runs what the graph runs, and adds what the record saw load.
`file-use` drops the graph and keeps what coverage says. The two differ only
where a test imports a file without loading it, and a runner such as Vitest or
Jest loads every static import. A module loads where it is used through an
inline or lazy `require` or a dynamic `import()`. Loading is not using:
[distill](../packages/distill/README.md) separates the files a test loaded from
the ones it ran a function in. On most codebases the two steps run the same
tests, and the size of both answers depends on your imports, not on the
selector. A module that an index file re-exports is loaded by every test that
imports the index, and `file-use` counts each of those tests as a user of it.
`symbol` narrows `file` to the exports a change altered, but a test that loaded
the file still runs, so it ties with `file` wherever imports load.

In [TanStack
Query](selection-tanstack-query.md#what-the-index-costs-file-use), `query-core`'s
index re-exports `hydration.ts`. The last bar is the test files that call a
function in it, about what `file-use` would run if the module loaded only where
it is called:

```mermaid
---
config:
  xyChart:
    height: 200
---
xychart-beta horizontal
  accTitle: Test files that load hydration.ts in TanStack Query, and the ones that call a function in it
  x-axis ["every test file", "file", "file-use", "file-use, loaded where used"]
  y-axis "test files, of 188" 0 --> 188
  bar [0, 0, 0, 21]
  bar [0, 149, 149, 0]
  bar [188, 0, 0, 0]
  bar [0, 0, 0, 0]
```

Load the module at its first use instead. Under Jest, a lazy `require` does it:
a `require` inside the function that needs the module, or Babel's CommonJS
transform with its `lazy` option, evaluates the module when the code first
reads it. A test that loaded the module is then a test that used it, and an
edit to the module runs those tests and no others. The change saves twice: a
test that does not use the module stops paying to evaluate it, and an edit to
the module stops selecting that test.

Under Vitest, Vite's module runner evaluates every module asynchronously, so a
load at first use returns a Promise and a synchronous export cannot keep its
signature. The runner also compiles TC39's `import defer` to an ordinary
import, which evaluates at load. There, import past the index instead: from the
module itself inside its own package, or from an entry the package declares.

[Distill](distill.md) lists where to start. For every test file, it names each
module the file loaded and no case of it ran, under the import that loaded it.
On [TanStack Query](selection-tanstack-query.md#what-the-index-costs-file-use),
47% of the lines its unit tests load are in such modules, and the heaviest of
them come through one index file. Atlassian reports the same effect from
removing barrel files in Jira: unit tests selected per change fell from about
1,600 to 200 (*How We Achieved 75% Faster Builds by Removing Barrel Files*).

### From `file-use` to `region-use`: read inside the file

`function-use` and `region-use` read inside a changed file, so they run fewer
tests from the first run wherever a module is loaded widely and used narrowly, without the
import work above. That work is still what makes `file-use`, the step that
rests on the least, run fewer tests, as the [chart
above](#how-precisely-a-suite-selects) shows on TanStack Query. They read the
regions the instrumentation recorded, so they are as exact as that instrumentation: every
project the suite runs has to load it, as
[TanStack Query's setup](selection-tanstack-query.md#what-it-took-to-fit)
shows.

### What every step reads

Every step reads the same record and the same file graph; a step changes what
is read, not what is recorded. What is recorded is the recording's own setting,
[above](#record-as-finely-as-you-select). The graph and the record miss
different tests: the graph takes loading a module to
declare its exports and nothing more, which the `sideEffects` field overrides,
and a runner config can load a file that no import names. So `file` and
`symbol` add what the graph reaches to what `file-use` runs, rather than
replace it, and each step runs every test a finer step runs: a finer step only
drops tests, and a coarser one never skips one the finer step would run. At
`file`, `symbol` and `file-use` a changed file counts whatever the edit was, a
comment included.

A suite that declares [`"relations":
false`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
declines the graph, so it cannot declare `file` or `symbol`, and the config is
refused. To see what each step would select for your change, run `variance
select` once per step, as [TanStack
Query](selection-tanstack-query.md#two-lines-at-each-precision) does for two
lines.

A [journey](journeys.md) file you hand to `variance select --execution` is read
by its regions, whatever the suite declares: naming the file asks for that
reading.

## Ask one stage without a diff

`variance run --since` asks git for the diff, then runs every stage of
selection on it in a fixed order: it traces what an install moved and what
the harness rests on, sets aside the files the suite ignores,
routes each file to the record or the graph, charges the regions the changed
lines fall in, reads the preconditions, and walks the importers of a file the
record never measured. If your system already knows which files moved, you can
call one of those stages yourself from the JavaScript API, passing the files
and lines as values. You can ask which tests loaded a list of paths, which
tests entered a range you made up at `function-use`, or which tests a file
the record never measured reaches through its importers. Reading what an
edit does, which the parser answers, needs both texts of the file: pass the
text at the recorded commit as `sourceAt`, and the hunks that move it. Lines
with no hunks are charged as given. No stage reads git, and none reads
the checkout unless you pass `root`,
so the refusals [above](#where-selection-widens) do not apply, and a
simulation needs no checkout. [Sense](../packages/sense/README.md#ask-one-stage-alone)
lists every stage and what it answers.

## What a skipped subject looks like

It is in the report, with the sentence that skipped it:

```
[not observed] story:checkout--summary
not affected by the diff against origin/main: none of its 4 components touched
```

That is the same `excluded` state a shard filter produces, and it behaves the
same way: it does not gate, and `variance report` over several shards
[promotes a subject every shard excluded to `failed`](cli-reference.md#sharding-report-takes-more-than-one-file)
— because the combined report needs to distinguish a deliberately excluded
subject from one no shard observed.

## Where `source.dirs` starts the answer

`source.dirs` names where component discovery and source traversal begin. With
`source.relations: true`, it is a starting point rather than a graph boundary:
an import from `src/` into `design/button.css` brings that stylesheet and the
files it reaches into the graph, so a later diff can be followed through them.

The directories remain a **declaration about scope** where no graph edge brings
a file in. A changed file inside them that the scan did not read is a gap and
forces a whole run. A changed file outside them is ignored when another in-scope
change gives selection an answer; when the whole diff is outside the graph or
the declared directories, the run is whole because the diff names no changed
component. That is why `README.md` beside a component edit does
not widen the run, while a diff containing only `README.md` does unless an
execution record is kept.

A file your code reads without importing it has no edge: a schema a mock server
loads with `readFileSync`, or a fixture read by path. Name it in the module that
reads it:

```ts
/// <depends path="./schema.graphql" />
```

The line can sit anywhere in the file, and the path is relative to the file.
TypeScript and your runtime read it as a comment. The scan reads it as a
`depends` edge, so a change to `schema.graphql` reaches every test that loads
the module. A directive with no `path` is reported as a gap in that file. A suite
with `"relations": false` follows the edge to the tests that ran the module holding
the line, and no further; if no test ran that module, name the file in `before`. A
file the suite's `ignore` matches keeps the edge, but `before` does not move it:
take it out of `ignore` first.

A test that runs a program in another process names the program's entry the same
way, because the record sees only the process the test runs in:

```ts
/// <depends path="../src/bin.ts" />
```

The declaration covers what the named file loads, at any depth, whatever the
record holds about those files: a change to a module `bin.ts` imports selects the
test as surely as a change to `bin.ts` does. Without the line,
[such a change skips the test](selection-safety.md#what-no-record-shows).

## A change nothing has been seen rendering

`RootLayout` renders every page in the app and appears in no client fiber tree,
because it is a server component. No baseline records it, and a change to the
global stylesheet reaches exactly that one name:

```
globals.css ← layout.tsx ← RootLayout
```

Every subject records none of it, so every subject is ruled out — and that is two
facts wearing one shape:

- **nothing here watches that surface.** A `Button` no story renders is the
  ordinary reason to run nothing, and running nothing is the whole point of
  `--since`.
- **something here paints it without recording it.** A server component. Then the
  skip is a green run over a stylesheet that repainted every page.

Nothing in the selector separates them: both are components declared in files no
subject imports. An observation surface narrower than the source tree is the
ordinary state of a repository, not a defect to infer around — so the run narrows,
and **prints which components it could not match**:

```
`--since HEAD~1` ruled out every subject: it reaches 1 component no baseline
records (RootLayout), so either nothing here watches it or something here renders
it without recording it
```

The rule is the intersection and not the difference. One unrendered component
*beside one that is* rendered is what a real scan looks like — `const Comp =
asChild ? Slot : "button"` is a component to an index and to nothing else — and a
sentence on the difference would print under every run touching a file that
imports a component written that way.

```json
{ "source": { "dirs": ["src"], "relations": true, "unrendered": "whole" } }
```

`whole` is your statement that your subjects paint those components without
recording them, and the run observes everything when it reaches only them. A
server tree is always that, and for now so is anything outside the browser.

## The expensive row, and what retires it

`src/tokens.css` is the file every design system is most afraid of, and so is the
shared helper, the theme provider, the icon nobody thinks about. None of them
declares a component, so each one runs three hundred subjects to report the two
that changed.

The answer is two hops away, and the hops are written down in the source:

```
tokens.css ← button.css ← Button.tsx ← Button
```

```json
{ "source": { "dirs": ["src"], "relations": true } }
```

That reads what imports what — `import`, `export … from`, `import()`,
`require`, `@import`, `@use`, `@forward`, `url()`, CSS Modules' `composes … from`
— and changes the question from *what does this file declare* to **what reaches
this file**. It is off by default because it costs a scan of the source tree, and
because a graph is only worth selecting on if it is honest about its own holes.

Type-only requests stay in that graph, so source-oriented tools can follow them.
Runtime selection does not walk them by default: every compiler erases
`import type`, so a change connected only through a type edge reaches no
importer, test or rendered subject unless another runtime edge also connects it.

The same holds for an edit. Each changed JavaScript or TypeScript file is read
from both of its texts before anything is walked, the way the
[execution record reads it](#what-a-change-to-a-modules-top-level-runs), and a file whose edit
was a comment, a type outside a decorated class or formatting seeds nothing. It
reaches no component and does not force the whole suite, with a graph or
without one, and the run names it in the sentence under its answer. A file that
was added, deleted or does not parse is a change whatever the edit was.

The graph takes the text as written, and the text is wrong in one known way: a
test that calls `vi.mock('./api')` imports `./api` by the letter and runs none
of it. The scan reads those calls off test, story and setup files as it goes,
and the mocked module is taken out of the graph as seen from that file at every
level — the test is not selected by a change to the module it replaced, nor by
one to anything only that module reaches. A `source.taints` table declares the
same for what no reader can see, a framework's own import notation, in the other
direction as well: `+` rows for imports the text does not write.

It is built to over-include in exactly the same direction, and has three
refusals of its own:

| Situation | What happens |
|---|---|
| A changed file under `source.dirs` is not in the graph | The whole suite runs. The roots are your statement about where renders come from, so a file inside them the scan never read is a gap in the scan, not a file that affects nothing |
| The diff is entirely outside the graph | The whole suite runs. A CI config, a `tsconfig`, a build config: none of them is a node here, and every one of them can repaint the suite. A lockfile is the exception — it is [read rather than counted](changes-before-and-beyond.md#why-the-lockfile-is-read-and-not-diffed) |
| The files it did reach declare no component | The whole suite runs. That is also exactly what a changed file declaring a component the scan failed to recognise looks like |
| A file's own imports could not all be read — `import('./' + name)`, a `require` this could not read as a literal, a parse that did not finish | The edges it could read are walked. The one it could not is left to the [execution record](execution-record.md), which sees the module load whatever expression named it |
| A relative specifier resolves nowhere | The same: the specifier is recorded with the file's reason, and the edge is the record's to answer |
| A bare specifier resolves nowhere | It becomes an edge to a [package node](changes-before-and-beyond.md#what-a-bumped-package-reaches) under its bare name and does not widen the graph. Whether the package is installed here decides nothing about which files import it. If it names repository source through an alias or build plugin, configure that mapping or supply the package boundary through the project graph |

The graph walks what is written. A specifier built at runtime has no written
target, and seeding every such file on every diff would make the run as wide as
the codebase's least legible corner. Recorded coverage has no such blind spot:
a module that loads under a test is in that test's record however it was
named. The file's reason stays on its record, so the scan can list which files
hide an edge.

What the scan reads, and where it stops, is
[`packages/sense`](../packages/sense). The graph itself is data: fold the records
into it, walk it, query it. The traversals live in
[`core/relate`](../packages/core/README.md#entrypoints) and open nothing, so a repository
that already computes its own dependency graph can feed this from that instead.

## What `nx` and `turbo` compute that a scan cannot

A specifier scan stops at a package boundary when the package's `tsconfig` does
not name both `outDir` and `rootDir`, or emits no code. `@scope/design-system`
then resolves into **built output** that nobody edits — code a bundler writes
while the `tsconfig` emits none, or a `tsconfig` with no `rootDir` — and a diff
inside one package reaches nothing in the package that consumes it. A package
whose `tsconfig` names both and emits code is not this case: the scan reads its
build as its source ([Workspace packages](source.md#workspace-packages)).

Both tools compute that edge already, from the manifests, and every repository
that uses either has already configured it:

```json
{ "source": { "changes": { "tool": "turbo", "task": "build" } } }
```

Their answer is **more changed input, never a second opinion**. Every file under
an affected project is treated as though the diff named it, and selection
proceeds from there as it does from any other change; the two answers union, and
neither overrules the other. Taken as the selection instead, it would give up
most of what selection is for — a project is hundreds of subjects, and
a one-line change to a leaf component marks the whole package affected.

[TanStack Query](selection-tanstack-query.md) shows what that costs. The
repository runs `nx affected` on every pull request, so the graph there is not
hypothetical. A one-line change inside `query-core` marks the 24 packages that
depend on it, which is 168 of the 188 test files. Asked which tests covered
that line, the record answers 10. Across sixty commits, `nx affected` selects
3,464 test file runs and the record selects 775.

Nx is not wrong about any of it: every one of those 168 files sits in a package
that depends on the edited one. Only 149 of them load the edited module at all,
and a manifest does not record which of those ever ran the line.

`turbo` needs the `task` because its filter answers *what would run*, not
*what changed*; naming it is how you say which pipeline's inputs match what a
render depends on. `nx` answers about projects without that setting.

**A tool that fails stops the run.** An empty project list is a legitimate answer
meaning *this diff crosses no package boundary*, so a missing binary and a quiet
diff must not be able to produce the same value — one of them means every
consumer of the changed package is safe to skip, and the other means nothing at
all.

## Changes before and beyond reach

A run reads from left to right: the harness starts it, the tests it started
run your code, and your code goes out into what the install provides. Selection
lives in the middle stretch, where a file has a name the record contains. A
config file nothing imports and a bumped package you never wrote sit outside it,
and they widen a run for opposite reasons —
[changes before and beyond](changes-before-and-beyond.md) is the page about
handling them.

## What selecting costs

A scan runs before every run that selects, so the number that matters is not the
first one — it is the one after a one-line edit. Three things arrive already
known, and each removes a layer:

- **`git` names unchanged tracked contents without opening the files.** A blob's
  name *is* the hash of its bytes. The scan reads tracked paths and blob ids from Git's
  index and compares local changes against the same loaded index. Git handles
  the comparison when its monitor, untracked cache or checkout mode requires it.
- **A digest names the parse.** The parse cache is keyed by content and by the
  parse settings the file's name selects, so it can never go stale: two files
  with one key had one content read one way, on any machine, in any branch, in
  any year.
- **A digest plus resolution configuration and witnesses names the whole
  record, edges and all.** Edges are not a function of bytes alone: they also
  depend on resolver settings and on the names, in the directories around the
  file, that could have answered its specifiers. A configuration file is keyed like any other
  file and rebuilds only its own record; a path appearing, disappearing or
  moving rebuilds the records watching its name there.

30,500 files and 40,479 edges, one Mac:

| | cost |
|---|---|
| Naming every file's content | 95 ms, and nothing opened |
| A cold scan | 3002 ms |
| Parses cached | 657 ms |
| Records cached too | 236 ms |
| The run after a one-file edit | 236 ms — the edit is inside the noise |

```mermaid
xychart-beta horizontal
  accTitle: Milliseconds to scan 30,500 files, by what the caches store
  x-axis ["nothing, a cold scan", "the parses", "the records too", "the records, after a one-file edit"]
  y-axis "ms" 0 --> 3100
  bar [0, 657, 236, 236]
  bar [3002, 0, 0, 0]
  bar [0, 0, 0, 0]
  bar [0, 0, 0, 0]
```

Both caches live in [your cache](cache.md), keyed by repository root. By default
that is `node_modules/.cache/variance-authority` inside the checkout; a clean
install or ignored-file cleanup can remove it. Both halves are content-addressed, which is what makes their
location a cost decision, not a correctness one: a stale entry, a cache
from another branch, or no cache at all costs a slower scan and does not produce
a different graph for the tracked tree. Deleting them costs one cold scan and
nothing else.

There is one bounded exception to that invalidation rule. Git-ignored generated
files are not in the digest map, so one can appear or disappear and shadow a
resolution without changing the recorded directory membership. Track the file
when it participates in source resolution.

That is the scan, which reasons about the source. What the *record* costs is a
separate arithmetic — how large the snapshot is at two hundred thousand modules,
how much of it one answer opens, and which repositories this stops paying for —
and it is in [addressing scale](scale.md).

## What recording costs while the suite runs

On a suite of about three minutes, recording at the default precision takes the
whole run to **1.065×**. Variance Authority's own unit suite, 1,236 test files and
14,020 tests under Vitest, runs in 192.6 s plain and 205.0 s recorded:

| | plain | recorded | ratio |
|---|---|---|---|
| the whole run, wall clock | 192.6 s | 205.0 s | **1.065×** |
| Vitest's `Duration`, up to the last test | 192.2 s | 197.6 s | 1.028× |
| after the last test, where the record is written | 0.4 s | 7.4 s | |

Each figure is the median of three rounds with the order of the arms
alternating, after two warm-up rounds, on an Apple M4 Max, 64 GB, Node 24, with
the recorder built from `main` at `3b63b6245`. To reproduce it in a checkout of
Variance Authority, after `yarn install && yarn build`, time
`yarn vitest run --config tools/uninstrumented.config.mts`, the same suite with
the probes taken away, against `yarn vitest run`.

Two of recording's costs sit outside the tests: the transform that places the
probes, and the record written after the last test. The two public suites below
are short ones, about ten seconds each. On Zod neither shows. On TanStack Query,
whose jsdom workers transform many modules in a 12.5 s run, the transform is
most of the difference, and the ratio is higher: 1.16×.

Inside your tests, recording costs nothing you can measure across a suite, at any
precision; one loop that runs millions of times
[can be an exception](#leave-a-hot-loop-out).
Classic coverage — `--coverage` with the V8 provider — adds 37% to the same
tests on TanStack Query and 12% on Zod. A probe fires only when its code runs,
so what you pay tracks what your tests ran; the engine's counters are read, and
a read answers with every script the worker holds.

Time spent inside the tests, the sum of every test's own duration:

| | the suite | `loads`, `file-use` | `entries`, `function-use` | `presence`, `region-use` | classic coverage |
|---|---|---|---|---|---|
| [Zod](selection-zod.md) — 398 runs, 5,656 tests | 15.21 s | −4% | −1% | −1% | **+12%** |
| [TanStack Query](selection-tanstack-query.md) — 188 files, 4,523 tests | 28.15 s | −2% | +2% | +2% | **+37%** |

The plain suite's own time in tests moves 6% to 8% from round to round, so
every recording figure here is noise, and a negative one is not a saving.

Two costs sit outside the tests, and they are reported apart because neither
grows with what the tests do:

- **Writing the record**, after the last test reports. On TanStack Query the run
  exits 0.18 s later at `loads`, 0.44 s at `entries` and 0.55 s at `presence`.
  On Zod nothing measurable.
- **Transform**, where Vite parses each module and the recorder places its
  probes, before a test runs. On TanStack Query it adds 3 s at `loads` and
  12 s at `entries` and `presence`, summed over the workers that pay it in
  parallel. On Zod nothing measurable.

The whole run of the two short suites, transform included. On TanStack Query
the transform is most of what `entries` and `presence` add:

| | the suite | `loads` | `entries` | `presence` | classic coverage |
|---|---|---|---|---|---|
| Zod | 8.67 s | 0.95× | 0.97× | 0.99× | **1.36×** |
| TanStack Query | 12.47 s | 1.05× | 1.15× | 1.16× | **1.34×** |

Both suites are public, run under Vitest, and are unmodified apart from the
configuration that installs the recorder, with every other option at its
default, `cadence` included. The recorder is the one built from `main` on 16
November 2026. Every arm keeps its own Vite cache and record cache warm, as a
suite runs the second time on your machine: two warm-up rounds, then five
measured rounds with the order of the arms alternating, and every figure is
the median of the five. Pass and fail counts are identical across every arm. An
Apple M4 Max, 64 GB, Node 26.

To check the figure on your own suite, time it five times with the plugin and
five times with it off, and compare the medians — one configuration with the
plugin behind a flag rather than two configurations that can drift.

Wall clock is not the only cost, and on a large suite it is not the one to
watch. The probes add code to every module your tests load, and each worker
runs and keeps that larger code. So a recorded run can finish in the same time
as a plain one and still need more memory in every worker. On a CI machine whose
workers already use most of its memory, that extra memory is what fails the
run, and it rarely looks like a memory error: the operating system swaps or
kills a worker, and you see tests time out at several times their usual
duration. If a recorded run does that and the plain run does not, lower the
worker count before you look at the tests. Under Jest, `workerIdleMemoryLimit`
restarts a worker once it grows past the limit you set, which caps the growth
without lowering concurrency. Measure memory the same way you measure time:
peak memory summed over every worker, with the recorder and without.

Under Jest 30 on Node 24 or newer, most of that growth does not come from the
probes. Jest 30 calls hooks and event handlers inside an `AsyncLocalStorage`,
and with the implementation Node uses by default, the memory of every test file
that has finished stays in the worker until the heap is close to its limit. Each
worker grows to that limit whether the suite is recorded or not; the probes make
each file larger, so a recorded run gets there sooner. One `beforeAll` per file
is enough to start it. Run the tests with
`NODE_OPTIONS=--no-async-context-frame`, which selects Node's older
implementation, and that memory is released as usual: on a 60-file suite the
heap after the last file drops from 344 MB to 79 MB without the recorder, and
from 422 MB to 95 MB with it. Try the flag before you lower the worker count.

The second worry is size rather than time — one row per test per region sounds
like gigabytes before it is written. What the record does instead, what it
measures at two hundred thousand modules, and how much of it one answer opens
is in [addressing scale](scale.md).

### Leave a hot loop out

Every round of a loop pays for the probes inside it. That shows only in a loop
with millions of cheap rounds, such as a scan over each character of a large
text. Put two comments around it:

```ts
let words = 0;
// variance-disable
for (let at = 0; at < text.length; at += 1) {
  if (text.charCodeAt(at) === 32) words += 1;
}
// variance-enable
return words;
```

The lines between them run as you wrote them, with no probe. A function they
call is recorded as before, unless it is written between the comments too.

| this loop, per character | time |
|---|---|
| not recorded | 1.5 ns |
| recorded | 5.7 ns |
| recorded as [a story](test-stories.md), one test's every step | about 420 ns |
| recorded either way, between the comments | 1.5 ns |

Read over 1.3 million characters, the fastest of twelve passes, on an Apple M4
Max. To see whether a loop of yours is one of these, time the test that runs it
with the recorder and without.

What you give up is which of those lines a test reached. A change to one of them
runs every test that entered the block or function the loop stands in, or, at
the top level of a file, every test that loaded the file. A story goes from the
step before the loop to the step after it. Ask `variance covering` about one of
the lines and it names those same tests. `variance grow --file` names the lines
themselves.

Keep the comments around the loop, not around a function that is kept and called
later. A function written between them has no probe of its own. If test files
share loaded modules (`isolate: false`), one test can make such a function and
another can call it, and a change to it then runs only the first.

Both comments stand between statements of the same block. If one is missing its
partner, or stands inside a statement, nothing is left out: the whole file is
recorded, and `variance grow --file` says why.

To leave out a whole file, write `// variance-disable` above its first statement
and no `variance-enable`. A change anywhere in that file runs every test that
loaded it.

## What a record shows that no graph can

Everything above reasons about **reach**: which components a change touches, and
which subjects have been seen rendering them. Reach is a property of the source,
and a scan is the right instrument for it. Which *lines* a subject went through
while it painted is not a property of the source at all — three stories mounting
one component, with one import graph and one set of files, take three different
paths through it — so nothing above can answer the question, however good the
graph gets.

A build instrumented with `testSelectionProbes()` from
`@variance-authority/sense/journal` records those paths: for every observed
subject, the regions of each module it crossed while it was painted. That is
what [`packages/playwright-test`](../packages/playwright-test) narrows specs
with, and it answers one question about a suite that a diff cannot answer:

```bash
variance journeys
```

```
app/src/components/CartCard.tsx  3 observers
  parted     function CartCard/onClick  51-58
    entered  story:cart-card--removing
    missed   story:cart-card--item, story:cart-card--verbose
  unentered  branch CartCard/empty  62-64

pool: 3 observations the journal recorded whole, out of 3 subjects the report names
```

**`parted`** is one module two subjects went through differently — where a flake
that only appears once a handler has run is written, which is why the reading is
[in `flakiness.md`](flakiness.md#which-part-of-the-module-they-took-differently)
as well. **`unentered`** is a region with source of its own that nobody in the
pool covered at all, and that is the row below.

Two things bound it, and both are printed, not assumed. The journal
**accumulates across runs**, so the pool is the subjects this run's report
names; `--all` requests the whole record on purpose, and a checkout with no
report to read gets the whole record *and a printed line that names the
fallback*. And an observation the journal recorded as truncated is **dropped
from the pool** rather than counted as having missed anything — a recording that
stopped early proves no absence — with a count of what was dropped, because a
pool of two that should have been three reads as agreement.

## Where the taints and the record disagree

A taint declares what a file's run reaches. The record shows what it did. A
checkout that has both — taints from the mock reader or a table, a journal from
an instrumented run — can check one against the other, and every disagreement is
a fact about one of them.

```ts
import { auditTaints } from '@variance-authority/sense/taint';

for (const { test, module, kind, taints } of auditTaints(coverage, relations, tainted)) {
  console.log(kind, test, module, taints?.join(', ') ?? '');
}
```

| kind | what it found |
|---|---|
| `shadowed-but-entered` | a module the test shadows, which the record shows the test covered: the mock did not take, or the taint is wrong about it |
| `reachable-but-not-entered` | a module the test reaches on the graph with none of its shadows in the way, which nobody covered for that test: an import the run never loads, or a mock no taint names yet |
| `added-but-not-entered` | a module a `+` row declared the test imports beyond its text, which the record never shows the test entering: the addition names the wrong file |

None of them is a verdict. Each is the coordinate to look at, and where a taint
declared the thing the record disagrees with, the row names **which taints**
declared it — a table somebody wrote by hand and a reader over the source are
corrected in different places. The middle row has none: that trail is one the
scan drew and no taint touched.

Two things bound what a row may report, and both are structural. Only an
**instrumented** module counts as evidence — one with no probes has no coverage
the record can measure, which is unmeasured rather than absent. And only a
**complete** observation counts as evidence of absence, so the middle row is not
computed for a test
whose recording stopped early: a run that ended mid-flight proves nothing about
where it never got to.

The audit needs both sides to exist, which is what makes it the last thing to
set up rather than the first: a record comes from a [journey](journeys.md), and
taints come from a reader or a table. With one side alone there is nothing to
disagree with.

## What the record does not show

Selection skips a test when the record shows that the test did not run the code
you changed. The record lists what ran. It cannot list code that would run now
but did not run when the test was recorded, so a change to that code skips the
test. This happens in four ways:

- [**A branch no run has taken.**](#a-branch-no-run-has-taken) A subject that
  has never rendered `Button` is not selected by a change to `Button`, even when
  it would render `Button` now.
- [**A result a cache returned.**](#a-result-a-cache-returned) Memoization
  changes which code runs, so the record sees nothing in a case the cache
  answered, and a change to the function selects only the case that ran it.
- [**A value another test file evaluated.**](#a-record-needs-a-module-graph-per-test-file)
  Under a module graph shared across test files, a file that only reads what an
  earlier file's evaluation left runs nothing in the module, so the record lists
  nothing a change to it could select.
- [**A file no code names.**](#a-file-no-code-names) A page that shows a
  document read at build time runs the renderer, not the document, so the
  record lists nothing a change to the document could select.

[The first run](#the-first-run) has no record to read, so imports choose the
tests.

### A branch no run has taken

A subject's baseline lists the components it rendered in the last approved run,
so it has only the branches that run took. Suppose that after your change a
subject would render `Button` through a branch no run has taken. `Button` is not
in that subject's baseline, so a change to `Button` does not select it.

A closer recording does not fix this: the record shows what ran, and this render
has not run. Turning on `source.relations` does not fix it either, because the
file graph adds files a change reaches, not components a subject rendered. A
selector that reads imports instead of a record, such as a bundler graph over
stories, does select the subject, because the story imports `Button` whether it
renders it or not.

Usually the edit that adds the branch protects you. It changes the component
that decides to render `Button`, that component is in the subject's baseline,
and so that edit selects the subject. What is left is a branch that no run
takes at all.

To find those branches, read
[`unentered`](#what-a-record-shows-that-no-graph-can). It lists the regions, in
modules a subject loaded, that no subject in the pool ran. It selects nothing.
It shows you the branches your subjects have never taken, so you can add a
subject that takes one.

### A result a cache returned

Memoization is a side effect. A memoizer such as `memoize-one` or lodash's
`memoize` keeps the result of a call, and the next call with the same argument
gets that result without running the function. So the cache changes which code
runs: what a case runs depends on the cases that ran before it.

Anything that learns what a program does by watching it run sees nothing when
the cache answers, and the record is one of those. In a case that got a cached
result, the function and everything it calls did not run, so the record shows
none of it. A change to the function selects the case that filled the cache and
skips every case that got the cached result.

```ts
// src/price.ts
export const formatPrice = memoizeOne((cents) => `${locale.symbol()}${(cents / 100).toFixed(2)}`);

// test/cart.test.ts
it('computes the price', () => expect(formatPrice(1234)).toBe('$12.34'));
it('reads the price again', () => expect(formatPrice(1234)).toBe('$12.34'));
```

Only `computes the price` is recorded as running `formatPrice` and
`locale.symbol`. A change to either one skips `reads the price again`.

Which cases share a cache depends on how long the cache lives:

- **Cases in one file share it.** Only the first case that calls with a given
  argument runs the function.
- **Files in one module graph share it**, which no runner does by
  [default](#a-record-needs-a-module-graph-per-test-file). A later file calls
  only the memoizer, which the record does not instrument, so nothing in the
  module is recorded for its cases.
- **A file with its own module graph starts empty**, as under every runner's
  default. The first case in each file runs the function.
- **A cache per render or per request starts empty for each case.** React's
  `useMemo`, `memo` and `cache` are empty when a case renders, so the function
  runs and the record shows it.

**A mocked result stays in the cache.** If the case that filled the cache
mocked something the function calls, the cache keeps the mocked result. A later
case with the same argument gets that result without mocking anything. It is
not recorded as running the function, so a change to the real function does not
select it. It can also fail, because it expects the real value and gets the
mocked one. The record shows neither case running the mocked function: one
case mocked it, and the other got a cached result.

**The record does not look inside the cache, and does not clear it.** Either
would change the code you are testing. A case that got a cached result depends
on the case that ran before it: run it alone and it runs the function. That is
order dependence, and [test order and shared state](flakiness.md#test-order-and-shared-state)
is where you find and fix it.

### A file no code names

A page renders a Markdown file the build read. The code that ran is the
renderer, not the file: no region of the file runs. So the record lists the
renderer for the pages that ran it, and the file for none of them. A change to
one document selects no page through the record; in a suite with
`"relations": false` it selects nothing, and the `notes` of `variance select`
name the document as a changed file the record did not measure.

[`@variance-authority/route-collector`](../packages/route-collector/README.md)
records both halves of a page when its `tests` option names a suite declared
under `suites` in `variance.config.json`:

```js
routeCollector({ sitemap, tests: { suite: 'site' } });
```

The code half comes from probes: one Vite plugin in the client and server
builds, and one wrapper around the server's request handler. The code a page
ran is recorded only when it runs for the visit being photographed, so a
prerendered page, or a page a cache returned, records no renderer, and a change
to the renderer selects none of those pages. Photograph a build with the probes
in, prerendering off and every page cache off, and keep your usual build for
production; the run takes its baselines from the build it photographs. The
[route collector's reference](../packages/route-collector/README.md#photographing-only-the-pages-an-edit-reached)
lists that build step by step.

The file half comes from the element that shows a file, which can name it.
Install [`@variance-authority/reads`](../packages/reads/README.md) as a
dependency, and spread the props it returns on every element that shows a
file's text, with the file's path from the repository root:

```tsx
import { reads } from '@variance-authority/reads';

// The page for one document.
<article {...reads(page.sourcePath)}>{page.body}</article>

// An index entry that shows a document's first lines.
<li {...reads(entry.sourcePath)}>{entry.excerpt}</li>
```

The first renders `data-variance-reads="docs/tests.md"` on the page for
`docs/tests.md`. `reads()` takes several paths when one element shows several
files. The attribute is in the HTML whether the page was prerendered or not.

A [`/// <depends>`](#where-sourcedirs-starts-the-answer) directive charges a
file to every test that loads the module it sits in, so in a renderer every
document shares it would select every page for any one document. The attribute
selects the pages that showed the file.

Each page is recorded with the code it ran and every file an element on it
named, with the digest of each file's text. A later `variance run --since`
compares those digests, and a page whose named file changed is photographed. On
a site of 142 pages, an uncommitted edit to one paragraph of `docs/tests.md`
and `variance run --since HEAD --suite site` print:

```
`--since HEAD` ruled out 139 subjects: 0 by what the diff declares and reaches, 139 by what the last run recorded as covered.
```

The second count is the record's: 139 pages ran no changed code and showed no
changed file. The three pages left are the page for `docs/tests.md` and the two
index pages that show its first lines. The attribute names a whole file, so a
change to the last paragraph of a document also selects an index page that
shows only the beginning. An edit to the shared index component on the same
site selects the four pages that render it.

### The first run

No test has a record yet, so [the test files that import a changed file
run](selection-safety.md#before-the-first-recorded-run). No subject has a
baseline yet, so every subject is captured.

---

**Further:** [asking one stage without a diff](#ask-one-stage-without-a-diff) for a system that already holds the changed files · [`distance.md`](distance.md) for the API that measures how far the
change travelled to selected test files, and the inventory and runner work an
integration still owns · [`flows.md`](flows.md) for where baselines live ·
[`source.md`](source.md) for how the scan reads a file, resolves a specifier and
records both · [`execution-record.md`](execution-record.md) for the keys,
lookups, traces and costs of the coverage file · [`distill.md`](distill.md) for
using that record to make one test smaller ·
[`packages/sense`](../packages/sense/README.md#correct-what-a-files-text-declares-it-imports)
for the taint tables themselves · [`packages/sense`](../packages/sense) for what
the scan reads and where it stops · [the CLI reference](cli-reference.md) for the
rest of the command line · [`compare-visual-review.md
§2`](compare-visual-review.md#chromatic) for what TurboSnap does that this does
not.
