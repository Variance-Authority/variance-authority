# View: the execution record as one page you open from disk

`variance view` turns the [execution record](execution-record.md), the file a
recorded test run leaves, into one HTML file and prints its path. Open the page
from disk to find:

- which source files and directories your tests leave unentered, and which test
  files cost the most time, on the [Overview](#overview) and in
  [Run evidence](#run-evidence);
- what the repository's packages import and which of them your edit affects, on
  the [Map](#the-map);
- how large and how slow your tests are, across every recorded suite, in the
  [distribution of cases](#the-distribution-of-cases);
- every test file, case, source file and region one suite's run recorded, with
  nothing cut, under [Tests and Record](#what-each-section-shows).

The page needs no network and no server, so you can attach it to a CI run as an
artifact or link it from a pull request. The Map of imports needs no recorded
run.

## Open it

```bash
npm install --save-dev @variance-authority/cli
npx variance index
npx variance view
```

`variance index` reads the repository's source, and needs no test run.
`variance view` writes `variance-view.html` in the variance cache directory and
prints its path. Opening the file is yours: the command starts no browser.

With no recorded run yet, the page holds [the Map](#the-map) alone.
[Make a record](#if-you-have-no-record-yet) and run `variance view` again for
everything about your tests.

## If you have no record yet

The record lives in your [cache](cache.md) and holds, per test file, its time
and which source files its tests ran. To make one, install
`@variance-authority/sense` beside the CLI (Playwright also takes
`@variance-authority/playwright-test`), wrap your runner's configuration with
[the seam supported frameworks names for it](supported-frameworks.md#record-which-tests-ran-each-line),
and run the suite as you already do:

```bash
npx vitest run
npx jest
npx rstest run
npx playwright test
```

[Run the tests an edit needs](test-an-edit.md#wrap-once-then-set-one-variable)
covers the install and the wrap for these four, and
[Record a run](trace.md#record-a-run) says how to keep the record at a path you
name in CI.

## Every suite, or one

To tell your unit, integration and browser tests apart, name each as a suite in
the `variance.config.json` at the repository root:

```json
{
  "suites": {
    "unit": { "kind": "unit" },
    "api": { "kind": "integration" },
    "browser": { "kind": "e2e" }
  }
}
```

Give each runner's integration [the name of its
suite](execution-record.md#one-record-for-each-suite), and each suite keeps its
own record. A repository that declares no suites keeps one record, and the page
reports that one.

| Command | The page holds |
| --- | --- |
| `variance view` | the figures of every recorded suite together: code that only your browser tests entered counts as entered |
| `variance view --suite <name>` | the whole record of one suite, such as `browser`: its test files, cases, source files and regions, one by one |

Take the first to see what your tests leave unentered, and the second to find
the test behind a figure. With one suite recorded, both give the same page.

## Overview

With a record, the page opens on **Overview**. Each figure the record
holds links to the rows behind it:

- **Recorded regions entered**: the share of recorded regions at least one test
  entered. A region is a function, a branch or a module body. An entered region
  ran; no test need have checked it.
- **Share of file time before cases**: the part of the test files' time spent
  before their first case, on starting the worker, the environment, the setup
  files and the imports. It counts only files whose runner timed these phases.
- **Highest-cost test files** and **Source files with the most unentered
  regions**: the first three of each.
- **Recorded suites**: each suite the page reports, with its kind, its test
  files and cases, the commit it was recorded at, and the share of the regions
  it entered. A region several suites entered counts once in the total, so the
  shares do not add up to it. The total is what
  [`variance coverage`](cli-reference.md#coverage-how-much-each-kind-of-suite-runs-and-what-changed-it)
  prints as `ran in any text`: a region counts even where its file was edited
  after the run. A declared suite with no record, or with a damaged one, is
  named as not counted, with the reason. With one suite recorded, or with
  `--suite <name>`, the card is **Recorded suite**; `--suite <name>` names the
  other recorded suites its figures leave out.

A figure the record does not have reads **Unavailable**, never zero.

## Run evidence

Choose **Map → Run evidence** to find the directories where unentered regions or
test time add up. **Measure** chooses what the tiles show:

- **Coverage**: a tile's area is its number of recorded regions, and its colour
  is the share of them at least one test entered.
- **Test cost**: a tile's area is the summed cost of its test files. A file's
  cost is the larger of the duration its runner reported and the sum of its
  phases, such as setup, import and cases. The sum is not the time you waited:
  files that ran side by side each count in full.

The drawing shows each directory with what is directly inside it. Open a tile to
go into that directory, or open a file to see its record. **Repository** returns
to the top.

The table below the drawing lists the same directories and files with their
exact figures. It includes those too small to label and those the drawing leaves
out: a file with no regions or no cost, and a file whose runner gave no time,
which reads as blank and not as zero.

## What each section shows

Each table has a filter box that keeps the rows with a cell containing what you
type. Each column header sorts the table, the first click largest first.

A page over [every suite](#every-suite-or-one) has **Overview**, **Map**,
**History** and the **Distribution** view of **Tests**. Opening a file there says
how much of it was entered, or what it cost, by which suites, and the command
that opens it in one of them. **Record** and the other views of **Tests** read
one suite's record, so they need `--suite <name>` where several are recorded.

**Tests** has four views:

- **Distribution** draws the cases of every suite the repository records, as
  rows: see [the distribution of cases](#the-distribution-of-cases).
- **Files** lists every test file with its time and its cost, when it started
  and on which worker where the runner gave them, the machine it ran on where
  the runs name one, how many cases and regions it reached, and whether its
  recording finished.
- **Cases** lists every case the runner reported, with its time, its limit, how
  it ended, how many regions it entered, and the highest load average and
  resident memory its timed lines ended at. It is there when the record has a
  case index. Opening a case lists the time each of its lines took, with the
  machine's 1-minute load average, the test process's resident memory, the
  machine's free memory and the page nodes the line added, each read as the line
  ended and blank where it was not read.
- **Timeline** places each test file by worker, on the run's clock, and draws it
  as long as its file cost. A file whose runner gave no start is counted and not
  placed. Only Playwright records a
  start today. The view is there when the record has a file to place.

**History** lists every record the [share](sharing.md) keeps of the mainline in
the last two weeks, one row per commit and suite: when it ran, how long it took,
its test files, the source files its tests reached, its cases, the highest load
and resident memory any line of its cases ended at, the machines its runs record
names with how many test files each ran, the cases it retried and the time their
earlier attempts cost. A figure the run did not keep is blank. It adds each test
file's mean time over the window, each retried case with the commits it was
retried on, and the commits whose suite time moved most from the one kept
before, over the test files both runs timed, with the files that moved it. A
record it does not draw, such as a partial run or one the share could not hand
over, is named with why. `--since <n>d` or `--since <n>w` widens or narrows the
window, here and for the Map's count of commits. Where there is no series to
draw, because no share is configured or it keeps nothing in the window, the
section says why.

**Record** has the readings behind the other sections. Choose one from
**Inspect**:

- **Source files** lists every source file with its regions, those no test
  entered, and how many test files reached it.
- **Regions** lists every function, branch and module body, with its lines and
  how many test files entered it.
- **Preconditions** lists what each test file was recorded under.
- **Before the last run** lists the cases and regions the record kept from the
  run before, where it kept them.
- **Attempts**, **Line readings** and any other part the record has are listed
  as they are stored.
- **Run metadata** gives the suite, the commit, how the run was recorded, the
  counts, and the machines the runs name.
- **Raw sections** lists every section of the file with its size. Open one to
  see its rows.

Every name in a table is a link. A test file opens what it holds: its cases, the
regions it entered and its preconditions. A source file opens its regions and
the test files that entered it; a region opens the test files that entered it.

## The distribution of cases

**Tests → Distribution** draws every recorded case once, in rows, so you see how
many of your tests are small and where their time goes. Two buttons choose the
rows:

- **code entered**: how much of the repository the case ran, from one source
  file, through one package and 2–3 packages, to 4 or more.
- **time taken**: how long the case took, from under 10 ms to over 10 s.

Two more choose what makes a row wide: the number of its cases, or their total
time. Each colour is a suite, and the legend counts its cases. The five largest
suites have a colour of their own and the rest share a grey one. A row opens its
cases, the slowest first. A package's page on the Map draws the same picture of
the cases whose test file is in that package.

Rows by code entered count the files a case ran, not what its name or its suite
calls it: a test in a suite named `unit` that runs five packages stands in the
top row. A line below the picture counts what is missing from it: cases that
entered no recorded function, cases that ran several files and none in a
package, and cases that carry no time.

## The Map

**Map** has two views. **Dependencies** draws packages and their imports, and is
what the rest of this section describes. [**Run evidence**](#run-evidence) draws
directories by what the recorded run measured. It is there when the record says
which regions the tests entered.

Dependencies shows how a repository fits together, which packages stand on the
change in your checkout, which packages change most often, where the tests do
and do not reach and, with `--concurrent`, where
[unmerged work](#see-where-unmerged-work-is) is going on. Every box is a
package, and a line runs from a package to one it imports.
Height is the dependency layer: layer 1 imports no other package, and every
other package stands one above the highest it imports. Packages that import each
other share a layer.

Open a package to light its direct imports and consumers, including crossings
to other areas. Its page lists both, with its files by role and the files the
record holds.

A large repository is too many boxes for one picture, so the Map has three
levels, and each opens on the next:

- **Areas**: above 120 packages, the Map draws areas, the groups whose packages
  import each other more than the rest. An area stands by the middle layer of
  its packages, and a thicker line joins more pairs of packages, one importing
  the other. An area above 120 packages opens on its own areas, where the
  imports divide it further.
- **Packages**: the whole repository where it has 120 or fewer, or one area.
  Packages that no imports gather into an area are drawn one by one, however
  many there are.
- **Folders**: what one package is made of, 120 at most, with the imports between
  them. Where folders import each other in a circle, the imports against its main
  direction do not count towards the layer. A repository of one package opens
  here.

The search finds a package inside an area too. Eight buttons colour the boxes,
and `--concurrent` adds a ninth. A legend counts the boxes of each colour. Six of
the nine need no recorded run:

- **area**: the area a package is in, whose number the package carries.
- **layer**: how far up it stands.
- **role of files**: the share of its files that are production, test, support
  or a loose end, which nothing that runs reaches.
- **this change**: the packages you edited, the ones that stand on an edited
  package because they import it directly or through others, and the rest. The
  change is every file that differs from the commit where your checkout left the
  mainline, committed or not, except files git ignores, and the page names that
  commit. Run `variance view` again after an edit to see it. This colouring uses
  the scoped crossings when you
  [start from a path](#start-the-map-from-a-path). The whole-repository Map
  omits imports made only by tests when it colours packages by this change. The
  colouring does not say whether the change is right. Folders are not coloured
  by it.
- **how often it changes**: how many commits that landed on the mainline changed
  each package's source in the last two weeks, or in the window `--since` sets.
  They are read from the mainline as you last fetched it, so your branch's own
  commits are not among them, and without a mainline the page says why it
  counts none. A merge counts as one commit, and a commit that changes
  several packages counts in each. Commits by a bot, those that change no
  source but tests, and the repository's first commit count in none. The
  brighter the blue, the more commits. The colours divide the counts your
  repository has, so none marks a limit we chose. Folders are not coloured by
  it. In a shallow clone the page says that older commits may be missing.
- **unmerged work**: how many worktrees and branches active in the last two
  hours edit each package. It is there only
  [with `--concurrent`](#see-where-unmerged-work-is).

The other three read what your recorded runs hold:

- **what tests entered**: the share of its recorded regions a test entered,
  where a region is a function, a branch or a module body. A region a test
  entered is not a region it checked. A box the record holds
  nothing of is drawn hollow.
- **what own tests entered**: the share a test of the same package entered, over
  every recorded suite. A package that only other packages' tests run is at
  zero here, whatever the colouring above shows. Folders have no such share.
- **grade of functions**: how the functions anywhere under a box, nested
  packages and folders included, divide between the grades `variance grow`
  gives them, over every suite recorded on this machine. A file's own top-level
  code counts as one function. No test entered an F, a test entered under half
  of an E, half or more of a D, and all of a C. A grade from F to C is what
  tests entered, not what they check. The box is split in the proportions
  `variance grow --file <path>` counts there over the same records, and an
  area's is the sum of its packages', where a package nested in another counts
  twice. No median is named for either. A package with nothing recorded is drawn
  hollow.

To find where a frequent change reaches far and few tests stand close, read the
list of packages by commits under the picture. Beside each package's commits it
gives how many packages stand on it, directly or through others, and the share
of it its own tests entered. The share needs
[a recorded run](#if-you-have-no-record-yet); the other two do not. A package's
page shows the same three figures, and says which is missing. The page does not
join them into one score.

While the Map colours by own tests, a dashed line marks each import of a
less-tested package: one whose own tests entered a smaller share of it than the
importing package's did of theirs. The wider the gap, the stronger the line. The
importing package's tests may pass while what it stands on is barely tested. The
list under the picture names every such import, the widest gap first, and a
package's page lists the less-tested packages it imports and the better-tested
ones that import it. A package with nothing recorded is in no comparison, nor is
one that `package.json` does not name among its workspaces, whose page says so.
When the Map groups packages into area boxes, the list supplies their gap
comparisons.
[`variance coverage --packages`](own-fewer-tests.md#ask-which-code-only-distant-tests-run)
counts the same way in a terminal.

The dependency map is drawn from the [source index](source-index.md) that
`variance index` keeps, not from the record, so an edit to an import shows once
you run `variance index` again. Which files you changed, and how often each
package changed, is read from git when the page is written. Dependencies draws
no files: a folder's page lists the ones the record holds.

### Start the Map from a path

```bash
npx variance view --from apps/storefront/src/entry/
```

The Map starts with every indexed file under that directory, including tests and
support files. It follows their imports into packages anywhere in the checkout.
You can also start from one file, or from a folder's own files (`src/*`). Quote
a path that holds a space or a `*`. A path the source index does not hold is
refused.

Package layers follow the imports shown. **incomplete imports** counts the
files reached whose import data is incomplete, such as one with a workspace
import the index could not resolve. Open a package to find its dependencies and
consumers in the scope. A dashed line and **Type only** mark crossings where
every reached import is type-only. File roles and test counts describe the whole
package. The **Starting packages** table lists the owners of the starting files,
highest layer first. The scoped report is written to `variance-view-from.html`.

### Switch starts in the live Map

Run `variance view live` after indexing, then open the local address it
prints. Enter a file or directory in **Start from** and choose **Show Map**.
The drawing updates in place.

Choose **Workspace** to start with indexed files owned by members declared by
the root workspace. The drawing follows their imports throughout the checkout.
To see the whole checkout, clear **Start from** and choose **Show Map**.

For paths you come back to, name them in the root `variance.config.json`:

```json
{
  "view": {
    "lenses": {
      "Storefront entry": "apps/storefront/src/entry/",
      "Developer tools": "tools/"
    }
  }
}
```

Choose one from **Saved lenses**. The session keeps the
[source index](source-index.md) it started with, and stays open until you stop
the command.

### See where unmerged work is

```bash
npx variance view --concurrent
```

This adds the colouring by unmerged work: how many changes active in the last
two hours edit each package, whatever files of it they edit. It reads the
worktrees of the repository that git wrote to in that time, uncommitted edits
included, and the remote branches a fetch moved in it. Without the flag it reads
neither.

A worktree and the branch it pushed are one change, and the checkout you are in
is marked. A package's page names the worktrees and branches that edit it, and
the files of it each one edits. The page says when it read them, how many it
left out as older than the window, and names each worktree it could not read.

The count says where to look, and no more:

- Two changes in one package are not called a conflict. To compare your change
  with the others line by line, ask
  [`variance ask concurrent`](agent-questions.md).
- A package with none is not called free. A branch nobody moved in the last two
  hours, a branch pushed since the last fetch, and a pull request from a fork are
  not read.
- A branch cut from another open branch counts that branch's files too.
- A branch merged by squash or rebase still counts while its worktree is there,
  because git sees its commits as unmerged. Remove the worktree, or bring it up
  to the mainline, to clear it.

Folders are not coloured by it.

Before you attach this page to a CI run or send it to somebody, know what it
carries: the paths of the worktrees on your machine, and the names of branches
and files you have not pushed.

## Limits

- With `--suite <name>`, the
  [distribution of cases](#the-distribution-of-cases) still draws the other
  suites. Their cases are listed and do not open.
- When two suites' records cut one source file into different regions, a region
  only one of them holds counts for that suite alone. **Overview** says how many
  there are.
- The **Machines** table on **Record → Run metadata** comes from
  [`coverage.runs.json`](information.md#sense-runtime-information), which the same
  run writes. A file whose runs name no one machine is counted as `(none named)`.
  Where that file names no machine, cannot be read or stands at another commit,
  **Run metadata** says which instead.
- The page is as large as the record, compressed: a record of a few thousand
  test files makes a page of a few megabytes.
- The page decompresses the record itself, with `DecompressionStream`, which
  every current Chrome, Edge, Firefox and Safari has.
- With no record on disk, the page holds the Map alone, and the command names on
  stderr where it looked. It writes no page when `--suite` names the suite with
  no record, or when the Map has nothing to draw either: no source index, or no
  package in it.
- **History** reads every kept record in the window whole, once: the first
  open of a wide window fetches each one and says on stderr how far it has
  got. What it learnt from each commit and each record is kept in the cache,
  so the next open asks the share only which commits it keeps, and reads the
  records kept since. A summary not opened for 14 days is cleared with the
  rest of the cache.

## Reference: addresses

Read this to share a link to one row.

The address is the page's position. `#<tab>` opens a view:

- `#overview`, `#map`, `#evidence`, `#tests`, `#files`, `#cases`, `#timeline`
  and `#history`;
- `#modules` for the source files, `#regions`, `#preconditions`, `#before`,
  `#run-metadata`, and `#record` for the raw sections.

`#<kind>/<name>` opens one row, the part after the slash percent-encoded:

- `#test/<file>`, `#case/<id>` and `#tier/<size|time>/<row>`;
- `#module/<file>` and `#region/<row>`;
- `#area/<id>`, `#package/<name>` and `#folder/<package>#<path>`;
- `#evidence-folder/<coverage|cost>/<directory>`, with nothing after the last
  slash for the whole repository;
- `#section/<name>`.

An address that names nothing the page holds says so.
