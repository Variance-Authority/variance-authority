# First principles

You build a product, and your engineering tools see pieces of it: files,
functions, components, tests, screenshots. Each piece tells you something about
the product, and none tells you everything. Most of what matters, and most of
what breaks, is in how the pieces relate, and the evidence for it is already in
your build. This page states the five principles
[Variance Authority](README.md) is built on, and what comes of them. Each would
stay true if every command were rewritten; the pages each section links are
examples, not definitions. A **reading** is one kind of evidence the project
takes, such as the import graph or the code a test executed.

1. The map is not the territory.
2. There are signs and signals everywhere.
3. Do the right thing before doing it faster.
4. There is always a smarter way.
5. Knowledge creates possibilities.

## The map is not the territory

Take one test, `customer completes checkout`, and one green run of it. Your
runner reports one fact: it passed. Several more facts are there before and
after it. The test's name records what somebody meant to check. Its imports name
the modules it loads. The lines and components the run executed show what it
did. Its assertions compare a result with values somebody chose. Most tools keep the
verdict and drop the rest; this page says why this project keeps them, and what
it does with them.

A customer does not use a React component, a database transaction or a payment
function on its own. They use a checkout. Functions, files, packages, the import
graph, the test suite, classic coverage and screenshots are the ways engineers
describe that checkout so they can change it. Alfred Korzybski's phrase for this
is that the map is not the territory: a description is useful for the questions
it was made to answer, and it is still not the thing.

The checkout is not the sum of its parts. It comes from how they act together,
and so do most of its defects. Every component can pass on its own while two of
them fail together. Every line can be covered while no test completes a
purchase. A screenshot can match while the behaviour under it is broken. Each
description is correct, and the defect is in a relation none of them states.

So the readings this project keeps are relations: a test and the code it
executed, a component and the region of the page it drew, a change and the
tests that ran the code it touched, single observations and what they show
together. A test is [one path through the product that you chose to keep](tests.md),
and [one rendering shared by several UI states](composition.md) is shown as one
change, not as several unrelated diffs.

## There are signs and signals everywhere

Some of what you know about a system somebody wrote down on purpose: a name, a
type, a contract, a test, a declared boundary. That is intent. Some of it the
code states by its shape: what imports what, and which package sits on which.
The rest the system produces when it runs: the code it executed, the components
it rendered, the order and the timing of its work, and how each of those changed
from one run to the next. The first kind are signs, left on purpose; the rest
are signals, given off. Each is evidence, and none is the whole truth.

A run is one source among several. The layer of every package is
[counted from the imports](boundaries.md) without running anything.
[Test-level coverage](test-level-coverage.md) keeps, for each named test case,
the regions of your source that case ran. [What one rendered page left](great-data.md)
records which UI state rendered and which component drew which region.
[Presentation evidence](presentation.md) measures how a page reads: grouping,
spacing, emphasis. [A history service you run](history.md) keeps the reports,
and shows slow drift that no single comparison flags.

Most of these signals already exist in your build, and most are thrown away once
a verdict is known. When one file changes, most of what you knew is still true.
Some of it needs reading again from what was kept, and a little of it needs a
new run. Telling those three apart is the engineering problem this project
works on.

## Do the right thing before doing it faster

The goal is engineering performance, not tool performance: the time from a
question to a decision you can trust. So the first question about an operation
is what decision it is for, and how long the engineer waits for it. A command
that answers in ten milliseconds instead of one second changes nothing when the
work around it takes five minutes. The operation worth changing is the one the
engineer waits on, and the answer worth having is one the decision can rest on.

A wrong answer costs the longest wait, an investigation. So when the evidence
cannot answer, the answer says so instead of guessing. When what earlier runs
recorded cannot answer for the whole change, [test selection](selection-safety.md)
names why on the first line of its output, and in CI, where the answer gates a
merge, it runs every test file. The same page lists the narrower cases a
selection can still miss.

## There is always a smarter way

