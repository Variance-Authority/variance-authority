# Judge a project's tests

How good the tests of a project or a package are, with no change in hand. The
answer names the tests that would let a defect through, and shows it for each.
Coverage alone is not that answer: it says what ran, not what would be noticed.

Ask the questions in this order. Each one narrows where the next one looks.
Measuring changes no tracked file: work that needs an edit happens in a
throwaway copy of the checkout, and tests are written only when the person asks.

## 1. Which layers are there, and which have a record?

A layer is a kind of test the project runs: unit, integration, component,
browser, visual. `variance coverage` lists each recorded suite with its kind and
the commit it was recorded at. Compare that list with the test commands the
project declares. Write down each suite's kind and command, including commands
with no record. Use a suite's declared kind. For a command without a declared
kind, identify the boundary its tests drive. A runner can run several layers.

| Signal | Move |
|---|---|
| A suite has no record, and `variance.config.json` gives it `"carry": "share"` | `variance share --suite <name>` fetches the mainline's, with no run |
| A suite has no record and is wrapped | Run it once |
| An answer is `stale`, or recorded some commits before `HEAD` | Run the suite again |
| A suite is not wrapped, or cannot run here | List it as not judged, with the reason |

**Go on when** every suite has a record or is listed as not judged. A shared
mainline record is enough to measure; only a suite a change has touched since
needs running again. [Fill a gap](../../variance-authority/references/recording-gaps.md)

## 2. What does each package and each layer run?

```bash
variance coverage --packages
variance coverage --suite unit --packages
```

Fill one table, a row for each package and a column for each layer, before you
look closely at any one place. The rows come from the packages the workspace
declares, not from the record: a package no suite runs, a plugin folder with no
tests and source in another language are rows too, marked not judged. A project
with one package takes its top source folders as rows. `one kind alone` counts
what a single layer runs, and `recorded by no suite` the folders none does.
An `own` share is over every source file in the package's folder, generated
and helper files and files no suite loaded among them, so what it leaves is not
yet untested behaviour. `nothing` is what no case called into, files no suite
loaded included and code that ran only while its module loaded; `not in band`, under a band, also holds what tests outside the band
ran, so a never-run finding is read from the answer without a band. Name the
files a share leaves before you report any of it as never run.

**Go on when** no package and no layer is missing from the table. A region no
case ran is a finding as it stands; the next questions are about what ran.

## 3. Which places to look at?

A place is chosen by a measured row of an answer, never by where a user or a
caller comes in. For each package, ask its outermost recorded layer: browser
before component, component before integration, unit when it has nothing else.

```bash
variance coverage --suite e2e --from packages/cart --fan-in
variance covering --file packages/cart/src/checkout.ts
```

Name the package's outermost suite and its folder. `--from` starts at the entry
points the package declares, so a package with only unit tests is read from what
it exports. Its `source:` line says when it found none and took every file; take
the rows as they stand then. `most regions only one test file ran`
lists the files that layer holds by a thread; take the top ones that carry the
package's own behaviour. `covering` names the cases of every layer that ran
them. The titles of those cases say what a place is for; they do not choose it.

Take a few places from each package before a second round in any.

To see a package's functions in one list, give `grow` its folder:

```bash
variance grow --file packages/cart
```

