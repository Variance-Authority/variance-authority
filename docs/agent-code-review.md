# Review a change against what the code did

The diff shows what changed. To find which tests ran those lines, ask the
[execution record](execution-record.md) for the cases that covered each changed
region. For a UI change, [composition](composition.md) groups the affected
subjects so you can review one shared change together. You can ask both
questions about a single revision before accepting a visual baseline.

## What a review is asked, and what a diff can answer

You are asked whether the change is safe to merge. A diff states what changed
and can state nothing about what depended on it, so you close the gap by
reading the surrounding code and guessing which tests reach it. That is a
guess about a fact — and the fact was recorded, by running the suite, an hour
ago. Three parts of the gap are worth naming separately, because each one fails
in a different direction.

**A changed region nothing covered looks like every other changed region.**
Usually better: the branch with no test behind it is the short one, three lines
in an `else`, and it reads as obviously correct because there is so little of
it to be wrong. A coverage percentage does not close this. It is a union over
the whole suite, so two files at 94% differ by *which* 6%, and the 6% you are
about to change is exactly the part the number does not break out. What gets
approved this way is not code somebody decided was low risk; it is code nobody
knew no test ran.

**A region one case covered and a region fourteen cases covered report
identically.** They are different facts. A single witness is very often the
case that was written from the implementation it covers — the code and its test
are one artifact, and an edit that moves both keeps them agreeing with each
other about something that was never checked against intent. Fourteen cases
across nine files are fourteen places to look for an assertion, written apart
from the code; whether breaking the region fails any of them is in those
assertions, not in the count. You have a fixed amount of
attention for a review, and without the count you spread it evenly over lines
that deserve it very unevenly.

**The number of changes in a report is not the number of decisions in it.**
Review effort is paid per finding; risk lives per decision. Eleven affected
subjects are frequently one component edited once, which means ten of those
readings buy nothing — and the attention they consumed is gone by the time you
reach the subject where that same component was expected to move and did not.
Grouping is not a convenience here. It is what makes the exception visible at
all.

Check which revision each reading describes. The patch alone gives you
neither the tests that ran your edit nor the subjects it affected. Use a
recording of the edited code for the first question and a visual run on that
revision for the second.

## Ask the record what covered the change

For named tests you need [test-level coverage](test-level-coverage.md).
A run that records cases writes their index into `coverage.bin` alongside
the file data. Vitest and Rstest in browser mode record by file, and
`mode: 'loads'` records only module loads. Neither can name the case that
ran a changed branch.

```bash
npm exec -- variance covering --since main
```

```text
2 changed files since main, 5 changed regions: 1 nothing covered, 2 covered by one case.

src/checkout/total.ts
  41-60 function applyDiscount — 3 cases
    applies a percentage discount — src/checkout/total.test.ts [total.test.ts::applies a percentage discount]
  62-66 branch applyDiscount — no case covered this region
src/checkout/total.test.ts ran over src/checkout/total.ts as it is at the diff's base, in a run that landed 2 hours ago.
```

The two counts in the first line are the findings. A region **no case covered**
is the hole; a region **one case alone covered** is the single point. A case
that was inside a region only while its module was evaluating is counted apart
from one that called into it, because being present while a module-scope
constant is built is not exercising the function beneath it.

Three answers that read alike are kept apart. A changed **test file** has no
module row — the run instruments what the tests import, not the tests themselves
— so it is answered with the named cases it declares. For a changed path the
index holds nothing for, the answer prints exactly that. And a missing index is
refused rather than answered empty, because an empty list here reads as *no test
covers this line*, which is the sentence that gets a test deleted.

The files are the ones your change changed, from the merge base with the ref.
Each one's lines are measured from the commit the record was written at, because
the index spells its line ranges in that commit's coordinates. Under the
regions, the answer says which text of each changed file the test files ran
over, and when their run landed, in one of three lines:

- `src/checkout/total.ts is the text src/checkout/total.test.ts ran over` — the
  text on disk: the run is evidence about your change.
