# Which tests ran this line

`variance covering` is the question to ask before changing a line, and the one
to ask about a test that may no longer be worth keeping. It reads the per-case
execution index and names the tests that ran through a file, a line or a
function. Of the root `variance.config.json` it reads `suites`, `cacheRoot` and,
for a suite given to the share, `share`. None of it is a verdict: execution records where a test
went, never why it was worth running.

It reads the record `variance select` reads: the checkout's own, else the one the
mainline published at the merge base, fetched when this machine does not hold it,
with no step before it. For a suite given to the share, the answer opens with a
`record of "<suite>":` line, `source` in JSON, that names the record and how far
behind the merge base it stands. When the share cannot be reached the record held
here answers and the line says why. A suite not given to the share has the nearest
record this machine holds, and no such line. `--execution` reads the record it
names and asks the share nothing.

When the checkout's own record holds part of a suite (its first run, and every
run since, left test files out and said so, as a shard, a
selection that skipped files, or a file filter under Vitest does; a run of some
of a runner's projects does not, nor a `variance run` over stories or pages), a file none of those runs loaded is
answered from the mainline's record this machine holds, and the `record of` line
says so. The test files the checkout ran whole, and those no longer on disk, are
left out of that answer; one it ran only in part, as `-t` does, stays in it.
`--since` reads the checkout's own record alone. A record of the whole suite, or
one whose runner did not say what it left out, refuses the file as never loaded.

```bash
variance covering --file src/checkout/total.ts --line 48
variance covering --file src/checkout/total.ts --line 40-60
variance covering --file src/checkout/total.ts --function applyDiscount --format json
variance covering --file src/checkout/total.ts --function Cart   # every recorded method of the class
variance covering --file src/checkout/total.ts                  # its test files, the most cases first
variance covering --file src/checkout/total.ts --format refs    # each case once, ranges by number
```

A line or a function is answered per test file first: `total.test.ts — 2/3`
means two of that file's three cases ran through it, and the cases follow. A
whole file is answered the same way, once: each test file whose cases called
into any of its ranges, the most cases first, `total.test.ts — 3/5`. A
range is named under the files only when it has something of its own to say,
such as an edit that moved it. The ranges no case called into are one line per
state, `No case called into lines 61-68, 101-103: unwalked.`, and the regions no
case entered on lines a case called into are named once for the file.

The text shows ten test files and three cases under each, counts the rest, and
ends with the question that asks the next page, spelled whole: ``2 more not
shown; the next 2: `variance covering --file src/total.ts --offset 10`.``, with
`--suite` named when several suites answered. `--limit` and `--offset` page it
as they page every `ask` listing. `--format json` names every case and range.

A line lands on the recorded regions `variance select` charges for an edit.
`covering` names the cases that entered those regions. Selection also reads a
test file's recorded inputs. Editing a Cargo compilation input can keep a
target whose cases never entered it at runtime.
`--line <a>-<b>` asks a run of lines and lands on every region one of them is
charged to. `--function` takes the name the record writes for a function,
`Cart/total` for a method, or a scope that holds recorded functions: `Cart`
answers every case that entered one of its methods. A name nothing recorded is
under is refused with the names the file has; a constant or a type has no region
of its own, so ask about its lines instead.

When some case entered the function, the answer also names the outermost parts
of it no case ran — a branch no case took, a nested function no case called —
under `No case ran a part of it`, as `unrun` in JSON (`kind`, the nested
`name`, held-text lines, and `state`, `hole` or `unwalked`, when the record
can tell) and `; no case ran 112 branch` in refs. They are read over every
case, before `--where` or `--at-distance`, across the whole function, with the
review's own reading, in each suite: a function the handover flags 🔴 is
answered here with the part to test, and one it flags ❔, whose part a case ran
in a text an edit wrote over, with the lines of that part no case called into
in `overwritten`.

The record holds a line no finer than its region does. A line whose edit
charges the module's own region is held at file grain: a module-level
statement, and the first or last line of a top-level function, which an edit
charges to the module too. Its cases are the ones that loaded the file, and the
answer says so with `At file grain`, `grain: "file"` under `--format json`. In
a run of lines, the lines held at file grain are named in `fileGrain`, and the
lines no region holds, such as imports, types or blank lines, in `outside`.
Which of the cases that loaded the file ran the line is then open, and the
answer ends with a Deep gap: the story of its first three tests, in the order
the answer lists them ([Fast, Smart, Deep](fsd.md)). A whole-file answer asks of
no line, so it ends with no Deep gap: ask `--line` on the range you mean.
Lines of a run your edit wrote are named in `written`, lines a case ran in a
text the record does not number in `overwritten`, lines the record cannot say a
case ran in `unknown`, with `why`, and no case is named for any of them; when
your edit wrote every line asked, the answer says that no case has run them.
When no line asked is in a recorded region, or every one is in one of those
three, the answer names no case and says, for each line, whether your edit
wrote it, a case ran it in another text, whether a case ran it is not known, or
no region holds it.

For a whole-file question, text and JSON also account for lines an edit leaves
outside the recording's line map. The answer keeps the recorded ranges and
names a Record gap for those lines. JSON uses the same `written`,
`overwritten` and `unknown` fields as an answer by line.

- `--hops` puts each test file's import hops beside it and sorts nearest first.
  It needs `--line` or `--function`, and a run of lines or any `--function` is
  measured from the file. It is refused with `--since`, and costs a scan of the
  tree, so ask for it when the list is long, not on every edit.
- `--cases last` answers from the cases the last run recorded; `--cases <test
  file>` from the ones that test file declares.
- `--where <name>[=<value>]` keeps the cases that recorded that precondition
  with `variancePrecondition`. Reading the state each case ran under and a record
  that holds no preconditions is in [case preconditions](case-preconditions.md).
- `--format refs` numbers each case once in a table at the end and names every
  range's cases by those numbers, so a module whose eleven cases all run it
  costs one table, not eleven names per range. It names every case and every
  range, where the text pages its test files.

```bash
variance covering --file src/checkout/total.ts --line 48 --hops
variance covering --file src/checkout/total.ts --line 48 --cases last
```

The index is read from where a recorded run writes it, so `--file` is usually
the whole command. `--execution <path>` names an index recorded elsewhere, and
`--root <path>` the project root it was recorded against. A record that names
the commit it was made at is read as the suite's own is: its `at` is that
commit, its lines are framed in your text against it, and its test files are
dated by the runs record beside it. A journey file names no commit, so its
lines are given as recorded and no time is said. Producing the index is in
[producers](producers.md).

