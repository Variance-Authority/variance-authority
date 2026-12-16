# Four meanings of "affected"

"Run only the affected tests" appears in the documentation of Nx, Turborepo, CircleCI and [Variance Authority](../README.md). The four mean different things by it. We made three small edits in one monorepo and followed what *affected* refers to each time: a project, a task, a file, or a piece of a function.

## The target: one line in the middle of a monorepo

The TanStack Query repository has 26 projects. Most of them are adapters (React, Vue, Solid, Svelte and others) around one package, `query-core`. An edit in the core is the hard case for any selection: almost everything depends on it.

We edited `onQueryUpdate`, a short method in the core, in three ways:

1. A change to the code of the method.
2. A change to a comment in the same file.
3. A change to a type, in a file of types.

## Four units

**Nx: the project.** Nx knows which project owns each file and which projects depend on which. Both the code edit and the comment edit affected 23 of the 26 projects that have this test task. To Nx 22 a comment is an edited file, and an edited file affects its project and everything above it. The [documentation](https://nx.dev/docs/features/ci-features/affected) describes a finer rule for versions after 23, which uses the declared inputs of each task.

**Turborepo: the package, then the task.** `--affected` selects packages that changed and packages that depend on them, and a flag for a future version [takes task inputs into account](https://turborepo.dev/docs/reference/run). We did not run it on this repository, which is set up for Nx.

**CircleCI: the test file.** [Smarter Testing](https://circleci.com/docs/guides/test/smarter-testing-overview/) runs your tests with classic coverage and stores which source files each test file used. On a branch, it runs the test files whose sources changed, along with new tests and those that failed last time. We did not run this one either: it needs their platform.

**variance: the region.** variance stores, in an [execution record](../execution-record.md), which parts of each file every test ran: functions, branches, callbacks. The code edit selected 68 of 188 test files. The comment selected none, because the code is the same without it. The type edit selected none, because nothing of it exists when the tests run.

## Narrower is not a ranking

It would be easy to read that list as a ladder with the best tool at the bottom. It isn't one, because each step down gives something up.

**A wide unit answers for more kinds of work.** Nx decided about 23 projects, and then it can lint them, check their types, build them, test them and publish their documentation. Edit 3, the type, is the clear example. variance is right that no test can behave differently. Nx is right that 23 projects may no longer compile. A pipeline that used only our answer would have skipped the one check that mattered.

**A wide unit needs no history.** The project graph is computed from the checkout. variance and CircleCI both need an earlier run, stored somewhere and recent enough to be relevant. When there is no record, the honest answer is to run everything.

**A cache can make a wide answer cheap.** Nx and Turborepo store the output of a task under a hash of its inputs. If a colleague or CI has already run that task on those inputs, you get the result without running it. variance keeps records of what tests ran. It does not give you back a build.

So a better question than "which one selects fewer tests" is: what is still left to run after the cache has answered? When an edit is in a leaf package, the answer is usually little, and the project graph is enough. When it is in the core, the cache has nothing for you, the graph says nearly everything, and a narrower unit begins to pay for its upkeep.

## Using two of them

They fit together with little effort. Let the task runner decide which tasks matter, and restore the ones it can. Inside a test task that has to run, let a record choose the test files. For this repository and the first edit: Nx says lint, types, build and test for 23 projects, and the record says that of 188 test files, 68 ran the changed code.

Whichever you use, keep a full run somewhere, such as on the main branch. Every one of these methods has an assumption that can be wrong: a dependency nobody declared, a file read outside the graph, a record that is out of date. [Selection safety](../selection-safety.md) lists ours.

## What the other tools do better

- **Nx and Turborepo** run the whole pipeline, not only tests, and their caches avoid work that a selection can only shorten. For most monorepos that is the first thing to set up.
- **Nx** explains its answer with a graph you can look at.
- **CircleCI** includes the tests that failed on your last run, keeps the data for you, and splits what is left across machines. With variance, the record is an artifact that you store and fetch.

A longer measurement, over sixty commits of the same repository, is in [selection on TanStack Query](../selection-tanstack-query.md).

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with Nx 22.1.3 and Vitest 4.1.2. variance 0.39.0, built from source.
- Nx: `nx show projects --affected --withTarget=test:lib`. variance: `variance select`, against one recorded run of all 188 test files.
- We compared what was selected, not how long it took. Statements about Turborepo, CircleCI and newer versions of Nx come from their documentation, read on that date.
