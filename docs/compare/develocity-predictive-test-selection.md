# Develocity Predictive Test Selection: relevant now, remaining later

Code coverage alone would select an integration test that runs a large part of
the application for almost every change. Predictive Test Selection, a Develocity
feature for Gradle and Maven builds, has a model predict which test classes will
give useful feedback on a change, and the build runs those. This page explains
what the model learns from, how to plan the run of the tests it leaves out, and
when a record of executed methods answers better.

Written in December 2026 from public sources. Develocity and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Why coverage alone would keep choosing it

The integration test is the Develocity guide's own example of why the feature
does not rely on code coverage. History can show that such a test has
never failed for changes in one area.

That history is what the model learns from: [the code changes and test results
in your Build
Scans](https://docs.develocity.ai/2026.4/guides/predictive-test-selection/). It
considers how a test reacted to earlier changes, what changed now, and how flaky
the test is. Some tests are chosen whatever the prediction says: the new ones,
and those that recently changed, failed or were flaky.

How readily the others are left out is your choice, made with a profile.
`CONSERVATIVE` selects more tests, `FAST` selects fewer, and `STANDARD` is the
default. The guide says the system is calibrated to catch over 99% of the test
task failures that are not flaky, and a simulator shows the result for your own
past builds before you enable anything.

## When the skipped test runs

A prediction can leave out a test that would have failed. Develocity therefore
has two modes, and they belong together:

| Stage | Mode | Runs |
|---|---|---|
| Local and pull request | relevant tests | The predicted tests |
| After the merge, or at night | remaining tests | Tests with no passing result for these inputs yet |

```bash
./gradlew test -Dpts.enabled=true                             # pull request
./gradlew test -Dpts.enabled=true -Dpts.mode=REMAINING_TESTS  # after the merge
```

If you use the first mode without the second, some tests may not run for a long
time, and an integration test that the model keeps leaving out could be one.

Two details are worth checking early. The prediction uses the inputs of the test
task, so each extra file your tests read has to be declared as one. And because
a part of the suite gives a lower coverage number, coverage is measured in a
build with the feature off.

## The same test, selected by what it ran

A prediction says what is likely. Variance Authority asks what ran, which is the
method Develocity decided against. Its Java agent records [the methods each test
class ran](../jvm.md), and a change selects the classes that ran a changed
method. You can check its answer for one test by reading: the class ran
`Price.round`, or it did not.

For the integration test, expect the effect the Develocity guide describes. A
test class that starts the whole application runs much of the code, so [it is
selected often](../coverage-test-selection.md#what-it-does-not-do), and history
plays no part in the choice. For unit tests the list is short, and there is no
failure rate to accept.

The work of getting that record is yours, and nothing is hosted. You build the
agent from the repository, record a full run with JUnit's parallel execution
off, and [pass the skipped classes to your build
script](../jvm-reference.md#run-only-the-tests-a-change-reached). Even then,
[some dependencies are in no
record](../selection-safety.md#what-no-record-shows), such as an environment
variable.

One case is different from both. If Jest or Playwright tests call a Java
service, [the service can record its
methods](../jvm.md#record-a-service-your-other-tests-call) for those tests, so
an edit to Java code selects tests in JavaScript.

## When to stay with Develocity

- **A large JVM build that already uses Develocity:** stay with it. The data is
  there, and the slow integration tests are where it helps most.
- **A smaller Java service beside a JavaScript application:** a recorded
  selection can cover both sides.
- **Tests that do not run on the JUnit Platform:** neither one helps. Predictive
  Test Selection does not support them, and the Java agent does not record them.

So when a change lands in an area where the integration test has never failed,
the two can give different answers. The prediction can leave the test for the
remaining run, because of that history. The record selects it if it ran a
changed method, whatever the history says.
