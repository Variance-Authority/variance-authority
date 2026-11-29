# First principles

[Variance Authority](README.md) is one idea: keep what a run of your code did,
and answer the next question from that record instead of running again. The
record is evidence the run produced: the lines each test executed, the
components each state rendered, the order and timing of the work. Five
principles decide how that idea is built, and every capability on this site
applies them. You build a product, and its code and tests describe it. Every run
leaves evidence worth keeping. Ask the record before you run again. Every
answer says where it stops. Work beside the tools you already use. This page
states each principle and links the page where the product puts it into
practice.

Take one test, `customer completes checkout`, and one green run of it. Your
runner reports one fact: it passed. Three more facts are there to keep. The
test's name says what somebody meant to check. The lines and components the run
executed say what it did. Its assertions say what it compared. Most tools keep
the verdict and drop the rest. Every capability on this site starts from
keeping them.

## You build a product, and its code and tests describe it

A customer does not use a React component, a database transaction or a payment
function on its own. They use a checkout. Functions, files, packages, the import
graph and the test suite are the ways engineers describe that checkout so they
can change it. Alfred Korzybski's phrase for this is that the map is not the
territory: a description is useful for the questions it was made to answer, and
it is still not the thing.

Each description can be correct while your understanding of the product is
wrong. Every line can be covered while no test completes a purchase. Every
component can pass on its own while two of them fail together. A screenshot can
match while the behaviour under it is broken. A change is read by the files it
edited, when the question is what it did to the product.

So every reading this project takes, whether a parse of the source, a recorded
run or a rendered state, is tied back to the product: a test is
[one path through the product that you chose to keep](tests.md), a changed
region on screen is traced to the component and the `file:line` that drew it,
and [one rendering shared by several stories](composition.md) is shown as one
change, not as several unrelated diffs. Many defects are in the relation between
two correct parts, and a reading of one part alone cannot show them.

## Every run leaves evidence worth keeping

Some of what you know about a system somebody wrote down on purpose: a name, a
type, a contract, a test, a declared boundary. That is intent. The rest the
system produces when it runs: the code paths it executed, the components it
rendered, the requests it made, the order and the timing of its work. That is
evidence. You need both, and neither is the whole truth.

Your build already produces most of this evidence. A test passes, a build
finishes, a screenshot matches, and everything the run observed on the way is
thrown away once the verdict is known. The next run starts again knowing
nothing.

Variance Authority keeps it. [Test-level coverage](test-level-coverage.md)
keeps, for each named test case, the regions of your source that case ran.
[The record of one run](great-data.md) keeps which state rendered and which
component drew which region. [The execution record](execution-record.md) keeps
the order in which a test ran its code. A run you already pay for becomes
evidence for the next question, instead of a cost you pay again.

When one file changes, most of what you knew is still true. Some of it needs a
new look, and a little of it needs a new run. Telling those three apart is the
engineering problem this project works on.

## Ask the record before you run again

A slow operation can be made faster: more machines, more parallel jobs, a
cache. That keeps the assumption that the whole operation has to run. There
are five ways to make it cost less, and the last two usually save the most:

- **Run it faster.**
- **Run less of it.** [Leave out the test files](test-an-edit.md) whose last
  run executed none of the code you changed. Edit the payment function, and
  `customer completes checkout` runs because its record shows it executed that
  function.
- **Reuse what a previous run established.** A pull request selects its tests
  from [the record of your mainline](record-lifecycle.md), not from a fresh
  run of its own.
- **Combine operations that collect the same information.** The record that
  says which code each test executed also says how long each file took, so
  [test selection and the split across CI jobs](sharding.md) read one record.
- **Answer the question another way.** A state whose DOM and styles did not
  change [needs no screenshot to be called unchanged](visual-review-cost.md).

The question comes first: what decision is this operation for? A command that
takes ten milliseconds and gives a misleading answer costs more than a command
that takes a second and gives the right one, because the wrong answer costs an
investigation. Once the answer is right, the work that is left is made as fast
as it can go, and the measured time is published with the machine it was
measured on.

## Every answer says where it stops

A green tick is a claim with no boundary. An answer from this project says what
it rests on and what it does not cover, because you make a decision from it.

- **An observation and an inference are different claims.** A value the run did
  not record but your configuration supplies is printed as read from your
  configuration, never as what ran. A state that was never measured is
  [never reported as none](case-preconditions.md).
- **A test left out of a run is left out for a stated reason.** When the record
  cannot answer, [the first line of output says why](selection-safety.md), and
  the run falls back to a wider selection.
- **A structure is derived before it is declared.** The layer of a package is
  [counted from its imports](on-dependencies.md#a-level-is-derived-not-assigned),
  and a rule you write is checked against that count, not used in place of it.
- **A suspicion is not a verdict.** A difference nobody can explain is
  [a `suspect`](flakiness.md) until a second reading of the same state also
  disagrees. Only then is it called a flake.

An approach that is elegant and fails a measurement is changed. One that is
plain and passes is kept, and then understood. Familiar practices get the same
test: running the whole suite, comparing every screenshot, reading every file.
Each was a good answer to the information available when it started, and each
is kept only where the evidence still supports it.

## Work beside the tools you already use

Your test runner, your browser driver, your screenshot service, your debugger
and your editor each do a job. Replacing any of them is a separate decision,
and this project does not ask you to make it. It
[adds the reading a question needs](extend-what-you-use.md) next to the tool
that owns the job. Nothing is hosted: compute, storage, browser capacity,
credentials and deployment stay yours.

The same rule applies inside the project. Evidence kept for one problem answers
the next, which is [why one project answers so many questions](adjacent-possible.md),
and no reading is the centre that the others depend on.

## Where each principle is built

| Principle | Read |
| --- | --- |
| You build a product, and its code and tests describe it | [Tests preserve the paths we care about](tests.md), [the suite compared to itself](composition.md) |
| Every run leaves evidence worth keeping | [Test-level coverage](test-level-coverage.md), [what one run leaves you](great-data.md), [see what changed](changed.md) |
| Ask the record before you run again | [Run the tests an edit needs](test-an-edit.md), [what visual review costs](visual-review-cost.md), [the reasoning loop](reasoning.md) |
| Every answer says where it stops | [What a skipped test promises](selection-safety.md), [on dependencies](on-dependencies.md), [flakiness](flakiness.md) |
| Work beside the tools you already use | [Extend what you already use](extend-what-you-use.md), [why it does so many things](adjacent-possible.md) |
