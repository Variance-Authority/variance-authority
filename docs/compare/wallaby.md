# How Wallaby chooses which tests to run as you type

Wallaby runs JavaScript tests while you edit and shows the results and coverage
beside your code. It runs only the tests your last keystrokes affect, often a
single one. This page explains how it decides, why a small edit sometimes
starts many tests, which settings change that, and what to use when the
question comes from CI instead of your editor.

Written in December 2026 from public sources. Wallaby and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One edit, step by step

You change a line in a function that three tests call.

1. Wallaby starts after the edit, or after a delay you configure. With
   `runMode: 'onsave'` it waits for you to save.
2. It looks up which tests depend on the change. It works
   [below the level of a test file](https://wallabyjs.com/docs/), so it can run
   three tests from a file of forty.
3. The results, the errors and the coverage marks in the editor change for those
   tests. The results of all other tests stay on screen from their last run.

The next start is quick for the same reason: Wallaby keeps the results of the
last session. With Smart Start it begins with only the tests of the files you
open or edit.

## Why a small edit can start many tests

Loading a file can run code. Wallaby therefore treats every module a test
imports as a dependency, even if the test uses nothing from it. A file that most
of your code imports is then a dependency of most tests.

These [settings](https://wallabyjs.com/docs/config/overview/) change the result:

| Setting | Effect |
|---|---|
| `ignoreFileLoadingDependencyTracking: true` | Only tests that use what the changed file exports run |
| `runAllTestsInAffectedTestFile: true` | The whole test file runs when one of its tests is affected |
| `runAllTestsWhenNoAffectedTests: false` | An edit linked to no test runs nothing. This is already the case with Jest, Vitest and webpack |

The first one has a risk to understand before you set it. If a module does
something important as it loads, such as registering a handler, a change to that
part no longer runs the tests that depend on it.

## The same question after a push

Wallaby answers for the person or the agent in one editor session. On a pull
request the question is different: which of these tests do the commits of the
whole branch need, on a machine that has never run them?

Variance Authority is built for the second question. A run on
your main branch records [the functions and branches each test file
ran](../execution-record.md). The record is [shared with every CI
job](../sharing.md), Git gives the changed lines, and [the test files that ran
none of them are left out](../selecting.md). It handles loading differently as
well: a change to code that runs while a module loads selects every test that
loaded it, while a change inside a function selects the tests that ran the
function.

You can also run it locally, and under Jest and Vitest it can [skip single
cases](../test-an-edit.md#skip-the-cases-your-edit-did-not-reach). It is a
command you start after an edit. It has no editor marks, no debugger and no
watch mode.

## Using both

They do not share data and do not need to. Wallaby reads your runner's
configuration in the editor. In CI you wrap [the Jest](../jest.md) or
[Vitest](../vitest.md) configuration, record one full run, and set a variable on
the next. The CI side costs the time to record and needs the full Git history
in the checkout. It also has [cases no record
shows](../selection-safety.md#what-no-record-shows), so the main branch keeps
running everything.

Wallaby alone is the right choice if your CI run is already fast. If waiting for
feedback while you write is the problem, a faster pull request does not solve
it, and Wallaby does.
