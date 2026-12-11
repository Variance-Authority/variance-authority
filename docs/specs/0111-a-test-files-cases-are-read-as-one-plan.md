# Spec 0111 — a test file's cases are read as one plan

**Missing:** a reading of a test file as a set. The `variance-testing` skill
judges one case against its own name, and it teaches one model, a state machine
drawn from code or a requirement for a test about to be written. Nothing takes
a file that already has cases and says what they vary, where each one sits,
which combination none of them has, and how the file should be divided.
**Built on:** the skill's *Hold a test against what its name says* and, in its
`writing.md`, *Find the state machine the code does not declare* (now the plan page's state-chart case) and *Show the
test notices a break*; `covering`, `story`, `grow` and `proves` for the facts.
**Waits for:** nothing. The page passed its [third trial](../context/test-plan-trial/third/result.md). Issues #2273 and #2274 would supply more of the facts.

## Purpose

A test file holds thirty cases. Each name is a claim, and nothing says what the
set is about. A reader who wants to add a case cannot tell whether it is there
already, and a reader who wants to trust the file cannot tell what it leaves
out. Reading the bodies answers what each case does, not what should be there.

## What a plan is

A plan is a finite model of the behaviour a test file claims, with every case
placed in it. The agent draws it. `variance` supplies facts and draws nothing.

| Part | What it holds |
|---|---|
| Subject | The behaviour under test, in one sentence in the product's words |
| Form | The kind of model, chosen below |
| Cells | What the form lists: a transition, a row, a class, a message |
| Placement | The cell or cells each case occupies |
| Status | Claimed by a name; reached, checked or broken, as the skill's *Show the test notices a break* defines them; open; or excluded with a reason |
| Questions | Cells whose right outcome no source states |

Five rules keep it honest:

1. Every case is placed, or listed as unplaced. None is dropped to make the
   model neat.
2. A cell that no name gave says where it came from: the record, the code, the
   requirement or a person.
3. The code can show that a cell exists. It cannot say what is right there.
4. An open cell is a question until something confirms it.
5. A plan has cells and never a percentage.

## The form follows what varies

Take two neighbouring names and ask what changed between them.

| What changes | Form |
|---|---|
| The input, on one axis | A partition: a list of classes |
| Conditions that meet | A decision table |
| Conditions where the first match answers | An ordered list of rules |
| What happened before | A state chart |
| Who acts, and in what order | A sequence |
| Nothing: one statement over all inputs | A law, as the skill's *Find what the code must keep true* writes it |
| Nothing: one path to its end | A list of steps |
| The subject itself | No form. The list of subjects is the finding |

The trials exercised the partition, the table, the rules, the chart and the list
of subjects. The sequence, the law and the list of steps are untried.

## From names to a plan

1. **Draft from names.** Split each into given, when and then, and leave a blank
   blank. Cases that share a *when* and vary the *given* make a partition or a
   table. A *given* that is another case's *then* is a transition.
2. **Check the subject.** Open the assertions. What they read is the subject,
   and the names may describe only the stimulus. `ask test-claims` sets a case's
   name beside its assertions where they were recorded.
3. **Look beside the file.** `covering` on the subject's function names the other
   tests that enter it. A cell one of them holds is not open.
4. **Correct the axes.** The source, `story` and `grow`'s Values section show
   conditions no name mentions.
5. **Confirm what is left.** Break the code only in that cell and run the tests
   `covering` named. If the break survives, no case that ran tells the cell
   apart. Where the code already answers wrongly against a source outside it,
   that answer is the confirmation.

Step 5 uses a narrower break than `proves` makes. `proves` breaks a region for
every case that enters it, so when two conditions meet, a case for either one
can catch the break. A break guarded by both conditions asks about the cell.
Once [spec 0103](0103-a-behaviour-names-the-cases-that-witnessed-it.md) is built,
asking whether any case held both facts is cheaper, and comes first.

## From a plan to a structure

| The plan shows | The move |
|---|---|
| Groups along the main axis | One describe to a group |
| Two subjects with no shared cell | Two files |
| Many cases in one cell | Two rules that were mixed, or cases to collapse, as *Hold a test against what its name says* decides |
| An axis another module owns | Its cells go to that module's tests; here, only where the axes meet |
| A confirmed open cell with a known outcome | A testing task: the cell, the outcome and its source, the layer |
| An open cell with no known outcome | A question to a person, never a test of what the code does |

## Where a plan lives

**By default nowhere: it is drawn when somebody asks and then dropped.** What
outlasts it is the test file: describes that name the groups and cases that name
their cells. A drawing kept beside them would say the same thing twice.

| Situation | Where it is kept |
|---|---|
| The describes and names can say it all | In them |
| The cells are rows of one table | In a table-driven case: the plan as code |
| A cell is excluded on purpose, or the chart's shape cannot be read from nested names | In a comment block at the top of the file, holding only that |
| The project already writes Gherkin | In its feature file, with a `Rule` to a group |

A project without Gherkin does not gain it for this.

A kept block goes stale in one of two ways, by what it holds:

- **A chart** places every case by its exact title. It is stale when it names a
  case the file does not have, or the file has a case it does not place.
- **An exclusion** names the cell and the reason, and no case. It is stale when a
  case fills the cell or the reason no longer holds. A reader judges that.

An agent that edits the file checks the block. Neither rule catches a case whose
body changed under an unchanged name; *Hold a test against what its name says*
answers that. No command checks a kept plan, and none is proposed until plans
are kept.

## When not to draw one

- The file has a few cases on one axis and the names already list them.
- The file's cases share no subject. Name the subjects, split, and draw a plan
  for a part only if it needs one.

A small file is not enough of a reason by itself: the six-case file in the
trials hid a second axis.

## What the trials showed

[Journal 0080](../context/journal/0080-a-test-files-names-give-the-form-not-the-holes.md)
holds six files with both versions of each plan. Measured there:

- Names gave the final form in three of six. In two the correction changed the
  form, and in the sixth, a browser test, names gave the wrong subject.
- Cells that looked open from names were often held by a sibling file or
  inside another case.
- Breaks written for one cell survived in four of the files, mostly on lines
  that `grow` does not report because they run.
- In the fifth, the function gave wrong answers in the open cells.
- The first corrected models left cases out, and a review caught it. Rule 1 is
  the one an agent is likely to skip.

[Three trials with fresh agents](../context/test-plan-trial/third/result.md),
each on four files of public projects, compared answers written with the page
against answers written without it.

- The [first](../context/test-plan-trial/result.md) and the
  [second](../context/test-plan-trial/second/result.md) did not pass. Answers
  left untested behaviours without a mark:
  - a weak assertion named outside the list of misses;
  - "never runs" taken for a mark;
  - an empty cell of the plan's own table.
- The [diagnosis](https://github.com/Variance-Authority/variance-authority/issues/2292#issuecomment-7608731338)
  turned the page's list of misses into one ledger. Every untested behaviour is
  a row with its evidence and one mark: confirmed, held elsewhere, or a question.
- The third, on files no earlier trial used, passed all three conditions:
  - every answer with the page was yes on A1 to A5;
  - none called a false gap confirmed;
  - among each answer's ten, they held 66 true gaps in scope and 0 false,
    against 53 and 9 without it.

Inferred, and not yet shown: that this holds in a project whose names are short,
and that a file restructured this way is easier to keep. No trial kept a plan, so
the places to keep one and the staleness rule are untried.

## Prior art

- [TanStack Oracles](https://tanstack.com/blog/introducing-tanstack-oracles)
  joins a law, histories, a model, a driver and a check in one executable
  property. **Taken:** the expected result comes from outside the code judged,
  each boundary has a witness on both sides, and what is not established is
  said. **Not taken:** the library call that holds them, because `variance`
  adds no testing API, and the rule that a declared state must be reached for a
  run to pass, because a plan gates nothing.
- [A Taxonomy of Model-Based Testing](https://researchcommons.waikato.ac.nz/handle/10289/81)
  (Utting, Pretschner, Legeard, 2006) separates how a model is written from how
  tests are selected from it. **Taken:** the form depends on the system, and a
  model shared by the code and its tests has the system tested against itself.
  **Not taken:** tests generated from the model. The agent writes them.
- [Example Mapping](https://cucumber.io/blog/bdd/example-mapping-introduction/)
  sorts a story into rules, examples and questions. **Taken:** questions are a
  result, and many examples under one rule mean the rule is mixed.
- Combinatorial coverage measurement, in
  [prior art](../context/prior-art.md), is the field's name for conditions that
  each have a case and never meet in one. **Taken:** the pair as the thing to
  look for. **Not taken:** the share of pairs covered, because a plan holds no
  ratio.

## What this does not own

| Question | Owner |
|---|---|
| Scenarios written in an issue, and the cases that prove them | #1203 |
| Which cases held several recorded facts at once | [Spec 0103](0103-a-behaviour-names-the-cases-that-witnessed-it.md) |
| A state machine folded from recorded argument values | #2274, on the scenario fold |
| Values either side of a guard's boundary | #2273 |
| Tests grouped by a shared story | #2276 |
| Layers composed into the flows a suite guarantees | #2277 |
| The session with the code owner that answers the questions | #2278 |
| A long story shown shallow first | #2285 |

A plan reads what these supply. It adds no fold, no recorded format and no
second scenario: the state chart here is a drawing made from names, and the
machine in #2274 is evidence that corrects it.

## First step

One reference in the `variance-testing` skill, linked from `SKILL.md`, with the
form table, the five steps and the structure table. *Find the state machine the
code does not declare* becomes its state-chart case rather than a second account
of the same move. It needs no command and no recorded field. Its first two
versions did not pass their trials; the third, with the ledger, did.