- `… ran over src/checkout/total.ts as it is at the diff's base` — the text
  before your edit, as a record taken before it holds: the regions are where
  your change lands, but the cases ran the code it replaced.
- `… ran over another text of src/checkout/total.ts` — neither the base's text
  nor the one on disk: the cases are evidence about that text, not about yours.

Record on the change before you trust its cases: only the first line says they
ran your code.

## Ask the run which of the changes are one change

When the change updated pixels, the second reading is
[composition](composition.md): the run's subjects compared to each other at
this commit instead of to their baselines.

```bash
npm exec -- variance ask composition
npm exec -- variance ask composition --component Chip
```

For everything affected, composition checks whether an edited file, a moved
token or an edited caller explains it, and stops at the first rule that
matches. Beside each difference it carries **`alsoIn`** — the other subjects
the same component changed in — which is the difference between eleven findings
and one, and **`held`**, the sites of the same component with the same props
that this run did *not* report as changed, which is the control group the
finding stands against. A difference nothing explains is named as a finding
rather than folded in with the rest.

It also names the **echoes**: one rendering that appears in more than one
subject. Two diffs over a shared rendering are one thing to review, and the
narrowest subject among them is where to review it. That changes how a review
is sized rather than what it concludes, which is why it comes last.

## Why these two belong on one page

They are the same shape asked of two axes — the change set you are reviewing,
joined against what one run recorded:

| reading | joins the diff to | answers |
|---|---|---|
| `covering --since` | the regions a suite covered, per named case | which named cases ran the changed code, and how many |
| `composition` | the component boundaries the subjects share | how much of the affected report is one edit, and what explains it |

So they fail independently, and that is the useful part. A change with no
witnesses whose subjects were not affected is unexercised and invisible. A change
with plenty of witnesses whose subjects were all affected for a reason nothing explains
is exercised and still wrong. A review that reads one of them alone cannot tell
those two apart.

## The order an agent asks in

1. [`variance reach`](selecting.md) or `variance select` — what the diff can
   reach, and which test files are worth running for it.
2. `variance covering --since <ref>` — the cases that ran each changed region,
   and the regions no case ran. When a bot reviews the
   pull request, `variance review --format handover` puts a short form of this
   reading in its body (below).
3. The run itself, over the selected files.
4. `variance ask summary`, then `changes` — what was affected, grouped under the
   distinct changes behind it.
5. `variance ask composition` — which of those are one decision, and what
   explains each.
6. `variance adjudicate --claims <path>` — the edit against the intent you
   declared before reading the diff. Its third answer, *declared and did not
   happen*, is the one no comparison of images produces. Skip it when the
   change is somebody else's.
7. `variance ask changelog` — what acceptance would record, read before
   proposing one.

Steps 1 and 2 need only a record. Steps 3 to 7 need the run.

## Hand the first reading to a review bot

A review bot starts when the pull request opens and reads its body, before CI
has run the suite. It cannot read the comment CI posts later. Give it the first
reading in the body instead. You run this when you open the pull request, and
paste its output under what you wrote; an agent appends it to the file it
passes to `gh pr create --body-file`:

```bash
npm exec -- variance review --since origin/main --format handover
```

```markdown
<!-- variance-authority: handover -->
<details><summary>🧭 Coverage of the changed area: 4 changed functions, 1 with code the record holds no case for, 1 new and not run yet</summary>

Read from the record of `unit` before this change ran.

- 🔴 `applyCoupon` in `src/cart.ts` — a part the record holds no case for; the rest 3 cases, near: `test/cart.test.ts`
- 🔵 `roundTotal` in `src/cart.ts` — new, not run yet
- 🟡 `checkout` in `src/checkout.ts` — 2 cases, far: `test/flows/checkout.test.ts`

And 1 more, every one reached by a case: 1 near.

More on one file: `variance covering --file <path>`
</details>
<!-- /variance-authority: handover -->
```

