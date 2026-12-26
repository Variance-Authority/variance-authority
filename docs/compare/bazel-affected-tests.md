# Running only affected tests with Bazel: cache, `rdeps` or bazel-diff

Bazel already skips a test whose inputs did not change and reports the stored
result, so "run only affected tests" has a different meaning than in most build
tools. Take a `price` library with twenty functions, and eight test targets that
depend on it. An edit to one function affects all eight, whether you rely on the
cache, on `rdeps` or on bazel-diff. This page explains when the cache is all you
need, when to compute the list of targets, and why one target can still be too
large.

Written in December 2026 from public sources. Bazel and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What `bazel test //...` does with the edit

With the default `--cache_test_results=auto`, [Bazel runs a test
again](https://bazel.build/docs/user-manual) in four cases: the test or one of
its dependencies changed, the test is marked `external`, you asked for several
runs with `--runs_per_test`, or it failed last time. Every other test is printed
as cached. The eight `price` targets are the first case, so they run, and a test
that does not depend on `price` is printed as cached unless one of the other
cases applies to it.

Bazel knows which eight because the dependencies are declared in `BUILD` files.
That makes the answer reliable in a way few tools offer, but it also means the
answer is only as small as the declarations: a test that depends on a library
target depends on all of its sources.

## Getting the eight targets as a list

The cache avoids running the other tests, but it does not avoid loading and
analysing the whole workspace, and a CI machine needs access to the earlier
results. That is why, in a large workspace, you may want the list before you
start. There are two ways to get it, depending on what you begin with.

**From files you know**, ask the [query
language](https://bazel.build/query/language) for reverse dependencies, which
are the targets that depend on the file:

```bash
bazel query 'kind(".*_test rule", rdeps(//..., //lib/price:price.ts))'
```

This prints each test target that depends on `price.ts`, directly or not. It
uses the graph as it is now, so you have to handle a deleted file or an edited
`BUILD` file yourself.

**From two commits**, use [bazel-diff](https://github.com/Tinder/bazel-diff). It
computes a hash for every target at each revision and prints the targets whose
hashes differ, so changes to rules and `BUILD` files are included.

```bash
bazel-diff generate-hashes -w "$PWD" -b bazel before.json   # at the base commit
bazel-diff generate-hashes -w "$PWD" -b bazel after.json    # at your commit
bazel-diff get-impacted-targets -w "$PWD" -b bazel \
  -sh before.json -fh after.json -o impacted.txt
```

## From eight targets to fewer

Both lists still hold all eight targets, because the target is the smallest
answer that any of the three methods gives. Bazel's own remedy is to split the
library, so that a test declares only the part it uses. That also makes builds
faster, and it is the first thing to try.

The other remedy is to know what each test ran. Variance Authority records the
[functions and branches each test file ran](../execution-record.md) and compares
them with the lines Git reports as changed. If two of the eight tests called the
edited function, [those two run](../selecting.md).

Two is a smaller answer than eight, but it comes with a different guarantee.
Bazel by default runs an action in a sandbox made from its declared inputs,
while a record shows only what happened in an earlier run. A file that a test
reads without declaring it, or a program it starts, [is not in the
record](../selection-safety.md#what-no-record-shows). That is why a full run on
the main branch belongs to the second method and not to the first.

## Which of these fits your repository

| Your repository | Use |
|---|---|
| Bazel runs the tests, with a shared cache | `bazel test //...` |
| The same, but analysis of the whole workspace is slow | bazel-diff, then test the list |
| Targets are too large | Split the targets that change most |
| Bazel builds, and `jest`, `vitest` or `playwright` runs the tests directly | A recorded selection can work beside it |

If Bazel runs your tests, stay with Bazel. The recorded method attaches to the
[test runner](../supported-frameworks.md) and reads your Git checkout, so it
belongs only in the last row.
