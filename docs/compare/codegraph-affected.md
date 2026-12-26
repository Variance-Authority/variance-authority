# How `codegraph affected` finds the tests for a changed file

`codegraph affected` takes a list of changed files and prints the test files
that depend on them, by following imports in the graph CodeGraph has built of
your code. It stops after a set number of imports, so before you use it in CI it
is worth knowing which tests it can leave out and which flags change that. Take
a repository where the longest chain looks like this:

```text
tax.ts ← price.ts ← cart.ts ← checkout.ts ← page.tsx ← app.tsx ← app.test.tsx
```

If `tax.ts` changes, will the list include `app.test.tsx`?

Written in December 2026 from public sources. CodeGraph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## From `tax.ts` towards its test

[CodeGraph's guide](https://github.com/colbymchenry/codegraph/blob/HEAD/site/src/content/docs/guides/affected-tests.md)
shows the command in a script, which takes the changed files from Git and gives
the tests it finds to Vitest:

```bash
AFFECTED=$(git diff --name-only HEAD | codegraph affected --stdin --quiet)
if [ -n "$AFFECTED" ]; then npx vitest run $AFFECTED; fi
```

For each changed file, the command walks to the files that import it, then to
the files that import those. From `tax.ts` that means `price.ts`, then
`cart.ts`, and so on to the right along the chain. Of the files it reaches, it
prints the ones it recognises as tests by their names and folders. Three flags
change the answer:

| Flag | Effect |
| --- | --- |
| `--depth <n>` | How many imports to follow. The default is 5. |
| `--filter <glob>` | Which files count as tests, for names it does not recognise. |
| `--cross-tier` | Also follow links that are not imports, such as an HTTP call to its route. |

## The sixth import

The first flag matters for our chain, because `app.test.tsx` is six imports from
`tax.ts` and the default depth of 5 can stop before it. The output would not
tell you so, since an empty list and a short list both look like a normal
result. Before you use the command as a gate, run it for a file at the bottom of
your repository, once as it is and once with a larger `--depth`, and compare the
two lists.

## A test with no import to follow

A larger depth helps only where there is a chain of imports. A browser test that
requests `/api/tax` imports nothing from the server, so what connects them is a
different kind of link, and `--cross-tier` adds it: a call to its route, a queue
job to its consumer, an event to its handler. It is off by default, because a
test on one side usually replaces the other side with a mock. Turn it on when
your tests call the real service.

## What `app.test.tsx` ran

Both flags change which links between files are followed. Variance Authority
starts from a recorded run instead of a graph of imports: it keeps the code each
test ran, and `variance select` compares a change with it:

```bash
npm exec -- variance select --suite unit --since origin/main
```

There is no depth to set. If `app.test.tsx` ran the changed function, it is
kept, at any distance. If it only imports `tax.ts` through other files and never
runs the changed function, it can be
[left out](../selecting.md#what-a-record-shows-that-no-graph-can).

You pay for this with a recording. The suite needs the plugin for its runner,
the first run is a full one, and CI must be able to fetch the latest record. A
record also has [its own blind spots](../selecting.md#what-the-record-does-not-show),
such as a file that a test reads by path.

## When to keep `codegraph affected`

Keep it when an agent already uses CodeGraph and wants a quick list of tests to
try, with nothing recorded. It also covers languages and runners for which you
have no recorder.

Whichever of the two you choose, run the whole suite later in the pipeline if a
missed test is expensive for you. When `app.test.tsx` is not in the list for
`tax.ts`, you now know what to ask: with CodeGraph, whether the walk stopped
before the sixth import, and with a record, whether the test ran the function
that changed.
