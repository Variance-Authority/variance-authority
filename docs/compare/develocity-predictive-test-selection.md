# Develocity Predictive Test Selection: relevant now, remaining later

Predictive Test Selection is a Develocity feature for Gradle and Maven builds. A
model predicts which test classes will give useful feedback on a change, and the
build runs those. This page explains what the model learns from, how to plan the
run of the tests it leaves out, and when a record of executed methods answers
better.

Written in December 2026 from public sources. Develocity and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What the prediction uses

The model learns from [the code changes and test results in your Build
Scans](https://docs.develocity.ai/2026.4/guides/predictive-test-selection/). It
considers how a test reacted to earlier changes, what changed now, and how flaky
the test is. New tests, recently changed tests, recently failed tests and
recently flaky tests are always chosen.

Develocity does not rely on code coverage for this. Its guide points at the
integration test, which runs a large part of the application: coverage alone
would select it for almost every change. History can show that the test has never
failed for changes in one area.

You set how careful the prediction is with a profile. `CONSERVATIVE` selects
more tests, `FAST` selects fewer, and `STANDARD` is the default. The guide says
the system is calibrated to catch over 99% of the test task failures that are
not flaky. A simulator shows the result for your own past builds before you
enable anything.

## Plan both halves

A prediction leaves tests out that could have failed. Develocity therefore has
two modes, and they belong together:

| Stage | Mode | Runs |
|---|---|---|
| Local and pull request | relevant tests | The predicted tests |
| After the merge, or at night | remaining tests | Tests with no passing result for these inputs yet |

```bash
./gradlew test -Dpts.enabled=true                             # pull request
./gradlew test -Dpts.enabled=true -Dpts.mode=REMAINING_TESTS  # after the merge
```

If you use the first mode without the second, some tests may not run for a long
time. Two more details are worth checking early. Declare each extra file your
tests read as an input of the test task, because the prediction uses the
inputs. Measure coverage in a build with the feature off, because a part of the
suite gives a lower number.

## Ask what ran, not what is likely

Variance Authority uses the method Develocity decided against.
Its Java agent records [the methods each test class
ran](../jvm.md), and a change selects the classes that ran a changed method. Its
answer for one test can be checked by reading: the class ran `Price.round`, or
it did not.

Expect the effect the Develocity guide describes. A test class that starts the
whole application runs much of the code, so [it is selected
often](../coverage-test-selection.md#what-it-does-not-do), and history plays no
part. For unit tests the list is short, and there is no failure rate to accept.

The work is also yours. You build the agent from the repository, record a full
run with JUnit's parallel execution off, and [pass the skipped classes to your
build script](../jvm-reference.md#run-only-the-tests-a-change-reached). Nothing
is hosted. [Some dependencies are in no
record](../selection-safety.md#what-no-record-shows), such as an environment
variable.

One case is different from both. If Jest or Playwright tests call a Java
service, [the service can record its
methods](../jvm.md#record-a-service-your-other-tests-call) for those tests, so an
edit to Java code selects tests in JavaScript.

## Which one for which build

- **A large JVM build that already uses Develocity:** stay with it. The data is
  there, and the slow integration tests are where it helps most.
- **Tests that do not run on the JUnit Platform:** Predictive Test Selection does
  not support them, and the Java agent does not record them.
- **A smaller Java service beside a JavaScript application:** a recorded selection
  can cover both sides.
