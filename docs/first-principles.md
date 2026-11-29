# First principles

This page states the five principles [Variance Authority](README.md) is built
on, and what comes of them. A principle here is a position that would stay true
if every command were rewritten tomorrow. The capabilities each section links
are where the product applies it today: examples, not definitions. A
**reading** below is one kind of evidence the project takes, such as the import
graph or the code a test executed. The first two principles say what counts: the
product your users meet is the subject, and everything observable about it is
evidence. The next two say how the work is chosen: the right answer first, then
a question about the operation that gives it, not only about its speed. The last
says why the project keeps growing.

1. The map is not the territory.
2. There are signs and signals everywhere.
3. Do the right thing before doing it faster.
4. There is always a smarter way.
5. Knowledge creates possibilities.

Take one test, `customer completes checkout`, and one green run of it. Your
runner reports one fact: it passed. Several more facts are there before and
after it. The test's name records what somebody meant to check. Its imports name
the modules it loads. The lines and components the run executed show
what it did. Its assertions compare what somebody chose to check. Most tools keep the verdict
and drop the rest. The principles below say why this project keeps them, and
what it does with them.

## The map is not the territory

A customer does not use a React component, a database transaction or a payment
function on its own. They use a checkout. Functions, files, packages, the import
graph, the test suite, classic coverage and screenshots are the ways engineers describe
that checkout so they can change it. Alfred Korzybski's phrase for this is that
the map is not the territory: a description is useful for the questions it was
made to answer, and it is still not the thing.

Each description can be correct while your understanding of the product is
wrong. Every line can be covered while no test completes a purchase. Every
component can pass on its own while two of them fail together. A screenshot can
match while the behaviour under it is broken.

So a reading is judged by what it shows about the product. A test is
[one path through the product that you chose to keep](tests.md), and
[one rendering shared by several UI states](composition.md) is shown as one
change, not as several unrelated diffs. Many defects are in the relation between
two correct parts, and a reading of one part alone cannot show them.

## There are signs and signals everywhere

Some of what you know about a system somebody wrote down on purpose: a name, a
type, a contract, a test, a declared boundary. That is intent. Some of it the
code states by its shape: what imports what, and which package sits on which.
The rest the system produces when it runs: the code it executed, the components
it rendered, the order and the timing of its work, and how each of those changed
from one run to the next. Each is evidence, and none is the whole truth.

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
new run. Telling those
three apart is the engineering problem this project works on.

## Do the right thing before doing it faster

This principle is about which answer, not how fast it comes. The first
question about an operation is what decision it is for. A command that
takes ten milliseconds and gives a misleading answer costs more than one that
takes a second and gives the right one, because the wrong answer costs an
investigation.

So when the evidence cannot answer, the answer says so instead of guessing.
When what earlier runs recorded cannot answer for a change,
[test selection](selection-safety.md) names why on the first line of its output,
and in CI, where the answer gates a merge, it runs every test file. Only once
the answer is right does the work that is left become a question of speed.

## There is always a smarter way

A slow operation can be made faster: more machines, more parallel jobs. Those
make the same work finish sooner; they do not make it less, and the bill grows
with the suite. Once the right answer is known, the question is
how to get it with less work, and questioning the operation itself usually saves
more:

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
apply the five were found.

- **An answer names where it stops.** Every reading is a map, so it names what
  it rests on and what it does not cover. A test whose runner does not record
  the state it set has no answer about that state: it is
  [unmeasured, and unmeasured is never read as none](case-preconditions.md).
  When the record cannot answer for a change, the first line of output names
  why; in CI every test file then runs, and a run asked for with `--local`, made for speed,
  runs the tests that import a changed file. When the record cannot be read at all,
  the command stops rather than guess. A changed file nothing connects to a
  test is [named as running none](selection-safety.md).
- **A structure is derived before it is declared.** The layer of a package is
  [counted from its imports](on-dependencies.md#a-level-is-derived-not-assigned),
  and a rule you write is checked against that count, not used in place of it.
- **A suspicion is not a verdict.** An unexplained difference is called a
  flake only when the same UI state, read twice in that run, did not read the
  same both times. An unexplained difference in a state nobody has read twice
  is [a `suspect`](flakiness.md): a shortlist entry, not a verdict.
- **Evidence is kept and accumulates.** [The execution record](execution-record.md)
  keeps which code each test executed and, on runners that time it, how long
  each line of the test's own body took. [A test story](test-stories.md), when
  you ask for one, keeps the steps of one test's run in the order they
  happened, so a run you already paid for answers the next question.
- **Familiar practices stay where the evidence supports them.** The whole suite
  still runs on your main branch, where
  [a test a skip hid fails](selection-safety.md#the-whole-run-on-main-catches-what-a-skip-hid),
  and a screenshot is still taken when the DOM, the styles or the loaded
  images and fonts of a state changed.
- **The tools you already use keep their jobs.** Your test runner, browser
  driver, screenshot service and editor each do a job, and Variance Authority
  [adds the reading a question needs](extend-what-you-use.md) beside the tool
  that owns it. A question another tool owns is asked of that tool. Replacing
  one would be a decision of its own, made on evidence, and nothing in the five
  principles rules it out.
