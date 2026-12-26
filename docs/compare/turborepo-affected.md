# Why `turbo run --affected` selects every package

`turbo run test --affected` runs the `test` task only in the packages your
branch changed and the packages that depend on them, and still that list can be
the whole repository. We edited one shared file, `hash.ts`, in a repository of
67 packages, and Turborepo counted all 67 as affected. Here is how it builds the
list, why everything was on it, what the task cache does with the same edit, and
how to find the cause in your own repository.

Written in December 2026 from public sources. Turborepo and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## From one file to a list of packages

[`--affected`](https://turborepo.dev/docs/reference/run#--affected) is short for
`--filter=...[main...HEAD]`: the packages with a changed file, and every package
that depends on one of them. The comparison needs a base, which Turborepo takes
from `GITHUB_BASE_REF` in a pull request on GitHub Actions. Anywhere else you
can set `TURBO_SCM_BASE` and `TURBO_SCM_HEAD`.

The unit in that filter is a package, and a change to any of its files selects
all its tasks, so even an edit to `README.md` runs the package's tests. Setting
`futureFlags.affectedUsingTaskInputs` in `turbo.json` makes the choice per task
instead, from the `inputs` each task declares.

A shared file such as `hash.ts` therefore selects its own package and every
package that depends on it. That explains a long list, but not yet a list of
everything.

## Three ways the list becomes everything

- **The clone is too shallow.** When Git history does not contain the base,
  Turborepo treats every package as changed. Fetch the history in CI.
- **A global file changed.** Files listed in `globalDependencies` belong to
  every task.
- **The root `package.json` depends on one of your own packages.** Turborepo
  puts the source of those packages, and of the packages they depend on, into
  the [global hash](https://turborepo.dev/docs/crafting-your-repository/caching).
  An edit there misses the cache for every JavaScript task, and `--affected`
  selects the same tasks.

The third was the one behind our 67. It is easy to miss, because a shared lint
or build package in the root `devDependencies` looks harmless, so ask Turborepo
for the reason:

```bash
turbo query affected --packages
```

`RootInternalDepChanged` in the answer names this case. Where a package does
not need to be in the root `package.json`, declare it in the packages that use
it.

## What the root `package.json` added to `hash.ts`

The root `package.json` of
[our own repository](https://github.com/Variance-Authority/variance-authority)
listed six of our packages. With Turborepo 2.11.15, we compared the same edit to
`hash.ts` with them and without them:

| Root `package.json` | Packages affected |
|---|---|
| As committed, listing six of our packages | 67 of 67 |
| With those six removed | 57 of 67 |

The cache gave the same answer. The first build of 40 tasks took 90 seconds, and
a second build with nothing changed took 0.2 seconds, but after we added a
comment to `hash.ts`, none of the 40 tasks came from the cache. We removed one
development dependency cycle so that the build would run. Measured on 2026-12-16
at commit `63d957bb4`, on an Apple M4 Max with 14 cores and 64 GB.

So the six root entries explain ten of the packages. The 57 that remain are not
a mistake, because those packages do depend on the file, and a package graph has
nothing smaller than a package to choose.

## Choosing test files inside the affected packages

A smaller choice has to be made inside the packages, among their test files, and
this is the level where Variance Authority works. It records which functions and
branches each test file ran, and
[leaves out the files whose code did not change](../selecting.md). A comment in
a TypeScript file selects no test, while a changed line selects the test files
that ran it, in any package.

It does not build anything, and it does not cache a task, so keep Turborepo for
both. The two can also share an answer, which matters when a build step
generates code that no import shows: name Turborepo in your configuration, and
[the files it reports as affected](../selecting.md#what-nx-and-turbo-compute-that-a-scan-cannot)
are added to the change that selection starts from.

```json
{ "source": { "changes": { "tool": "turbo", "task": "build" } } }
```

The price is a recorded run of the suite on your main branch, a place to keep
the record, and [some dependencies no record
shows](../selection-safety.md#what-no-record-shows).

## When the package list is small enough

That price is not always worth paying. Use `--affected` alone if most pull
requests select a few packages, or if tests are a small part of the time your CI
spends.

Fix a root dependency first in any case, because it costs you cached builds as
well as tests, and no test selection gives those back.
