# Four meanings of "affected"

"Run only the affected tests" appears in the documentation of Nx, Turborepo, CircleCI and [Variance Authority](../README.md) (`variance` from here on). The four mean different things by it: a project, a package's task, a test file by the source files it used, and a test file by the parts of a file it ran. We made three small edits in one monorepo and ran Nx and variance on each. Turborepo and CircleCI we only read about. The most useful edit turned out to be a new type: variance selected no tests, Nx marked 26 projects for type checking, and both were right.

## The target: the middle of a monorepo

TanStack Query is a monorepo with adapters for React, Vue, Solid, Svelte and others around one package, `query-core`. Twenty-six of its projects have a unit test task. An edit in the core is the hard case for any selection, because almost everything depends on it.

We made three edits there, one at a time:

1. **Code:** one statement added to `onQueryUpdate`, a short method.
2. **Comment:** one comment added to the same file.
3. **Type:** one exported type added to `types.ts`.

| Edit | Nx: projects to test | Test files in those projects | variance: test files |
| --- | --- | --- | --- |
| Code | 23 of 26 | 168 of 188 | 68 of 188 |
| Comment | 23 of 26 | 168 of 188 | 0 |
| Type | 23 of 26 | 168 of 188 | 0 |

## Four units

**Nx: the project.** Nx knows which project owns each file and which projects depend on which. In Nx 22, which this repository uses, a comment is an edit to a file, and an edited file affects its project and every project that depends on it. The [documentation](https://nx.dev/docs/features/ci-features/affected) describes a finer rule for later versions, based on the declared inputs of each task.

**Turborepo: the package, then the task.** `--affected` selects packages that changed and packages that depend on them, and a flag for a future version [takes task inputs into account](https://turborepo.dev/docs/reference/run). This repository is set up for Nx, so we did not run it.

**CircleCI: the test file, by source file.** [Smarter Testing](https://circleci.com/docs/guides/test/smarter-testing-overview/) runs your tests with classic coverage and stores which source files each test file used. On a branch, it runs the test files whose sources changed, along with new tests and those that failed last time. It needs their platform, so we did not run it either.

**variance: the test file, by region of code.** variance stores, in an [execution record](../execution-record.md), which functions, branches and callbacks every test ran. The comment selected nothing, because the code is the same without it. The type selected nothing, because it does not exist when the tests run.

## The edit that needs both answers

Look at the type again. variance is right that no runtime test can give a different result. Nx is right that many projects may no longer compile: it also marked 26 projects for their type-check task. A pipeline that used only variance's answer would have skipped the only check that a type can fail.

That is the general pattern. A project is a wide unit, and it answers for every kind of work: lint, types, build, tests, documentation. A region of code is a narrow unit, and it answers only for tests that run the code.

The width has two other consequences.

**The project graph needs no history.** It is computed from the checkout. variance and CircleCI both need an earlier run, stored somewhere and recent enough to be relevant. When there is no record, you have to run everything.

**A cache can make a wide answer cheap.** Nx and Turborepo store the output of a task under a hash of its inputs. If a colleague or CI has already run that task on those inputs, you get the result without running it. variance has no such cache for builds.

## Using two of them

Let the task runner decide about lint, types and builds, and restore from its cache what it can. Run the unit tests outside it, and let the record choose the files. We did not run this pair of commands:

```bash
nx affected -t lint test:types build
VARIANCE_AUTHORITY_SINCE=origin/main vitest run
```

The second command is Vitest with [variance's plugin](../vitest.md), which leaves out the test files the record says your change did not touch, and runs any file it has no record of. For the first edit, Nx's answer is lint, types and build for everything above the core, and the record's answer is 68 test files. You give up Nx's cache for the tests, so a run that a colleague has already done is done again.

The record has a cost. Something has to record the suite, usually on the main branch, store the result where branches can fetch it, and replace it as the code changes. For an edit in a leaf package Nx already gives a short answer, and the record adds little. It is worth its upkeep when people often edit packages that most others depend on, and their tests take long enough that they wait.

Whichever you use, keep a full run somewhere, such as on the main branch. Every one of these methods has an assumption that can be wrong: a dependency nobody declared, a file read outside the graph, a record that is out of date. [Selection safety](../selection-safety.md) lists ours.

## What the other tools do better

- **Nx and Turborepo** run the whole pipeline, and their caches avoid work completely where a selection only shortens it. For most monorepos that is the first thing to set up.
- **Nx** draws its project graph, so you can see why a project was affected.
- **CircleCI** includes the tests that failed on your last run, keeps the data for you, and splits what is left across machines. With variance, the record is an artifact that you store and fetch.

A longer measurement, over sixty commits of the same repository, is in [selection on TanStack Query](../selection-tanstack-query.md).

## How this was run

Run on 16 December 2026.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with Nx 22.1.3 and Vitest 4.1.2. variance 0.39.0, built from source.
- Nx: `nx show projects --affected --withTarget=test:lib`, and the same with `test:types`. variance: `variance select`, against one recorded run of all 188 test files. The fork runs its tests with one Vitest command, so we counted the files in Nx's projects ourselves.
- We compared what was selected, not how long it took, and did not check here whether a selection could miss a failing test. Statements about Turborepo, CircleCI and newer versions of Nx come from their documentation, read on that date.
