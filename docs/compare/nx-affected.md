# How `nx affected` decides what to run

`nx affected` compares your branch with a base commit and runs only the tasks
whose inputs include a changed file. A task is one job of one project, such as
`ui:test`. This page explains how Nx makes that choice, why a small edit in a
shared package can still select most of a workspace, and what changes when you
choose single test files by the code they ran.

Written in December 2026 from public sources. Nx and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Nx reads inputs, not imports alone

[Nx's guide to affected tasks](https://nx.dev/docs/features/ci-features/affected)
describes three steps for Nx 24. Nx 23 and earlier work differently, as shown
below.

1. Git names the files that changed between the base and your branch.
2. Nx selects every task whose declared `inputs` contain one of those files.
3. Nx adds the tasks that read the output of a selected task.

The `inputs` therefore decide the answer. Take an `app` that depends on a `ui`
library, with this configuration:

```json
{
  "namedInputs": {
    "production": ["{projectRoot}/**/*", "!{projectRoot}/**/*.spec.ts"]
  },
  "targetDefaults": {
    "test": { "inputs": ["{projectRoot}/**/*", "^production"] }
  }
}
```

The `^` means "the same input, from the projects I depend on". An edit to
`ui/src/button.spec.ts` selects `ui:test` and nothing in `app`. An edit to
`ui/src/button.ts` selects both `ui:test` and `app:test`.

**Your version matters.** Nx 23 and earlier select whole projects: a change to a
project selects every project that depends on it. Nx 24 selects tasks, but a
workspace that was migrated keeps the old behaviour until you remove
`affected.legacy` from `nx.json`.

## Why everything is affected

If `nx affected` selects nearly every project, check these first:

- **The lock file changed.** By default that affects every task. Setting
  `projectsAffectedByDependencyUpdates` to `"auto"` in `nx.json` limits it to
  projects whose dependencies changed.
- **An input that every task shares changed**, such as a root configuration file.
- **The base commit is old.** In CI, compare with the last successful commit on
  the main branch.
- **You edited a package that most projects depend on.** No setting of
  `nx affected` changes this. Those projects do depend on the file, so the
  answer is correct for projects.

`nx affected -t test --explain` prints the reason for each selected task.

## What one shared file costs

We measured the last case on this project's own repository, which has 67
packages. `hash.ts` is in the package that nearly every other package depends
on. We edited one function at a time and asked two questions: which projects are
affected, and which unit test files ran the edited code in an earlier run?
The two columns count different things, so compare the rows, not the columns.

| Edit in `hash.ts` | Projects, by Nx | Unit test files that ran the edited code |
|---|---|---|
| `fileNameFor`, called by a few stores | 57 of 67 | 33 of 1,384 |
| `digestString`, called almost everywhere | 57 of 67 | 1,057 of 1,384 |
| A comment | 57 of 67 | 0 of 1,384 |

The last column counts the files that each edit added. It leaves out files that
are selected even when nothing is edited.

Nx gives one answer for the file. The second column comes from
Variance Authority, which keeps an
[execution record](../execution-record.md) of the functions and branches each
test file ran, and [selects the test files](../selecting.md) that ran the edited
part. The second row shows the limit of this: when most tests really do run a
function, no record can make the list short.

## Two tools for two questions

A project's inputs answer for every kind of task: lint, types, builds and tests.
The record answers only for tests. A new exported type, for example, can break
another package's build, and no test ever "runs" a type.

So they fit together. Let Nx choose the projects to lint, check and build, and
let the record choose test files inside a slow test task. Variance Authority can
also [ask Nx which projects are affected](../selecting.md#what-nx-and-turbo-compute-that-a-scan-cannot)
and treat their files as changed.

Nx has its own answer to declared inputs that are too wide.
[Ultracache](https://nx.dev/docs/features/ci-features/remote-cache#ultracache)
records the files a task read, and `nx affected` then uses that list. It needs
Nx 24 and Nx Cloud Workers. It decides about a whole task from the files that
task read, so it does not choose test files inside the task. We have not run it.

## When `nx affected` is enough

Stay with Nx alone when:

- **your test tasks are short**, or the cache already restores most of them;
- **most edits are in applications**, which few projects depend on;
- **your tests start other processes.** Nx sees the dependency between the
  projects. A record cannot see inside a process it did not record, so
  [each such test has to name the program it starts](../selection-safety.md#what-no-record-shows);
- **you don't want to keep a record.** Nx needs only the checkout. A record comes
  from an earlier run, and somebody has to store it and renew it.

A record is worth trying when people often edit packages that everything depends
on, and then wait minutes for unit tests that never ran the edited code. You can
[compare its answer with your full run](../selection-safety.md#try-it-before-it-skips-anything)
before it skips anything.

## How this was measured

Nx 24.1.1 and Variance Authority 0.39.0, on
[this repository](https://github.com/Variance-Authority/variance-authority) at
`63d957bb4`. Nx had a minimal configuration with no `targetDefaults`, and the
table counts projects, not tasks. We counted the selected files and did not run
them for this comparison.