It lists them longest first, each with how many of its package's cases and
other packages' cases ran it, whether a story said what it was handed, and how
many breaks of it a kept `proves` verdict says survived. Under the list it
counts the functions no story has read and the files no `proves` verdict has
judged, with the command that would read each. `grow` runs nothing.
Read [each break across declared suite kinds](proves.md#read-a-break-across-test-layers)
for proof witnesses and the number of test files that notice it.
Each function carries a grade from the record alone, `F` when no case entered
it, `E` when its own region was entered, `D` when half its regions were and `C`
when every one was, and the one requirement it still misses, with the lines no
case entered. A module is graded by the median of its functions, a folder by
that of its modules, and the project by that of its folders: between two middle
grades the lower counts, and each scope says how many functions sit at each
grade, so a median does not hide the `F`s. `--target <grade>` lists only the
scopes below that grade, critical before standard, then by path within each colour. A function's
length is the size of the place, not a measurement of how well it is tested.

Set scope colours in `variance.config.json`. Add ordered rules to `grow.slices`,
such as `{ "glob": "src/layout", "colour": "flexible" }`. A glob is
relative to the repository root. Both `src/layout` and `src/layout/` apply
to the directory and the paths below it. The last matching rule takes
precedence. Flexible scopes
keep their grades and stay out of below-target results. Their function rows
omit the next grade requirement and per-break follow-up queries.

Without a declaration, a module is critical when a root in the published
code map reaches it and a conventional `fix` commit changed it since midnight
UTC 14 days ago. A package is critical if it has such a module. Scopes with
complete evidence and no such fix read as standard. Incomplete history or
unavailable roles can leave the colour unknown. They do not cancel a declared
colour or positive evidence of a recent fix with known root reach.

`grow` reads file roles from the last published code map. Publish changes to
the map and source index with `variance index`. The code map excludes tests
from grades. Grade a file reached only by tests by naming its
repository-relative glob in `grow.support`. Where a file's role is unavailable,
its execution-based grade is provisional. That marker also applies to scopes
whose counts include one of those files. A recorded file that git ignores,
such as built output a run loaded, is in no grade, and the answer counts
those it left out, or says that git did not answer.

To judge an experience rather than a package, give `grow` the test or journey
that walks it: `variance grow --entered-by e2e/checkout.spec.ts` lists the
functions its cases entered in the same rows, and `:<name>` after the file
narrows it to one case. Read the held, gap and unknown counts for its
recorded steps. Use the suites and test files listed for a gap to choose
which cases to read. A flow's wiring or order needs a break that changes
that effect.

**Go on when** every place carries the row that chose it and its number, such
as `checkout.ts, 42 regions only one test file ran`. An entry point, a file
name or a guess is not a measurement. The rule goes in the report, and a sample
is called a sample.

## 4. Would a test notice its code broken?

```bash
variance covering --file src/cart.ts --line 42 --suite unit --format json
variance proves --file src/cart.test.ts --source src/cart.ts -- <the command that runs and records that file>
```

`--source` keeps the ask to the place you chose; a whole test file can take many
minutes. `proves` breaks only the regions a test of the asked file entered, so
ask it once for each test file of the layer `covering` names for the place: a
break survives only where it survived every ask that tried it, and the place is
judged only where each of its regions was tried. Read the canary first, as
[the steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken) say. It breaks the code under any runner whose files Node reads, and
under Rstest and a `vite build`, whose bundlers read source themselves, through
the recording that hands them the broken text.

| Row | What it says |
|---|---|
| A whole region's break `failed` | The test needs that code to run. It does not say the test checks the result |
| A fine break `proven` | A check read what the break changed |
| `survived` | The test passed with the code broken: a candidate, when no test the command ran failed on it |
| `noticed by code` | Code stopped the test, in the source or on a line of the test, and no check rejected the value: neither strong nor weak |
| `not broken`, `hung`, `not judged`, `not reached` | Not asked. Never count it as strong or as weak |

**Where `proves` tries no fine breaks** or leaves the result unjudged,
use a throwaway copy with its own install and build. For each place chosen
in question 3, run the tests `covering` names for that line. First add a
throw there and check that the failure points to it. A passing test might
have missed the edit, expected the throw or caught it. Use a trace or an
assertion to verify what ran. Leave the result unjudged if you cannot
confirm the probe worked.

Remove the throw, change one condition, operator or value, then rerun
the same tests. Rebuild first if they load compiled code. Keep this check
to the places you chose.

A `survived` row may come from a test that loads built output while `proves`
broke the source. Use it as a lead for a plain replay. Read the test's imports
to find the build it loads.

**A candidate counts when** the exact source edit changes something a caller
can see and passes every test file of its layer that `covering --line --suite`
names for the edited lines. Ask once for each suite of that kind. Read the full
file list with `--format json` or follow every page of the text output.

Start a [findings row](#7-the-report) when you choose the case. Copy the
repository-relative test path and full case title or ID from the baseline,
the reach check, or the `Tests that survived a break` line of a `proves`
answer. Keep the parent suite names. Fill in the source path and
line, literal edit, and commands and results as you replay. If a script calls the
runner, record the command with its resolved file and case arguments
alongside the result.

In the throwaway copy, use the project's own runner with the Variance wrap
removed: export the config `withTestSelection` wraps as it is, and run the
runner's own command, not under `variance`. When it reads built or served code, use the project's normal build or
serve steps for each source version and check that the runner uses that version.

1. Run the original source against every file `covering` named, with no case
   filter.
2. Verify that the named case reaches the exact expression or branch. For
   example, run the case alone with a temporary distinctive throw at that
   expression and check the failure names the case and the throw. If the code
   catches the throw, log a distinctive marker there and check for it in that
   case's output. Attribute the hit to the case's own execution. A hit from
   collection or shared setup only shows that phase ran, and a file can cover
   the line through another expression.
3. Remove the probe, apply the exact edit, and rerun the same command as in
   step 1. Both runs must exit successfully. Every required file and every
   case that passed at baseline must run and pass with the edit. Match cases
   by file and exact title, or by runner ID if titles repeat. Mark an ambiguous
   match not judged. Record any missing case with its file and title beside the
   replay result.
4. Check that the named case reaches the edited site under the full edited-run
   command. Use a trace or a temporary marker that lets the expression proceed.
   If it needs a separate run, keep the same edit and case scope and require
   the same passes as in step 3.

Use these steps for hand breaks and `proves` survivors. Mark the candidate
not judged when a baseline-passing case drops out or the exact edit or its
reach could not be established. A test that reads as if it checks nothing, such
as an `expect` with no `await`, is a candidate only after that run: a rejected
promise can still fail the run.

When the task includes fixing a gap, see
[where to close a survivor](proves.md#close-a-survivor).

## 5. Which inputs did no test hand over?

```bash
variance covering --file src/cart.ts --function removeItem
VARIANCE_AUTHORITY_STORY=1 <runner> src/cart.test.ts src/checkout.test.ts
variance grow --file src/cart.ts --function removeItem
```

Ask this of the chosen places whatever question 4 could judge: a test can check
its result well and still never hand over an empty list. Record only the test
files `covering` names, then read the "Values" section of `grow`. Without
[stories](../../variance-authority/references/story.md) it says `unread`.
Follow [the input replay](#6-does-another-layer-hold-it) when the story cannot
show the values.

**A class counts when** a caller can reach it and you can name the line that
treats it differently, and the cases that ran that line without it.

## 6. Does another layer hold it?

Ask `variance covering --file <path> --line <n> --format json` for the cases
of every suite. Use the full range when the edit spans several lines.
Treat a suite the text names on its `Not loaded by` line, or one JSON gives as
`"refused": "unloaded"`, as evidence that no case reached the file when the whole
suite ran and every expected case passed on the current text, and the recording
setup would record the file if it ran. If the run was partial, a case stopped
or failed, or the record's freshness or scope is unknown, mark that layer not
judged.
A `proven` row that `proves` gives a case of another layer on the same break
holds it there, as [its steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
read `proven`; it needs no replay. For a `survived` row or a hand break in
another layer, use the plain-run steps from
[question 4](#4-would-a-test-notice-its-code-broken): run the original and the
exact edit under every file `covering --line --suite <suite>` names. Verify
source reach for any case you name as reaching the edit. Keep the commands and
results for each layer.
For a missing input, check what each suite's cases handed over at the line that
treats the class differently. If a story can capture the missing values, use a
[temporary source log in the story](../SKILL.md#see-a-value-the-story-does-not-show-print-it-from-the-code).
When stories are unavailable, add a temporary log of the values at that line in
the throwaway copy. Replay every covering file with the plain runner as in
question 4 and capture its output. Attribute each value to the case's own
execution, separate from collection or shared setup. If attribution is unclear,
replay the case by its exact file and case selector only when that preserves
the state and execution order that affect the value. Leave the input unjudged
if you cannot attribute it to a case in that context. Remove the log after the
replay.

Write the answer as one of the marks of [the plan's ledger](plan.md#write-every-miss-in-one-ledger):

| Answer | Mark |
|---|---|
| A case of another layer reads `proven` on the break, or a test there rejects the changed value in the plain run, or hands the input over and checks the result | Held elsewhere, and the name of that case |
| Every relevant suite answered `covering`, and the exact edit met question 4's checks in every layer that runs the line | Confirmed, with the break |
| Every relevant suite answered `covering`, the inputs at the distinguishing line were observed in every covering file, and none belonged to the class | Confirmed, with the input and the observations |
| A case handed over the class without a check of the effect | *Does a test notice?*, with the name of that case |
| The edited run fails without an assertion rejecting the changed behavior | *Does a test notice?*, with what failed |
| No other layer runs the line, and the break was not run | *Does a test notice?*, with that evidence |
| A layer could not be judged, its record is older, the replay could not establish what ran, or a missing-input check left inputs unobserved | *Does a test notice?*, and why it could not be judged |

Lower layers are the place for classes of input and branches, upper layers for
wiring, flow and what the user sees.

## 7. The report

Include both tables in the report you give the reader. The package table and
the weak tests are both tables, so a missing name shows as an empty cell rather
than as a sentence that reads complete.

- **The table** of question 2. Keep a separate row for every package, or each
  source area in a single-package project. Give each layer its own column, even
  when it shares a runner. Mark each cell judged, sampled or not judged, and give
  the reason. Match the columns to the layer inventory from question 1.
- **How the places were chosen**: each place with the row that chose it and its number.
- **Weak tests**, grouped by package and layer, with one row per finding.

  | Test path and exact case title or ID | Source path and line | Exact before and after text or missing input | Commands and results | Other layers |
  |---|---|---|---|---|

  Copy each complete findings row into the report once question 6 marks it
  Confirmed. For a missing input, record its distinguishing line, a case that
  ran it without that input, and the commands and observations for each layer.
  Give question 6's verdict and its evidence in the last column.

  Before handing over, compare each row's displayed test path and title or ID
  with the exact pair from the baseline, reach check or input replay. Escape
  Markdown table syntax as needed to preserve the displayed path and title.
  Check the source path and line, the literal edit or missing class,
  and the commands and results in the same row. When findings share a
  command, give it once with its full arguments and refer to it in each row.
  Give any differing case filter in its row.
  Keep a candidate marked Held elsewhere or *Does a test notice?* beside the
  place it concerns, with that mark and the evidence for it. Put a source
  line with no named case under code no test ran when no case called into it,
  or under the place as not judged otherwise.
- **Code no test ran**, from question 2, where it carries the package's own
  behaviour: the file and lines, and the layers that could reach it. These are
  the files no suite loaded, from question 2, and the lines `covering` calls
  `unwalked` in every suite that loaded the file; a suite with no record is
  named as not asked. A `loaded` range ran while its module
  loaded and no case called into it: list it apart, with the layers that loaded
  it, never as unrun. A line `covering` holds only at file grain is reported as
  not judged, never as unrun.
- **What is strong**: only a place where `proves` tried fine breaks in every
  region, every one reads `proven` and none `survived`, and no ask says a break
  was `not tried`, with the number of `proven` rows. A whole region's `failed`
  and `noticed by code` count for neither. Where a region has no fine break,
  the place's strength is not judged, and
  breaks made by hand go beside that verdict as tried and caught, such as
  `12 of 12 caught`.
  A place with a `survived` row question 4 could not verify is not judged.
  Name the row and the check that could not be made.
- **What to do first**: the gaps whose defect would cost a user most.

Measuring ends with the report. Acting on it, writing a test for a gap or
deleting a duplicate, starts only when the person asks for it.

Whether a test does what its name says is another question, for a test already
named here: [hold a test against what its name
says](../SKILL.md#hold-a-test-against-what-its-name-says).
