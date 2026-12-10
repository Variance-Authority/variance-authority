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
project declares.

| Signal | Move |
|---|---|
| A suite has no record, and `variance.config.json` gives it `"carry": "share"` | `variance share --suite <name>` fetches the mainline's, with no run |
| A suite has no record and is wrapped | Run it once |
| An answer is `stale`, or recorded some commits before `HEAD` | Run the suite again |
| A suite is not wrapped, or cannot run here | List it as not judged, with the reason |

**Go on when** every suite has a record of this checkout or is listed as not
judged. [Fill a gap](../../variance-authority/references/recording-gaps.md)

## 2. What does each package and each layer run?

```bash
variance coverage --packages
variance coverage --suite <name> --packages
```

Fill one table, a row for each package and a column for each layer, before you
look closely at any one place. A project with one package takes its top source
folders as rows. `one kind alone` counts what a single layer runs, and `recorded
by no suite` the folders none does.

**Go on when** no package and no layer is missing from the table. A region no
case ran is a finding as it stands; the next questions are about what ran.

## 3. Which places to look at?

Start from the outside, where a user or a caller comes in. For each package,
take its outermost recorded layer: browser before component, component before
integration, unit when it has nothing else.

```bash
variance coverage --suite <that layer's suite> --from <the package's folder> --fan-in
variance covering --file <a file it names>
```

`--from` starts at the entry points the package declares, so a package with only
unit tests is read from what it exports. Its `source:` line says when it found
none and took every file: read the package's `exports` yourself then. `most regions only one test file ran`
lists the files that layer holds by a thread; take the top ones that carry the
package's own behaviour. `covering` names the cases of every layer that ran
them. Read the titles of the outermost layer's cases beside the list: a flow a
user depends on is a place to look at however many tests run it.

Take a few places from each package before a second round in any.

When one chosen test file holds many cases, read them as [one plan](plan.md):
its open cells are where questions 4 and 5 look first.

**Go on when** you can write the rule you chose by in one sentence. It goes in
the report, and a sample is called a sample.

## 4. Would a test notice its code broken?

```bash
variance proves --file src/cart.test.ts --source src/cart.ts -- <the command that runs and records that file>
```

`--source` keeps the ask to the place you chose; a whole test file can take many
minutes. Read the canary first, as
[the steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken) say.

| Row | What it says |
|---|---|
| A whole region's break `failed` | The test needs that code to run. It does not say the test checks the result |
| A fine break `proven` | A check read what the break changed |
| `survived` | The test passed with the code broken: a candidate |
| `noticed by code` | The source crashed and no check names it: neither strong nor weak |
| `not broken`, `hung`, `not judged`, `not reached` | Not asked. Never count it as strong or as weak |

**A runner without fine breaks** is every one but Vitest. There, make the fine
break by hand in the throwaway copy: one condition, operator or value, at a
place question 3 chose, then run the tests `covering` names for the line. Repeat
a `survived` row the same way before you report it. This is for the chosen
places only, never for the whole project.

**A candidate counts when** you have read the region, the break changes
something a caller can see, and you can name the test file and the case that ran
it and passed.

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
`grow` names classes of one value at a time. Where conditions meet, or a state
depends on what came before, the missing input is an open cell of the file's
[plan](plan.md).

**A class counts when** a caller can reach it and you can name the line that
treats it differently, and the cases that ran that line without it.

## 6. Does another layer hold it?

Ask `variance covering --file <path> --line <n>` for the cases of every suite.
Then put the same break, or look for the same input, under the nearest case of
each other layer that ran the line.

| Answer | Write |
|---|---|
| A case of another layer fails on the break, or hands the input over and checks the result | Held, and the name of that case |
| No layer notices, or no other layer runs the line | A gap |
| The other layer could not be asked | Not asked, and why |

Lower layers are the place for classes of input and branches, upper layers for
wiring, flow and what the user sees.

## 7. The report

- **The table** of question 2, with each package and layer marked judged,
  sampled or not judged, and why.
- **How the places were chosen.**
- **Weak tests**, by package and layer. Each one is a test file and a case, what
  it runs, what it does not notice, and the proof: the break, with the line
  before and after, or the missing input, with the line that treats it
  differently. Then held, gap or not asked. A line of source with no test named
  is half a finding: name the cases that ran it and passed.
- **What is strong**, on the same evidence. A few caught breaks in a file say
  that those were caught, not that the file is sound.
- **What to do first**: the gaps whose defect would cost a user most.

Whether a test does what its name says is another question, for a test already
named here: [hold a test against what its name
says](../SKILL.md#hold-a-test-against-what-its-name-says).
