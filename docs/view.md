# View: the execution record as one page you open from disk

`variance view` turns the [execution record](execution-record.md), the file a
recorded test run leaves, into one HTML file and prints its path. The page holds
the whole record and reads it in your browser: every test file, case, source
file and region the run recorded, with nothing cut. It is a single
self-contained file, with no server, network or account behind it, so you can
open it from disk, attach it to a CI run as an artifact, or link it from a pull
request.

## Open it

```bash
variance view
```

The command reads the record, writes `variance-view.html` in the variance cache
directory, and prints the path. `--suite <name>` reads the record of one
declared suite when the repository has more than one; without it, the first
declared suite that has a record is read. Opening the file is yours: the command
starts no browser. With no record yet, the page holds the
[Map](#what-each-tab-shows) alone; [make a record](#if-you-have-no-record-yet)
for the rest.

## What you see first

The **Overview** opens first: the suite, the commit, how the run was recorded,
and how many test files, cases, source files and regions the record holds.
Where the runs record beside it
([`coverage.runs.json`](information.md#sense-runtime-information), written by
the same run) names machines, a **Machines** table lists each
machine with how many test files it ran, so a run sharded across machines says
so; a file whose runs name no one machine is counted as `(none named)`. Where
that runs record is there but names none, cannot be read or stands at another
commit, the Overview says which instead. A row
of tabs sits above it, one for each part of the record that is present, and
**Record** last. A tab holds one or more tables. Each table has a filter box
that keeps the rows with a cell containing what you type, and each column header
sorts it, the first click largest first.

## What each tab shows

- **Map**: the packages of the checkout, drawn by layer. Layer 1 imports no
  other package, and every other package stands one above the highest it
  imports; packages that import each other share a layer. A line runs from a
  package to one it imports. A picture holds at most 120 packages where the
  imports gather them into areas, so the Map has three levels:
  - **areas**: a checkout of more than 120 packages is drawn as its areas, the
    groups whose packages import each other more than the rest. An area stands
    by the middle layer of its packages, and a thicker line is more imports.
    Open an area for what is inside it, by the same rule.
  - **packages**: the whole checkout where it has 120 or fewer, or one area.
  - **folders**: a package opens on its folders, 120 at most, with the imports
    between them. A folder stands for the files in it that no smaller box holds,
    and says how many folders in it are not drawn.

  Four buttons colour the boxes, and a legend counts each colour:
  - **area**: the area a package is in. The number on a package is its area.
  - **layer**: how far up it stands. Where the folders of a package import each
    other in a circle, the imports against its main direction are not counted.
  - **role of files**: the share of its files that are production, test, support
    or a loose end, which nothing that runs reaches.
  - **what tests entered**: the share of its recorded regions a test entered. A
    region a test entered is not a region it checked. A box the open record
    holds nothing of is drawn hollow.

  The search finds a package inside an area, and links it.

  Opening a package lights the packages it imports and those that import it, and
  lists both, with its files by role and its recorded files. The Map is drawn
  from the [source index](source-index.md) that `variance index` keeps, not from
  the record, and says so when the checkout has moved on since.
- **Test files**: every test file with its time, when it started and on which
  worker where the runner gave them, the machine it ran on where the runs name
  one, how many cases and regions it reached, and whether its recording
  finished.
- **Cases**: every case the runner reported, with its time, its limit, how it
  ended, how many regions it entered, and the highest load average and resident
  memory its timed lines ended at. Present when the record has a case index.
  Opening a case lists the time each of its lines took, with the machine's
  1-minute load average, the test process's resident memory, the machine's free
  memory and the page nodes the line added, each read as the line ended and blank where it was
  not read.
- **Timeline**: each test file by worker, placed on the run's clock. A file
  whose runner gave no start is counted and not placed. Only Playwright records
  a start today.
- **Modules**: every source file, with its regions, those no test entered, and
  how many test files reached it.
- **Regions**: every function, branch and module body, with its lines and how
  many test files entered it.
- **Preconditions**: what each test file was recorded under.
- **Before the last run**: the cases and regions the record kept from the run
  before, where it kept them.
- A tab for each other part the record carries, such as retried attempts, shown
  as it is stored.
- **History**: every record the [share](sharing.md) keeps of the mainline in
  the last two weeks, one row per commit and suite: when it ran, how long it
  took, its test files, the source files its tests reached, its cases, the
  highest load and resident memory any line of its cases ended at, the
  machines its runs record names with how many test files each ran, the
  cases it retried and the time their earlier attempts cost. A figure the run
  did not keep is blank. It adds each test file's mean time over the window,
  each retried case with the commits it was retried on, and the commits whose
  suite time moved most from the one kept before, over the test files both
  runs timed, with the files that moved it. A record it does not draw, such as
  a partial run or one the share could not hand over, is named with why.
  `--since <n>d` or `--since <n>w` widens or narrows the window. Where there is
  no series to draw, because no share is configured or it keeps nothing in the
  window, the tab says why.
- **Record**: every section of the file with its size; open one to see its
  rows.

Every name in a table is a link. A test file opens what it holds: its cases, the
regions it entered and its preconditions. A source file opens its regions and
the test files that entered it; a region opens the test files that entered it.

## If you have no record yet

The record lives in your [cache](cache.md) and holds, per test file, its time
and which source files its tests ran. To make one, install
`@variance-authority/sense` and `@variance-authority/cli` (Playwright also takes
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

## Limits

- The page is as large as the record, compressed: a record of a few thousand
  test files makes a page of a few megabytes.
- The page decompresses the record itself, with `DecompressionStream`, which
  every current Chrome, Edge, Firefox and Safari has.
- With no record on disk, the page holds the Map alone, and the command names on
  stderr where it looked. It writes no page when `--suite` names the suite with
  no record, or when there is no source index to draw the Map from either.
- The Map draws no files: a folder's page lists the ones the record holds. A
  repository of one package is one box, which opens on its folders.
- An area of more than 120 packages that the imports do not divide further is
  drawn as all of its packages.
- The History tab reads every kept record in the window whole, once: the first
  open of a wide window fetches each one and says on stderr how far it has
  got. What it learnt from each commit and each record is kept in the cache,
  so the next open asks the share only which commits it keeps, and reads the
  records kept since. A summary not opened for 14 days is cleared with the
  rest of the cache.

## Reference: addresses

Read this to share a link to one row.

The address is the page's position: `#<tab>` opens a tab, such as `#files` or
`#modules`, and `#<kind>/<name>` opens one row: `#test/<file>`, `#module/<file>`,
`#case/<id>`, `#area/<id>`, `#package/<name>` or `#section/<name>`, the name percent-encoded. An address that
names nothing the record holds says so.