When the root config declares `suites`, the question is asked of each suite's
record, and the answer is one block per suite, headed `<suite> (<kind>):`,
nearest kind first: unit, integration, e2e, visual. Once any suite answers, the
answers come first, then any suite with no recording yet. A suite whose record
was made at a commit that did not hold the file says so in full, with that
commit, refused as `older` under `--format json`: the record is older than the
file, so the file is new, and its gap names the recorded test files `variance
select` runs for it, then `variance reach --since <commit>` from that commit,
which takes every file added since, new test files among them
([Fast, Smart, Deep](fsd.md)). When git cannot read that commit
— a shallow clone — the suite says so instead of claiming either. Suites that
never loaded the file are named together on the last line,
`Not loaded by <suite> (<kind>): …`: no answer from them, which is not *no test
covers it*. When no suite answers, each block says why in full, with the record
it read, since a wrong path is then the likely cause. The record names files
from the repository root; `--file` takes that path, or an absolute one inside
the root. A refusal names the asked path and no other: a recorded path that
shares its name, or ends in it, is a different file. The `--cases` refusal for a
test file the index holds no case of reads the same. `--format refs` answers the
same way.
`--suite <name>` reads one suite's record alone, so gives its refusal in full,
and is refused beside `--execution`. Under `--format json` the answer is
`{"file": …, "suites": [...]}`, with `since` in place of `file` for a diff. Each
entry is that suite's answer with `suite` and `kind` added, or `{suite, kind,
refused, reason}` for a suite that could not answer, with its `gap` when a
recorded run would answer it.

A module the run loaded without instrumenting it has no recorded line, and is
not refused: the answer is `preconditionOf`, every test file that loaded it, and
no case. Those are the files `variance select` selects on a change to it, whole.
`--line` and `--function` get the same answer, since no line of it was measured.

A test file has no recorded line either: the record holds its cases. It is
refused with their number and the question to ask instead, `variance ask
test-composition --file <test file>`, and as `test` under `--format json`. Only
the suites that hold its cases say so; one that never loaded it is left out.

The refusal says what those cases entered: how many modules, in which packages,
how many cases entered one module and how many entered more than one package.
Under `--format json` that is `entered`, beside `refused`. These are facts, not a
kind of test: which level the file tests at is yours to judge from them. Whether
a case opened a page or started another process is not read, and the refusal
says so. A record these facts cannot be read from carries no `entered`, and the
refusal says why.

A suite that declares `unit` keeps that kind as its answer. Where a case of the
file entered more than one package, the entry names the disagreement beside the
refusal, with the count of those cases, and carries it as `disagrees` under
`--format json`.

## Nothing recorded is refused, not empty

An empty list reads as *no test covers this line*. Without an execution record,
a question about a file, line, range or function exits `2`. With `--format json`,
stdout is `{"refused":"unrecorded","gap":{…}}`. The gap names the scope and the
recording that can answer the question. [Record](fsd.md) explains how to make
that run. With suites declared, the refusal is exit `2` only when no suite has
a record. Otherwise the answer exits `0`, and a suite with none has `refused`
in its own entry.

## Narrow to the tests nearby

When the list is long for structural reasons:

```bash
variance covering --file src/checkout/total.ts --line 48 --at-distance 0-3
variance covering --file src/checkout/total.ts --line 48 --in-package
```

`--at-distance` counts import hops from the file to the test's own file, over
the file graph, in the range spelling `SKILL.md` defines. `--in-package` keeps
the tests written under the same `package.json` as the file you asked about.
Both print how many of the tests survived the narrowing, because a filtered list
and a short list look the same and lead to opposite decisions. A test the walk
could not place is left out and counted. Both measure from one file, so neither
combines with `--since`.

The same band counts a whole suite: `variance coverage --at-distance 2-` counts
only what no test within one hop ran, by the nearest test across every suite,
over every region the suites loaded, and with `--packages` names the packages
whose regions only another package's tests reach.

`variance coverage --fan-in` asks `covering`'s question of every file at once:
how many test files called into each region, per kind, with the files at each
end. Test files that only loaded a file are left out, so each count is the least
an edit runs; `covering --file` names the loaders. Read it before refactoring
for selection or stability. The thin end is regions one test file ran: one
deletion from unobserved. The wide end splits two ways, and each has a different
fix: `most test files called into the file` (the code is a hub; stabilise the
tests it sends, or narrow its callers), and `selected whole beyond what its
median region needs` (the file sends `entered` where its median region needs `median`; that gap is
the most a split saves, since each part still sends every test file that called
into it). Under `--at-distance` the counts read only the band. `--format json` lists every file under
`fanIn`; no field is a verdict.

`variance coverage --at-load` lists what modules call, construct and extend
while they load, with the test files that ran each before their first test. Read
it before you make an import cheaper or defer a value to its first use: the
name, its line and the import it came from are on the row. What only the setup
loaded is a second list, since it runs for every test file whatever that file
imports. `maybe` on a row means the record confirms the code around the use and
not the use itself: read the line before you act on it.
`--format json` lists every row under `atLoad`.

`variance coverage --module-state` lists the top-level bindings that a module's
functions write, each write with its line and what it does: `assigned`,
`member` or the method called. Read it when a test passes alone and fails after
another, or before you share one module between tests. A binding that is not
listed is not proved unwritten: a value changed through another name, or by a
function it was handed to, is not seen, and neither is a write in a field or a
static block of a top-level class, a method named by a computed key, such as
`cache[method]()`, or a method called on anything but a variable declared
with a new array, `Map`, `Set`, `WeakMap` or `WeakSet`, such as
`state.items.push(1)`. `--format json` lists every binding
under `moduleState`.

`variance coverage --deferrable-imports` lists the imports that only the top
level of a file uses, the one that brings in the most code first, with the name
and the line of each use: `memo(Chart)`, a route table that names a page,
`styled(Button)`. Read it when a test loads far more than it uses. A static
import runs what it imports as the file loads, so moving the use into a function
defers nothing by itself: make the import lazy too. Start from the top and stop
where the lines get small. `lines` leaves out code that another static
import loads too, code that already waits behind an `import()`, installed packages, and what a test file imports itself; it
counts code a setup file loads too, so read what the setup files import before you act on a row. Rows overlap: never add them up. An import
has no row when a function uses it as well, or when another static import loads all it
brings in: a file missing from the list is not proof that it loads little. Write
`import type` for a type, or that import counts as the other one. The twenty largest are named;
`--from <dir>` asks about one directory.

`variance coverage --bridges` lists the files recorded calls fan into and out
of, two or more files on each side: files whose own code was called and called
on, then barrels a called name was imported through. Read it before splitting a
hub or changing what a public entry point exports. For a file with code, read
`exports` first, the values it declares and exports: with two or more it can be
split between them; with one there is
nothing to split by, and a file that wide may be doing too much behind one name,
so read what is inside it. `?` is a file whose exports the index does not name.
A suite `not read` needs `variance index`, which prepares what the lists read.
What the lists do not say: a caller
may reach more than was seen, since a case keeps one caller for each function
called; a file in neither list is not proved uncrossed, only not seen crossed; a
low share of pairs is not a reason to split. `ask uses` names every importer of
a name, called or not. `--format json` lists every file under
`bridges`.

`variance coverage --session <name>=<path>` sets a run made by hand beside the
record: V8 coverage a person exported from Playwright, CDP or
`NODE_V8_COVERAGE`, read through its source maps into the record's functions;
`--served <dir>` places a page's scripts. It lists the functions some session
ran that no recorded case entered, the place to plan a test. A session is evidence beside the record, never a case in it, so selection
does not change.

`variance coverage --format badge` prints the share `any suite` leads with as
shields.io endpoint JSON, `{"schemaVersion":1,"label":"regions run",…}`, and
exits 2 with nothing printed when no region was counted: no figure is not `0%`.
To publish it for a README badge, set the review action's `badge` input rather
than pushing the file from a workflow step; the action's README shows the job's
`contents: write` and the README line.

`variance coverage --packages --fan-in --format html` writes the whole answer
as one self-contained page that reads on a phone: what changed since the base
first (the ratio before and after, the regions each suite started and stopped
running, the test files and source files that moved), then suites, every
package with its files and the test files that cover each, kinds, and every
directory no suite loads. The format
counts nothing the flags do not ask for, and refuses `--session` and
`--bridges`, which it does not draw. Point a person at it; read
`--format json` yourself.

## Read the state of every range

Every range, and the answer about one line, has a `state`:

| state | meaning |
|---|---|
| `walked` | two or more cases called into it |
| `alone` | one case did, and every case that could have called it finished, so that case is the only one that ran it; it fails when the range breaks only if the break shows in it: an assertion that reads what the range produces, or a throw it does not catch |
| `loaded` | it ran only while its module evaluated |
| `hole` | no case ran it, and a case that could have stopped first, so the record does not show whether it would have |
| `unwalked` | no case ran it, and every case that could have finished |

Read `hole` as unknown, never as untested. A range with no state is one the
record cannot rank.

A range's cases are the ones an edit to its lines selects, so the line that
opens a branch carries the cases of the function around it. A region no case
entered on such a line, a one-line branch or the opening line of a longer one,
gets a range of its own, and the whole-file answer says once, under its test
files, which regions no case entered, by kind and with their state. Each hole
has a sentence of its own, with the cases that stopped short of it:

```text
No case entered the functions on lines 60-69 and 95, or the branch on line 134, and every case that could have reached them finished: unwalked.
```

`--format json` lists those regions under the range's `unentered`, and
`--format refs` adds `; unentered branch 6 unwalked` to its line.

## Ask about the text you are editing

When the file differs from the text the record's lines are numbered in, which it
does the moment you edit it, pass the text you have:

```bash
variance covering --file src/checkout/total.ts --text - --format json < edited.ts
variance covering --file src/checkout/total.ts --text edited.ts --line 52
```

A `--text` question reads records in the same order and fetches none, because an
editor asks it on every repaint and cannot wait for the wire. For a suite given
to the share it reads the mainline's record fetched here, and the
`record of "<suite>":` line says the line was not asked.

The answer's `frame` names the coordinates its numbers are in:

- `recorded` — the recording's, and the text matches it.
- `mapped` — every range was carried into your text; ranges an edit touched are
  marked `moved`. An edited function stands at its own lines, without those of
  one written against it. When the edit renamed it or your text does not parse,
  it has no lines: no range holds them, and they are named in `unknown`, as with `--line`. A part
  no case ran whose lines the edit rewrote is named there too, not in `unrun`.
- `stale` — the recorded text could not be found, so no ranges are given. The
  answer names the cases that ran code in the file and says that which of them
  ran your line cannot be said.

A `--line` your edit wrote is answered with no case, because no case has run
it, and in a run of lines it is named in `written` and left out. A line the
record's text has no place for, but a text that a case which entered the file
ran over holds, is answered with no case too and named in `overwritten`: a
later run over another text numbered the record's lines, so a case ran over
your line, and which one ran it is not known. So is a line of a region a run in
part landed an edit over: the cases that ran the region before it ran another
text there, and the record lost which of them ran each line, even once a later
run numbers its lines in your text again. Every line of
that region is said so under `--line` and `--function`, unless a case
called into a region that holds the line: that case ran it, so the line is not
in `overwritten`. The whole file says it of the range and `--since` of the
region, and one a named case entered says it also holds one. A line the
record's text has no place for, where the record cannot say which text a case
that crossed the file ran over, is answered with no case and named in
`unknown`, with why: the runs record names no texts there, or no commit, or the
text that case ran is not kept. Your edit wrote it only when the record shows
every such case ran a text without it.
Neither is *no test covers it*:
the answer ends with a Record gap naming the test files
`variance select` runs for the file, under the suite's own `relations`, `ignore` and `before`. A `stale` frame and a `moved` range end the
same way.

## Read how fresh and how actual the answer is

The frame is numbering only. Which text each test file ran over, and when, is
said apart, because a partial run moves the record to its commit and every test
file it did not run keeps where it last ran: one answer can name a test file
that ran a minute ago over your text beside one that ran days ago over a text
that was never committed. Under the answer, after the frame line, the test
files it names are said in groups, one line each, a group the record holds no
time for first, then the oldest:

```text
The recorded lines of src/pay.ts are placed in its text as it is now.
src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; `pay` is the same in both.
src/pay.ts is the text the other test file named here ran over, in a run that landed 6 minutes ago.
```

- The frame line says nothing under `recorded`. A `stale` answer about the
  file or a line opens with it instead, as the reason it gives no line; under
  `--function` it adds that the parts no case ran are not said. Under `mapped`
  a part of the function no case ran that an edit touched prints as `edited`.
- A group is the test files one run last finished: it ran them whole, or the
  record held no cases of them. A later run in part (`-t`, a filter, a skip)
  names the cases it ran, so each named case is dated and compared by the run
  that last ran it, and a test file whose named cases last ran apart is said
  part by part on one line, newest first: ``src/pay.test.ts ran 'refunds' over
  this text, in a run that landed 1 hour ago, and its 1 other case named here
  over another text of src/pay.ts, in a run that landed 3 days ago, in which
  `pay` is the same.`` A run in part that kept no cases, or executed none of
  the file's, every one skipped, says it laid none, so each named case is
  dated by the earlier run. A test file the answer names no case of, and a case
  of one whose later run in part does not say which it laid (a record another
  tool wrote), is placed by the earlier run, its line spanning both times, and
  if only some of those runs ran over your text, which text its cases ran over
  is not known.
- Your text, `--text` or the file on disk, is compared by digest with the
  texts the runs record names for each run, else the committed ones at its
  commit. A group is compared only on the files its runs read: the asked file
  its cases entered or hold as a precondition, and under `--since` each changed
  file its cases are named for, entered or hold as a precondition. A file its
  runs never loaded says nothing of the text they ran over. The groups that ran
  over your text share one line; under `--since`, a group that ran over a
  changed file's text at the diff's base says so, with its time, never that
  it ran over another text; a group that ran over another text, or whose
  text is not known, is named. A file the group's commit lacks is said not to
  have existed where it ran; a commit or text this clone lacks leaves it not
  known. Every file a group read and its verdict is said.
- For `--line` and `--function`, a named group's line says whether
  that region is the same in both texts, gone from yours, or why that is not
  known. It is the same when the edit between the texts changed nothing that
  runs there, as when it only wrote a comment. Under `--function` it says nothing of the region when the record does
  not say which text its lines are numbered in.
- The time is when that run landed, spanned when a line says several runs. A
  commit's date is never used. A group the record holds no time or texts for
  says what it does not hold; a record seeded before landings holds no time,
  since the seed stamped it when it was copied. Runs outside a git checkout
  stand at one place, each dated by its landing, and only the one that wrote
  the snapshot is compared with its rows; an earlier one's text is not known.
  A test file read from a newer mainline record is dated and compared by the
  run that published it.
- A test file the runs record does not place, and every one when no runs
  record lies beside the snapshot or it is of another commit, is read where
  the record assumes it, at no time and over a text not known, and a last line
  says how many were. An answer naming no test file is dated by the test files
  that entered the file, and compared over it, else by every case it read, and
  compared over nothing, since none of them loaded it.
- `--since` says the same under its regions, each group over the changed files
  it read, with no region; a changed file not on disk is named first, and no
  test file is said to have run over it.

In JSON, `at` is the record's commit and `ran.stands` the groups: each a
`commit` (absent for a run outside a git checkout), its `tests`, `cases` (the
cases of its one test file when that file is said part by part), `landed`
(`first`, `latest`, and `runs` when counted), `partly` (the `commit` and
`landed` of each later run in part that may have run them: every one when no
case is named, else each that does not say which cases it laid),
`files` (the asked files they are compared on, when fewer than all), `text`
(`held` when they ran over your text of every file they are compared on,
`other` when they ran over another text of some, or over none, and under
`--since` `base` when they ran over no other text and the diff's base text of
some), `other` naming the files they ran another text of, `base` those whose
text at the diff's base they ran over, `absent` those that did not exist where
they ran, `held` those whose text is yours when not every one is, `region` (`same`,
`changed`, `gone` or `{ "unknown": <why> }`), `unknown` for why the rest's text
is not known, and `assumed: true` with `ran.assumed` saying how. `ran.unheld`
names the changed files not on disk, `ran.named` is `entered` or `read` when the
answer names no test file, and `ran` holds `tests` and `unread` in place of
`stands` when where they ran cannot be read; `ran` is absent under `--format
refs`. `moved: true` marks a `--function` answer and each `unrun` part an edit
touched, and `unheld: true` a file that is not on disk.

## Ask about the whole change at review time

```bash
variance covering --since origin/main
```

This reports every region the diff changed with the cases that ran it, and
counts the two findings a percentage cannot state: regions **no case ran**, and
regions **one case alone** ran. A changed test file is answered with the named
cases it declares, since it has no module row. A changed path the index has
nothing for is named as such, since *no row* and *no test* are opposite facts.
The files are the ones the change changed, from the merge base with the ref,
whatever the record holds of them: a change you committed and recorded is still
your change. The record's commit only says how to read each one. A line of the
change stands on the line the record holds it at, and a hunk from that commit is
the change's where it meets one of the change's in the working tree: one hunk the
change and main both wrote since that record is answered whole. A path is the
file: one the record's commit held no file by, added or renamed since, is listed
with no row and that reason, or `absentAt` under `--format json`, and its
coverage under the old name is read by asking `--file` with that name. With
nothing changed behind the ref, no record is fetched: each suite gives that as
its reason at exit 0, and `--suite`, or a repository with no suites declared, is
refused at exit 2. A ref that does not read as a diff is one `undiffed` refusal at
exit 2.

Asked from a failing test, `--since <ref> --cases <test file>` lists only the
changed regions those cases reached, each file with the commits since the ref
that changed it (first-parent, from git), and counts the rest in one closing
line, or `unreached` under `--format json`: `files` the record measured they did
not reach, and `unknown` it cannot say of (no row, a changed line outside every
recorded region, or a region that ran while its module loaded with no graph
naming who loaded it). A listed file carries its own `unknown` count. A region
the cases ran only in the text an edit replaced is a suspect, listed with
`stood: 'overwritten'` apart from `stood: 'entered'`, and counted apart. The summary counts what
it lists. When they reached none of the change, one line says so, and it says no
change the record saw explains the failure only while `unknown` is 0. A reached
file no commit changed is named as changed in the working tree.

```bash
variance covering --since origin/main --cases src/checkout/total.test.ts
```

A review agent reads the same answer with `--format refs`, and adds the base
branch's case index to see what the change did in files the diff does not name:

```bash
variance covering --since origin/main --against base/coverage.bin --format refs
```

- **lost** — cases ran it at the base, none do now, and every case that could
  have finished. Report it as a regression.
- **hidden** — the case that could have run it stopped. Report it as unknown,
  naming the stopped case, never as lost.
- **thinned** — one case runs it where several did; one case away from
  unwalked.
- **gained** — no case ran it at the base, and one does now.

A region under `Not measured` had a case that has not run since the code of
that file changed, as after a run of part of its test file. Report it as unknown, or run
that test file whole and ask again. A region under `Not measured at the base`
is run now, and the base marks a case that may have run it before: do not
report it as newly tested.

A region under `Not compared` ran at the base, or may be a region a case runs
now, and the diff does not say which region it is: an edit wrote or removed another of its name on the same lines, or
moved it onto a region of another path. Report it as unknown, never as lost, and read the regions of its
name in the file to see which one its cases run.

Regions the base branch changed after the base was recorded are left out and
named; do not charge them to the change.

Regions are paired through git's diff from the commit the base was recorded at,
so the clone needs that commit. When the base names no commit, or names one the
clone does not have, the command exits 2 with an `undiffed` refusal and compares
nothing. Fetch the commit (`git fetch origin <sha>`) or check out every commit
(`fetch-depth: 0`) and ask again; do not read the refusal as *nothing moved*.

Without a base record, `--cases last` compares the last run with the one before
it, which answers *what did my last change do to the cases*. It needs the last
run at an earlier commit: a second run at the same commit that re-ran a test
file is refused the same way, so commit before you compare:

```bash
variance covering --file src/checkout/total.ts --cases last --format refs
```

## Before a change: what to read and what is unguarded

`variance grow` reads the same record for the files a change is in and sorts
their regions. Every file has a module row, for the lines no function holds;
the other rows are its functions, each its own row however deeply it nests,
plus any branch or loop of a function the record says something different of:
another kind, or another reach, such as a `hole` in a function nobody could
have reached. Each suite's record is read, and a file's lines are said in the text of
the first suite that recorded it: a record made at another commit joins it
through the diff between the two, so an edit that renumbered a branch never lends one region's
cases to another, and a region only that record's text holds is a row of its
own. A region a test of its own package ran is *to read*.
Its own package is the nearest manifest directory, the rule `covering
--in-package` uses, so a test is own only under the same `package.json`. The
row counts the cases of its own package that ran it and the test files of other
packages that did, and cites up to `--limit` of its own cases (three by
default) as `t1`, `t2`, ..., by test file: the nearest file first, then the
file more of whose cases ran the region, then by name, each file's cases in
the order `covering` lists them. It says how many more ran it when it cut the
list.
Each test is listed once after the regions, with its `variance story` command.
The record shows that the test ran the region, not that it checks the result:
read the test to decide. Every other region is *unguarded*: `foreign-only` when
only tests of other packages ran it, `loaded-only` when it ran only as its
module loaded, `unknown` when the record cannot say, and `unwalked` when no
test ran it. An `unwalked` row whose reach is `hole` is one a case that could
have reached stopped before. While a suite asked about was not read, loaded
the file without instrumenting it, or was recorded before the file existed,
its cases may run any of these, so each is
`unknown`: its `unread` names the suites and what the records read say of it. `--suite <name>` asks about that suite
alone. The same holds when a suite's case ran an older text of the file and the
diff does not say which region is the one it ran: the answer's `unsettled` names
that region at its recorded lines, and each region it may be now is `unknown`,
its own `unsettled` naming the suites, unless another suite's record ran it. Run that suite again to place it.

```bash
variance grow --file src/checkout/total.ts --function applyDiscount
variance grow --since origin/main
```

`--function`, or the lines the diff from `--since` changed, mark the touched
regions. A function `--function` names brings every region under it. A
changed line touches the regions it is in, but not one around a function the
line is inside: a module row, or a function around a nested one, is touched
only by a line outside every function in it. A function the diff touched
brings its branches and other parts, and not the functions nested in it,
whose text did not change. A region that
shares a case with a touched one is a `neighbour`. An unguarded touched region
is marked `red`: write a test that fails before the change. An unguarded
neighbour is marked `pin`: write a test that passes now and keeps what it
does. Asked with no `--function` and no `--since`, `grow` names no change, so
nothing is touched and every unguarded row is a `pin`. Unguarded rows come
first, ranked by boundary: a row in a touched region's package before one
across it, then touched before neighbour before the rest, then a row in a
touched region's module, its file, before one in another module of the
package, then by foreign traffic and parts. Role sits between the two
boundaries because under a change a row that is neither touched nor a
neighbour licenses no test. Each
has an id that is stable between runs on unchanged code. When there are none,
the answer says `unguarded: none`; when every one is `unknown`, it opens with
their count instead. Under `Unknown:`, a suite that measured no line of those
rows is named, with `--suite` to ask again: it reads the suite the test is
written in alone, which places them; when that
suite is the one named, run it first so its record measures the file. An `unknown` row follows every other
unguarded row, under its own heading: the record cannot say whether a test ran
it, which is not the same as no test running it. An unguarded function that
returns no value and assigns, updates or deletes a module-scope binding or a
member of one, or calls the global clock (`Date.now()`, `new Date()`,
`Date()`, `performance.now()`), random source (`Math.random()`,
`crypto.getRandomValues()`, `crypto.randomUUID()`) or `fetch`, read bare or
through `globalThis`, `window` or `self`, without handing the result on, is an
*observability hole*: no test can see what it does, so its move is `expose`,
never a test to write. Each line under its row names the effect and the move
that would expose it: return the value it writes for module state, and take
the clock, the random source or `fetch` as a function argument for the others.
A write a test can still see is no observability hole: one to an exported binding, or to a
binding a function that returns a value or is exported reads, in its own body
or a callback inside it. A write to a member of an imported binding is that
module's state, not this one's. A read is handed on only to a call of an
import of the repository's own source, a parameter, a declared function or a
function the module binds to a `const`, which a test can replace, directly or
through a local it was kept in first; handing it to a package's import, a
global or a module value, as `Math.floor(Math.random() * n)` does, is not. A
read in a parameter's default is the seam itself, not a direct read. A
parameter, local or import of the clock's, random source's or `fetch`'s name is
not the global. What a function does is read in the text the record of its
rows was cut from, so the row and its effects come from one text, and only in
a JavaScript or TypeScript module: a Markdown file, or one the text no longer
holds, has no functions to read. The observability holes
are listed under "Observability holes", after the unguarded rows; one the
record cannot place stays under "Unknown". `--format json` keeps them in
`unguarded`, each with `move: "expose"` and its `unobserved` effects, and the
last line counts them apart. An asked file whose effects were not read, because
that text could not be read or does not parse, or holds no function where the
record has one, is named on a line of its own, and `effectsUnread` in the JSON: a row of it may be an observability hole offered as a test. Under `--since`, a changed
line no region of the record holds, such as a function written after the
recording, is said there too, per file: `changed since the record; no region
of the record holds lines a–b`, and `unplaced` in the JSON. A neighbour its own tests run
licenses no move: after the rows to read, one line each under "Neighbours with
own tests" gives its place, kind, name, how many own cases ran it and how many
test files of other packages did, and `--format json` keeps its tests. A `--function` that names no recorded
function or scope is refused, naming the functions the files have; ask with
`--file` alone to see every region. Under `--since` every changed file is
asked, and the record decides: a file it holds through its built output is
read, and the rest are named on one line after their count, every one of
them, since the asked files bound the list. A file no suite instrumented has
no line recorded, and is named on a line of its own as not instrumented. A
test file is not code a test guards: the record holds its cases, not its
lines, so it is named once on a line of its own with how many cases it
declares, and has no row. When no record holds any asked file, `grow` refuses as
`covering` does, and when every one it holds is not instrumented or a test
file, it refuses naming the file. `grow` reads no run history: it prints no comparison,
freshness or gap. The last line counts the rows by kind, and the same record
prints the same bytes.

Given a folder rather than a file, `grow` answers about every function under
it: `packages/cart`, `packages/cart/src`, or `.` for the project. It lists them
longest first, then by file and line, the first 20; a narrower folder lists
the rest. Each row gives the function's lines, its own and other packages' cases,
what its stories say it was handed, and how many breaks a kept `proves` verdict
judged in it and how many survived. Below the list, `Not read:` counts the
functions no story reached, with the test files whose stories would read the
most of them, and the files no `proves` verdict judged, each with a `variance
proves` command for a test file that ran it; `--limit` says how many names
each of those lines gives. Above the list, a
`Grade` line gives the median grade of the folder and the functions at each grade,
`F` to `AAA`, then the scopes under it: each function is `F` when no case entered
it, `E` when its own region was, `D` when half its regions were and `C` when all
were, and its row says the one requirement it misses and the lines no case
entered. A scope's grade is the median of the level below it, the lower middle
one between two; `--target <grade>` lists scopes below that grade, critical
before standard. See [scope colours and roles](../../variance-testing/references/judge-a-project.md)
for how to declare a colour or grade test support. A folder takes no `--since`,
`--function` or `--closes`, and a folder that holds no file a recorded run
loaded is refused as a folder, not as a file the run never loaded.
See [kept breaks across test layers](../../variance-testing/references/proves.md#read-a-break-across-test-layers)
for the per-break verdict and file count.

`--entered-by <test file>` answers the same way about the functions a test's
cases entered rather than those under a folder: every case of the file, or the
one `--entered-by <test file>:<name>` names, chosen as `ask grep --test --name`
chooses it. A journey is its spec file: `--entered-by e2e/checkout.spec.ts`.
The header says how many cases it read, and `Not read:` names the cases that
stopped before they finished, whose run the record holds only up to there. A
test no record holds a case of is refused with the reason, and the names of the
file's recorded cases when it names one they do not hold. `--entered-by` takes
no `--file`, `--since`, `--function` or `--closes`; `--test` stays the case that
closes a region under `--closes`.

The header counts held, gap and unknown steps across the recorded functions,
including those outside the displayed rows. A step is one function the case
called. A step is held when every asked fine break has a current proof in
some declared suite kind and at least one such proof exists. A whole-region
stop supplies reach evidence. A judged fine break with a gap, or a
whole-region break that every reaching case survived, makes the step a gap.
A missing judgment or a saved verdict from before `proves` recorded which
breaks it asked leaves an otherwise undecided step unknown.
For a displayed gap, read the recorded suites and test files that entered
its function. An unknown step can include a follow-up `proves` command where
the record can name one. To check arrangement or call order, use a break that
changes that effect.

Under `--function`, a "Values" section follows the tests. It covers each
touched function, and for each one it says what its cases were handed and
which classes of value none handed that the function's own code tells apart.
The handed values come from the `handed` notes in the stories of the cases
the record says ran the function. Each value is read as a class:
- numbers: `0`, `neg`, `num` and `NaN`;
- strings: `''` and `str`;
- arrays: `Array(0)`, `Array(1)` and `Array(n)`;
- `true`, `false`, `0n` and `bigint`;
- `undefined` and `null`;
- for any other object, its kind.

For each handed parameter class, Values names the nearest measured test file
that handed it, using the same import hops as `covering --hops`. A class
handed only farther away names the nearer file that `covering --line` records
for the guard. The nearer cases must have complete stories from their last
recorded run. Their recorded inputs would take a different outcome at that
guard. Line coverage measures entry into a region. A short-circuited
expression inside the region can still go unevaluated. When a nearer test
enters the function but no nearer test covers the guard line, the answer says
so. Older stories still contribute to the Values counts. Playwright page
stories and file-grain recordings from Vitest or Rstest browser mode leave
locality unknown. A story without a matching recorded case run or a file
with unmeasured hops can also leave the comparison unknown. Use the nearer
file as a place to try an assertion, and verify that it catches the behaviour.

The candidates no case handed are:
- the rest of each handed class's family;
- the literals the function compares a parameter with, and the number just
  across a number that `<`, `<=`, `>` or `>=` compares it with;
- the same for a number its `.length` is compared with, named by the length, such
  as `length 101` for `name.length > 100`: a string or an array, as the cases
  handed, and a string where they handed both. No length is named where a story
  cut a handed string short, where a handed value has that length, or where a
  class of the family says as much, such as `Array(n)` for `items.length > 1`;
- `undefined` and `null`.

Each candidate is put to the function's guards on its parameters:
- a condition (`if (s)`, `!s`, `&&`);
- `??` and `?.`;
- a comparison with a literal, of the value, its `typeof` or its `.length`;
- a member read of a path, which throws on `undefined` and `null`.

A path is the property or element one level below a parameter that a guard
tests, such as `o.constructor` or `key[1]`, or that a local holds when it is
never written, as `const ctor = o.constructor` holds it, or as `const {
returnFocus: r = false } = props` holds `props.returnFocus`. A guard of such a
local is the path's wherever it stands, in a callback or a function returned
too, and a default compares the path with `undefined`. It is listed under the
parameter, with the classes the stories noted at it, and it is read from what
the function was handed, as an own data property up the prototype chain, so no
getter or proxy trap runs for it. A story in a browser page reads no path at
all. Where a case noted the parameter, other than `null` or `undefined`, and
not the path — a getter, a proxy, or a page — the path says how many cases
did, and names no class as not handed, since what those cases held there is
unknown.

A value no parameter holds that a guard tests is listed too,
once for each place a guard reads it, with the classes the `returned` notes
say it was there. A call tested with no local between, `read() ?? fallback`,
is listed as `read()`, with what it returned. One only a bare condition tests,
`if (has(v))` or `!has(v)`, has no such row, since the branch it took says its
truth; what it tests a string by is read in parts, below. A local the function declares is
listed by its name, with what it held where the guard read it, whatever wrote
it before; one declared once from a call, `const parts = split(value)` or with
`await`, and never written again, is listed as `parts = split(value)`, with
what the call returned. A member read of such a local, `o.k`, is a guard of it,
which throws on `undefined` and `null`, unless another guard already tests the
local. Its candidates are the classes it never was, put to its guards as a
parameter's are, without a nullish one the file itself never makes it:
`Object.keys(o)` and a local that only ever holds an object literal are asked
for neither `undefined` nor `null`, and `Object.getPrototypeOf(o)` is asked for
`null` and not for `undefined`. What the file does not settle keeps both: a
parameter, a property, a destructured name, an awaited call or a call to a
function of the project's own. So does a value a story noted holding a class
the file says it never is, as under a test that mocks `Object.keys`.

Each class comes with the [fast-check](https://fast-check.dev) arbitrary that
generates it and no other, as source to paste into a property:
- `0`: `fc.constantFrom(0, -0)`;
- `neg`: `fc.double({ max: -Number.MIN_VALUE, noNaN: true })`, every negative
  number, `-Infinity` included;
- `num`: `fc.double({ min: Number.MIN_VALUE, noNaN: true })`, every positive
  number, `Infinity` included;
- `NaN`, `''`, `true`, `false`, `0n`, `undefined`, `null`: a `fc.constant`
  of the value;
- `str`: `fc.string({ unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code)), minLength: 1 })`,
  any string of UTF-16 code units, lone surrogates included;
- `Array(0)`, `Array(1)`, `Array(n)`: `fc.array(fc.anything(), …)` of length
  zero, a new array each run, of one, and of two or more;
- `bigint`: `fc.bigInt()` without `0n`, between `-(2n ** 255n)` and
  `2n ** 255n - 1n`, fast-check's default bound;
- `function`, `symbol`, `Object`, `Date`, `Map` and `Set`: a generator of that
  kind;
- a compared value: its `fc.constant`, also where the value is named by its
  class, as `num = fc.constant(7)` beside `n === 7`, and where it is the
  class's own sample, as `0 = fc.constant(0)` beside `n > 0`;
- `length 101`: a string, or an array, of exactly that length, a string's
  counted in UTF-16 code units as `.length` counts them.

An arbitrary generates its whole class, not one side of a guard that splits
the class: `num` beside `n < 10` generates `10` as well as `1`. Constrain it
by the guard, such as `fc.double({ min: Number.MIN_VALUE, max: 10, maxExcluded: true })`,
or filter it, to keep a property on the path the guard sends it.

Any other kind of object, a class among them, has no arbitrary, and is named
without one. The text gives the arbitrary beside each class no case handed, as
`0 = fc.constantFrom(0, -0); neg = …`. `--format json` gives it on every class,
handed or not, as `arbitrary`.

A candidate a guard sends where no handed value went is listed with that
guard and its line. `NaN` at a comparison that orders a number against a
numeric literal, such as `n <= 0`, is listed with that guard too, as unordered where it
goes the way a handed number went: it fails the comparison and its opposite
both. The empty string or array, at a comparison that orders a length
against a bound no literal spells, such as `index >= second.length - 1` in a
function nested in the one `second` is handed to, is listed as empty at that
line, on the outer function: whatever the bound, no length is below it. An
infinity, `Infinity` or `Number.POSITIVE_INFINITY`, is no such bound, and a
guard that compares the length with a literal and lists the empty one keeps
it at its own line. A
local's length counts too, as `lines.length > maxLines` lists `Array(0)` for
`lines`, returned or held, beside the nullish two its member read there tells
apart. The guard is shown with the length on its left. A member read with a
fallback, such as `(ctx.request as Request)?.method || 'GET'` or the same with
`??`, tests what it is read of. Where every handed value is a primitive without
that member, so no case read one, `a value with .method` is listed at the line of
its first such read, with no arbitrary. A handed object, whatever it
holds, a handed `undefined` or `null`, or a string the record cut short leaves
it out. A falsy candidate that a condition or `??` sends where a handed falsy
value of another family went is listed as read as that handed class.
`undefined` and `null` are one family: where one of them was given and every
guard this section reads of the value sends both the same way, the other is not
listed, so `options ?? {}` that was given `undefined` does not list `null`.
Another guard that tells them apart, such as `options === undefined`, brings it
back. A candidate no guard tells apart is left
out, so a parameter no guard reads lists only its handed classes.

The candidates of a function are listed in one order. First come those of a
value the stories saw in more kinds: nullish, boolean, number, string, array,
bigint, or any other kind by its name, such as `function` or `Object`. A local's kinds are counted over every place a guard reads it, two locals that
share a name apart, and a call's at its own place. In the JSON, a local's entry
carries `binding`, where it is declared, such as `base@2:7`. A value seen in several kinds comes from something the
function does not control, such as a lookup, a store or a caller's data. Then
those a guard sends where no handed value went come before those read as a
handed class, and then they come by line. A candidate is listed once for one
parameter, local or call, at its first place in that order, however many guards
tell it apart. One that a case gave a local at one guard and none gave it at
another is listed at the other. A parameter or value whose candidates
another's part is listed again, with its handed classes, for each run of its
own. One that lists no candidate stays just before the one listed after it. When no story reached the function, the line names each parameter
as unread. It also names the test files of the cases that ran the
function, to run with `VARIANCE_AUTHORITY_STORY=1`.

A class says a string was handed, not which one. So where a function tests a
handed string against a list, a pattern, a prefix, a suffix or a substring that
the module spells out, the test is replayed on every value the stories noted,
whole and again without each of its parts. A part whose absence changes no
answer gets a row under the parameters, with its line:

```text
line 14, payloadMethods.has(method.toUpperCase()): no noted value needs 'PATCH', .toUpperCase(); computed, would answer differently without: 'PATCH', 'patch'
line 78, contentType.startsWith("text/"): every yes came from one value, so no case tells the test from === that value; computed second yes: 'text/x'
```

- A part is a member of the list, an optional piece or an alternative of the
  pattern, or a string method the value passes through on its way to the test,
  such as `.toUpperCase()` or `.split(";").shift()`.
- A `computed` input was worked out from the module's text and replayed there.
  It is a value to hand the function, not one a case handed, and an earlier
  branch may answer it first. `the same` means each member is its own input.
- A part no computed input tells apart gets no row: it may be redundant.
- A string method whose result the function also uses outside these tests gets
  no row.
- A note cut short, or of a string with a line break in it, is asked only what
  its start settles. A row it might refute is withheld, and the others count it
  as not read whole.

A row says that no noted value makes this one test answer differently without
the part. Another test that shares the list or the pattern may still need it,
and a value that an earlier `return` answered is replayed all the same. The row
does not say the code is wrong. Hand the computed input to the function through
a test, and assert the result the requirement names.

No row is given for a pattern, a prefix, a suffix or a substring that no noted
value matched, for a list or pattern the module does not spell out, or for a
member such as `o.kind` that no guard of the function tests, since no story
notes it. A pattern is not replayed when it holds a lookaround, a back
reference or flags inside a group, when it is global or sticky, or when a string
that fails it can be tried in too many ways, as with `(a+)+` or four open
repetitions in a row. A value changed in place before the test, by a call,
`Object.assign` or an alias, is replayed as it was handed.

Then the function's calls are read as states. A call is one `handed` note, and
its state is where each guard, in line order, would send what it was handed: `truthy`
or `falsy`, `nullish` or `held`, `true` or `false`, `throws`, or `unread` where
the note does not show what the guard reads. Each state a call reached is
listed with its cases. The possible states are every combination of the ways
one parameter's guards can go together, as a handed value or a candidate sends
them. Each possible state no call reached is listed after them, fewest changed
parameters first. It names the reached case it is nearest and the class to
hand it otherwise, such as `like charges, but n=0`: a class that sends the
guards no other way, else a value a case handed. No more are named than
`--limit`, and the rest are counted. Each is a candidate for the next case, to
confirm against the code: the guards are read on the values handed, not on the
path the call ran, and one by one, not by what encloses them. So a guard past
an early return or a throw is read for a call that never reached it, in a state
reached and in one listed as not reached, which no call may be able to reach.

A guard on a path below a parameter, such as `store.status`, is an axis like
one on the parameter: an object handed again may hold another state there.
Below a parameter that holds `null` or `undefined` the call throws on reading a
path, so no state is listed that holds a value there.

For a function that reached two states or more, the moves between them follow. A
move is two renders in a row of one mounted component, or two calls in a row in
one case handed one object at the first parameter a guard reads below, in
different states, where one of that object's own paths changed:
`moved from truthy, falsy to falsy, falsy: shows the orders once they load`. Two
separate renders in one case are no move. Then each move between two states a
component was in that no case made is listed, up to `--limit`, and the rest are
counted: `no case moved from truthy, falsy to falsy, truthy`. It is a candidate
too: a case that renders the first state and updates the same component to the
second, if the app can. A render React started and then dropped counts as a
render. Moves are read only where the story says which component instance was
rendered, which needs `@variance-authority/react/story` in the suite's setup
files, a `document`, and React's development build. They are not read for a class
component, one bound to no name, or a call handed no such object, nor where
the case ran in two pages, which each number their objects from one, nor
where a loop folded in the story holds the function at two steps, whose passes
the story gathers by step and not in the order they ran:
the answer says `unread`, which is not "no case made it". A move is `unread` too
where a step changed none of the object's own paths, so another argument, such
as a config handed beside it, may be what moved, and
where a case may have made it in what its story does not show: the story dropped
or cut short what it recorded, the component was mounted in an earlier case, or it
called itself in the render.

`--format json` keeps all of this in `values`, the parts of a test in each
function's `parts`, and the states in its `states`, with the moves in
`states.moves`.

With neither `--function` nor `--since`, no change is named, and the
"Values" section covers every function of the asked files instead, for a
look at a whole area before any change:

```bash
variance grow --file src/checkout/total.ts,src/checkout/tax.ts
```

The functions come in file and line order, and under each only the classes
none handed are listed, each with its arbitrary. No more functions are listed than `--limit`; the
rest are counted, as are the functions whose guards tell apart nothing no
case handed, and the functions no story reached, with the test files to
record them from. `--format json` keeps every function and says
`"every": true`. The order says nothing of where a bug is likelier.

`grow` runs no test: run `covering` or the suite after you write one.

### Does the test close the region?

After you write a test against an unguarded row and run it so the record
holds it, ask `grow` about the same area with the row's id, the test, and the
line of the assertion that reads what the region produces:

```bash
variance grow --file src/checkout/total.ts --closes 4ff790cad4 \
  --test 'src/checkout/total.test.ts:total > refunds a voided line' \
  --cites src/checkout/total.test.ts:42
