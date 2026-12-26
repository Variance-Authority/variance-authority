# How CloudBees Smart Tests (Launchable) picks tests without coverage

CloudBees Smart Tests, formerly Launchable, puts your tests in order for each
change and runs the top of the list. It does not collect coverage. This page
explains what the order is based on, how a target turns it into a set of tests, and how to decide whether you need a prediction or a proof.

Written in December 2026 from public sources. CloudBees Smart Tests and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A comparison of meaning

When you record a build, Smart Tests reads the source of your tests. For a
change, it [compares the meaning of the change with the meaning of each
test](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/explanation/how-we-select-tests).
An edit to order processing puts a test that places an order above a test that
registers a user, even if no import connects them. Recent failures and flakiness
also affect the order.

Because nothing is measured inside the running program, the method works in
places where coverage is hard to collect:

- a test suite in one language that drives services written in three others;
- an end-to-end suite against a deployed environment;
- a test framework that has no coverage tool.

## You choose how much to run

The order alone does not say where to stop. You set a
[target](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/explanation/choose-a-subset-optimization-target):

| Option | Meaning |
|---|---|
| `--confidence 90%` | Run enough tests for a 90% chance of catching a failing run |
| `--time 10m` | Run the best ten minutes of tests |
| `--target 20%` | Run the best tests that fit in 20% of the suite's expected time |

Read the first row again. A confidence of 90% means that about one failing run
in ten passes with this subset. This is a choice, not a defect: you exchange a
known risk for a known time. The tests you left out still have to run later,
for example on the main branch.

## The other kind of answer

Variance Authority does not rank and does not predict. It records
[which functions and branches each test file ran](../execution-record.md), and
[leaves out a file when the change is in none of them](../selecting.md). It
cannot promise ten minutes. An edit to code that every test runs selects every
test.

| You need | Ranking | Recorded execution |
|---|---|---|
| A fixed time | Yes | No |
| A reason for each skipped test | A low position | It did not run the changed code |
| Tests of a system you cannot instrument | Yes | No |
| Setup | Send builds and results to a service | Wrap the runner and keep a record |

A recorded answer has gaps too. It does not see [a changed environment variable
or a response from a service it does not
record](../selection-safety.md#what-no-record-shows).

## Where the two meet

Smart Tests accepts a file that [maps source directories to
tests](https://docs.cloudbees.com/docs/cloudbees-smart-tests/latest/how-to-guides/combine-with-rule-based-test-selection)
and gives those tests priority. You maintain that file. Use it for a relation
you know and the text does not show, such as a tax table that the invoice tests
need.

In one repository you can also divide by suite. Record the unit and component
tests, where each skip can be explained by the code. Rank the slow end-to-end
suite, where a time limit matters more.

## Choose the prediction when

Your slowest suite tests a deployed system, or the pull request has a fixed time
limit and the main branch runs the rest. Choose recorded execution when the
tests run in [a supported runner](../supported-frameworks.md) and a skipped
failure on a pull request costs you more than a few extra minutes.