It hands over where to look, not the review. A changed function gets a line
when there is something to look at: 🔴 means part of it ran under no case, or
has no case in a record from before the change, ❔ that a case ran part of it in
a text an edit wrote over, so no case is known to have run it, and 🔵 that the
change rewrote it whole and no case has run it yet. A function the change added
has no line until a suite runs it. The other marks are the review
comment's, for the furthest part a case reached: 🟡 from far, 🟠 from a distance
not measured, ⚪ only while its module loaded. The line names how many cases and
the test file to open. *Near* means a case came from a test file that imports
the changed file. *Far* means every case came from further away, through other
modules; see [test distance](distance.md). A function every case reached from
near is only counted: a test file that imports it is easy to find. Functions
with code no case ran come first, then those no case is known to have run. Past
twelve lines the rest are only counted, so the block stays a handful of lines
on a change of any size, and its last line is the `covering` command that reads
one file in full, from every suite the block reads. For a 🔴 function, `variance
covering --file <path> --function <name>` names the part no case ran, in each
suite.

The changed source files that no suite's record holds, in any language the
[source index](source-index.md) reads, such as Rust, are named on one last line, *not in the
record*, twelve by name and the rest counted. The record holds no function from
those files, so the block cannot name one there. When they are all the change
touched, the summary prints *no changed function in the record, 2 changed files
not in it* rather than *no changed function*. A test file the record holds
cases of is in the record, and is not named there.

A person sees one collapsed line. A bot reads the raw body, folded content
included. The markers show where the block a later run prints is pasted, so
the body never carries two. Every suite in your configuration's `suites` is
read, and when there is more than one a line names the suite its reading came
from. A suite whose record cannot be read gets one line saying why; the suite
named with `--suite` fails instead.

It reads the record this machine holds: the one `withTestSelection` writes when
a suite runs in your checkout or, where your checkout has none, the mainline's
that CI publishes to a [share](sharing.md), once fetched. Before CI has run,
that record is older than the change, and the block says so under its summary.
That is the case *Record before you review* warns about, made safe the same
way: the record names the commit it was made at, and the changed lines are
paired with it through the diff from that commit, not read as if they had not
moved. So a line says which cases stood on the function before the change,
which is the right place to start reading, and a function whose lines the
change rewrote whole shows as *new, not run yet* rather than as uncovered. A
function the change only took lines out of is not named. One that was deleted,
renamed, or moved past another can have no place in the file now, since git's
diff shows it as deleted and written again: the file has a line that says the
record holds it but it is not found where the record saw it. Where your
checkout does not say which lines are a function's own now, as in a Java file or
one that does not parse, and the change wrote where the function stood, the file
has a line that names it as left out. The function itself may be unedited, when
another was moved past it. When the edit rewrote a part of a
function or of the file's top level that no case ran, such as a branch, the
line says so and the function is not counted as reached. A function a comment leaves out of the recording has
such a line too once an edit reaches it: what ran there is not known, so it is
called neither left out nor untested. A record made with the comment in place
has no name for it, so the code around it is called left out, or, where the
edit also wrote beside it, the line says so without a name. A file none of whose
recorded lines can be placed has a line that gives the reason. A summary with
no function to name counts both: *no changed function named, 1 changed file
with recorded lines that could not be placed*. A suite you ran on the change
answers alone for every changed file it read, since an older record's cases reached
the old code; where the block reads both, a summary with no gap counts what
only an older record reached, and its lines say *in the record*. What CI's run did
arrives later as its own comment.

## What none of it decides

Execution records which code a case ran, never why the case needed it, so three
cases on one region raise the question *why do all three need this code* and do
not answer it. Composition shows that two subjects contain the same bytes, not
that one of them is redundant. Neither reading approves a change, and neither
produces a number you can put a threshold on: a region with no witness is a
place to look, and how much it matters is yours.

The full command reference is in the [CLI
package](cli-reference.md#covering-which-tests-covered-this-line); the
MCP tool contracts are in the [MCP
package](../packages/mcp/README.md). [Everything an agent can
ask](agent-questions.md) routes the questions this page does not.
