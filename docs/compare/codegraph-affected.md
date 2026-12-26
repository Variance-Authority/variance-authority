# How `codegraph affected` finds the tests for a changed file

`codegraph affected` takes a list of changed files and prints the test files
that depend on them. It follows imports in the graph CodeGraph has built of your
code. This page explains how far it follows them, which tests it can leave out,
and how to choose its flags for CI.

Written in December 2026 from public sources. CodeGraph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## From a changed file to a test

[CodeGraph's guide](https://github.com/colbymchenry/codegraph/blob/HEAD/site/src/content/docs/guides/affected-tests.md)
shows the command in a script:

```bash
AFFECTED=$(git diff --name-only HEAD | codegraph affected --stdin --quiet)
if [ -n "$AFFECTED" ]; then npx vitest run $AFFECTED; fi
```

For each file, the command walks to the files that import it, then to the files
that import those. It prints the ones it recognises as tests by their names and
folders. Three flags change the answer:

| Flag | Effect |
| --- | --- |
| `--depth <n>` | How many imports to follow. The default is 5. |
| `--filter <glob>` | Which files count as tests, for names it does not recognise. |
| `--cross-tier` | Also follow links that are not imports, such as an HTTP call to its route. |

## Check the depth against your own chain

Take a repository where the longest chain looks like this:

```text
tax.ts ← price.ts ← cart.ts ← checkout.ts ← page.tsx ← app.tsx ← app.test.tsx
```

`app.test.tsx` is six imports from `tax.ts`, so the default depth of 5 can stop
before it. An empty list and a short list both look like a normal result. Before
you use the command as a gate, run it for a file at the bottom of your
repository with a larger `--depth`, and compare the two lists.

## Decide about calls between services

A browser test that requests `/api/tax` imports nothing from the server.
`--cross-tier` adds that kind of link: a call to its route, a queue job to its
consumer, an event to its handler. It is off by default, because a test on one
side usually replaces the other side with a mock. Turn it on when your tests
call the real service.

## Use what each test ran

Variance Authority starts from a recorded run instead of a graph
of imports. It keeps the code each test ran, and `variance select` compares a
change with it:

```bash
npm exec -- variance select --suite unit --since origin/main
```

There is no depth to set. If `app.test.tsx` ran the changed function, it is
kept, at any distance. If it only imports `tax.ts` through other files and never runs
the changed function, it can be
[left out](../selecting.md#what-a-record-shows-that-no-graph-can).

You pay for this with a recording. The suite needs the plugin for its runner,
the first run is a full one, and CI must be able to fetch the latest record. A
record also has [its own blind spots](../selecting.md#what-the-record-does-not-show),
such as a file that a test reads by path.

## When to keep `codegraph affected`

Keep it when an agent already uses CodeGraph and wants a quick list of tests to
try, with nothing recorded. It also covers languages and runners for which you
have no recorder. If a missed test is expensive for you, run the whole suite
later in the pipeline whichever of the two you choose.
