# How CloudBees Smart Tests (Launchable) picks tests without coverage

CloudBees Smart Tests, formerly Launchable, puts your tests in order for each
change and runs the top of the list, without collecting coverage. Take an edit
to order processing, and two tests: one places an order, the other registers a
user. Smart Tests puts the first above the second, even if no import connects it
to the edit. This page explains what the order is based on, how a target turns
it into a set of tests, and whether you need a prediction or a proof.

Written in December 2026 from public sources. CloudBees Smart Tests and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Why the order test comes first

Smart Tests reads the source of your tests when you record a build. When a
change arrives, it [compares the meaning of the change with the meaning of each
test](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/explanation/how-we-select-tests),
and order processing is closer to placing an order than to registering a user.
Recent failures and flakiness also affect the order.

Nothing in this comparison is measured inside the running program, so the method
also works in places where coverage is hard to collect:

- a test suite in one language that drives services written in three others;
- an end-to-end suite against a deployed environment;
- a test framework that has no coverage tool.

## Whether the registration test runs at all

The registration test is lower in the list, but the order alone does not say
where to stop. You decide that by setting a
[target](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/explanation/choose-a-subset-optimization-target):

| Option | Meaning |
|---|---|
| `--confidence 90%` | Run enough tests for a 90% chance of catching a failing run |
| `--time 10m` | Run the best ten minutes of tests |
| `--target 20%` | Run the best tests that fit in 20% of the suite's expected time |

Read the first row again: at 90% you should expect about one failing run in ten
to pass with this subset. That is an estimate from the sessions CloudBees
evaluated, so your next failures may do better or worse. It is a choice, not a
defect, because you accept an estimated risk to get a shorter run. If the
registration test is left out, it still has to run later, for example on the
main branch.

## What a proof would need

A low position is a prediction. To explain the skip by the code, you need to
know what the registration test runs. Variance Authority does not rank or
predict: it records [which functions and branches each test file
ran](../execution-record.md), and [leaves out a file when the change is in none
of them](../selecting.md). The price is the fixed time. An edit to code that
every test runs selects every test, so it does not promise ten minutes.

| You need | Ranking | Recorded execution |
|---|---|---|
| A fixed time | Yes | No |
| A reason for each skipped test | A low position | It did not run the changed code |
| Tests of a system you cannot instrument | Yes | No |
| Setup | Send builds and results to a service | Wrap the runner and keep a record |

A recorded answer has gaps too. It does not see [a changed environment variable
or a response from a service it does not
record](../selection-safety.md#what-no-record-shows).

## The tax table and the invoice tests

Sometimes you know a relation that the text does not show, such as a tax table
that the invoice tests need. For this, Smart Tests accepts a file that [maps
source directories to
tests](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/how-to-guides/combine-with-rule-based-test-selection)
and gives those tests priority. You maintain that file.

In one repository you can also use both methods, divided by suite. Record the
unit and component tests, where each skip can be explained by the code, and rank
the slow end-to-end suite, where a time limit matters more.

## When a prediction is the better fit

Stay with Smart Tests when your slowest suite tests a deployed system, or when
the pull request has a fixed time limit and the main branch runs the rest.
Choose recorded execution when the tests run in [a supported
runner](../supported-frameworks.md) and a skipped failure on a pull request
costs you more than a few extra minutes.

Either method can leave out the registration test after an edit to order
processing, but for a different reason. In a ranking, it was too low in the list
for your target. In a record, it did not run the code you changed.