Once you know which operation the engineer waits on, the obvious fix is to make
it faster: more machines, more parallel jobs. Those make the same work finish
sooner; they do not make it less, and the bill grows with the suite. Changing
the work itself usually saves more. Sometimes it gives the same answer for less
work:

- **Run less of it.** [Leave out the test files](test-an-edit.md) whose last
  run executed none of the code you changed. Edit the payment function, and
  the test file with `customer completes checkout` runs, because its record
  shows it executed that function.
- **Reuse what a previous run established, where the change left it true.**
  A pull request can select its tests from
  [the execution record](execution-record.md) your mainline publishes,
  [instead of a run of its own](record-lifecycle.md).
- **Combine operations that collect the same information.** The record of
  which code each test executed also has how long each file took, so
  [test selection and the split across CI jobs](sharding.md) read one record.
- **Answer the question another way.** A state whose DOM, styles, images and
  fonts did not change
  [needs no screenshot to be called unchanged](visual-review-cost.md), unless a
  canvas, WebGL or video draws it outside the document.

Sometimes it gives a better answer than the old operation could give at all. A
screenshot comparison finds changed pixels. [Explaining the change](explain-variance.md)
keeps text, accessibility, layout, styles and pixels apart and traces a changed
region to its component and source, so a review says what changed, not only
where. When several UI states change through the one rendering they share, the
review shows that rendering as one change, their common cause, instead of
several diffs. That is not the old operation made cheaper: it is an answer the
old operation never gave.

Each of these is one answer to the question, not the question. The next answer
may replace any of them.

## Knowledge creates possibilities

Solving one problem builds a capability, and that capability changes how
another problem can be solved, sometimes one that looks nothing like the first.
This project started with visual regression. To explain a screenshot
difference, a run keeps which component drew each region; to run less, it keeps
which test executed which code. That second record then names
[the tests that run a line](test-level-coverage.md), and the source relations
built for selection show someone new to a codebase
[where to begin](orientation.md).

[Why Variance Authority does so many things](adjacent-possible.md) tells that
story whole. Its conclusion is the principle: the question is not whether a
capability was in the original plan, but what became possible because of what
is already built.

The capabilities look like a list because each answers a different question.
What makes them one project is that each was built the same way: the product as
the subject, its evidence kept and related, and the question choosing the work.
No single reading is the centre the others depend on; that way of building is.
A capability is added where it makes a problem cheap, not where a plan once
named it.

## What comes of them

These are consequences, not principles. Each would change if a better way to
apply the five were found, and the page each one links states the exact rule.

- **An answer names where it stops.** Every reading is a map, so it names what
  it rests on and what it does not cover. A test whose runner does not record
  the state it set is
  [unmeasured, and unmeasured is never read as none](case-preconditions.md).
  A selection that cannot answer for the whole change [says why](selection-safety.md)
  instead of guessing.
- **A structure is derived before it is declared.** The layer of a package is
  [counted from its imports](on-dependencies.md#a-level-is-derived-not-assigned),
  and a rule you write is checked against that count, not used in place of it.
- **A suspicion is not a verdict.** A difference nobody has shown to be a flake
  is [a `suspect`](flakiness.md): a shortlist entry, not a verdict.
- **Evidence is kept and accumulates.** [The execution record](execution-record.md)
  keeps which code each test executed, and [a test story](test-stories.md), when
  you ask for one, keeps the steps of one test's run in order, so a run you
  already paid for answers the next question.
- **Familiar practices stay where the evidence supports them.** The whole suite
  still [runs on your main branch](selection-safety.md#the-whole-run-on-main-catches-what-a-skip-hid),
  and a screenshot is still taken where the evidence cannot show a state
  [unchanged without one](visual-review-cost.md).
- **The tools you already use keep their jobs.** Your test runner, browser
  driver, screenshot service and editor each do a job, and Variance Authority
  [adds the reading a question needs](extend-what-you-use.md) beside the tool
  that owns it. Replacing one would be a decision of its own, made on evidence,
  and nothing in the five principles rules it out.