```

The answer is `accepted` or `rejected` with one reason, read from the records
and the test file. Nothing runs. Two records answer it: the mainline record
your checkout's record was laid on, which the ledger beside it names, is the
base, and your checkout's own record is the change. The region, its move and
the counts before are read from the base alone, so every test you added to one
region is judged alike, whatever order you wrote, ran or ask about them in.
The base must say the region stood unguarded: a region it holds no row of
counts only where its commit held no file by that name, your change wrote the
region since, committed or not, or a whole run of the suite loaded none of its
file. Take the
same `--file`, `--since` or `--function` you asked `grow` with, and the id it
gave. `--test` names the case as the record does,
`<describe> > <title>` for a case inside a `describe`.

Three answers are refusals, exit `2`, with nothing on stdout, since the claim
is not judged:

- no region of the area has the id: ask `grow` again with the same area;
- a suite's record names no mainline record it was laid on, the one it names
  is not kept on this machine, or the record read is the primary checkout's:
  each such suite is named, and whether the region was unguarded before the
  change is not known, so nothing is accepted. Only a suite declared with
  `"carry": "share"` lays a checkout's first record on the mainline's, so a
  claim read from any other suite is refused;
- the base does not say how the region stood: it holds no row of it while its
  commit held the file and your change did not write the region, it ran part
  of the suite and not the file, it loaded the file uninstrumented, it says an
  own test ran the region over a text an edit wrote over, or git says your
  change moved the file from another path. A suite whose record could not be
  read for the area is not read on the base either, so a claim on a region it
  holds is refused: ask with `--suite` to leave it out.

A claim the gate judges is `rejected` with the first of these reasons, in the
order they are checked, or `accepted`; the word before each is its `reason`
under `--format json`:

- `unrecorded`: the record holds no case by that name: the answer names the recorded cases
  of the test file whose names end in `> ` and the name asked, or else one a
  typo away. With none, run the case first. This is checked before the
  refusals about the base;
- `guarded`: a test of the region's package entered it on the base: it was guarded before
  the change, and no test closes it;
- `unexposed`: the region is an observability hole: no test can see what it does until it
  is exposed, so expose it first and then write the test;
- `uncited`: no `--cites`, or a test whose `it` cannot be placed or read;
- `outside`: a cited line outside the test's own `it`;
- `missed`: the record does not show the test entering the region;
- `foreign`: the test belongs to another package, and `grow` counts only the region's own;
- `stale`: its run read another text of the test file, the region's file or a file it
  entered than the checkout holds, named with those files. Run it again;
- `passing`: a `red` test passed an attempt on the code as it is: it pins nothing the
  change does;
- `unknown`: the record does not say how the test ended, since absent is not
  empty. That is a run whose text cannot be placed, as when no runs record
  lies beside the record, a `red` test whose last attempt was no reported
  failure (a skip, an interrupted run), or no kept attempt at all. A record
  keeps every attempt its runner reported, the one attempt of a case run once
  included, and a record written before it did keeps none;
- `unstable`: any other test, a `pin` most often, had an attempt that did not
  pass, a retried one that left no row included.

How the test ended is read from the attempts each suite's recorded run kept,
in the suites whose run shows it entering the region, never from another
suite's run of it, and only from a run over the text the checkout holds. Those
are the runner's attempts; no other run is read. A `red` test is accepted on a
failure its runner reported, `failed` or `timedOut`.

An accepted test is named with the id it closed, and `grow`'s counts on the
base and on your record. `accepted` says the test ran the region and ended as
its move requires, and, as with every row, not that it checks the result.
Whether the cited line truly reads the region is your claim. The answer prints it and
checks only that it lies inside the test. An accepted test exits `0`, a
rejected one `1`. Delete it or change it, run it, and ask again.

