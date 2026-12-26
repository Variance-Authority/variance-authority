# How GitNexus builds execution flows, and why one can be missing

GitNexus indexes a repository and shows an agent its "processes": named
execution flows such as `HandleLogin → CreateSession`. This page explains how it
derives a flow from source code without running it, which limits can remove a
flow from the list, and how to compare one with calls that happened.

Written in December 2026 from public sources. GitNexus and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A flow starts at a likely entry point

The method is in
[GitNexus's process detection source](https://github.com/abhigyanpatwari/GitNexus/blob/HEAD/gitnexus/src/core/ingestion/process-processor.ts):

1. It looks for entry points: functions that call others but have few or no
   callers in the repository. Each candidate gets a score.
2. From each entry point it follows the call edges forward.
3. It removes duplicate and contained paths.
4. It names each flow after its first and last function.

An agent can then ask for the flows through a symbol, or use `detect_changes`
to map a Git diff to the flows it touches.

## Limits that keep the list short

A call graph of a real application has too many paths to list, so the search is
bounded. The defaults in that file are:

| Limit | Default |
| --- | --- |
| Entry points tried | 200 |
| Calls followed from one entry point | 10 deep |
| Branches followed at each function | 4 |
| Shortest flow kept | 3 steps |
| Flows kept | 75 |

Suppose `handleOrder` calls six functions, and `refundLoyaltyPoints` is one of
them. With four branches followed, a flow through it may not be listed. The call
edge is still in the graph. So when a flow is absent, ask for the symbol's
callers and callees with the `context` tool before you conclude that nothing
calls it.

## A path in the graph, or a call in a run

A static flow shows a path the code allows. It does not show the conditions on
that path, so two steps in a flow may never happen in the same request. A call
through a value chosen at run time, such as one read from `handlers[event.type]`, is
the opposite case: it can happen, and source code alone may not name the target.

Variance Authority reads calls from your test run. Give it a
file:

```bash
npm exec -- variance ask orient --files src/orders/handle.ts
```

The answer lists what the file declares, and from the recording, the tests that
ran it and the functions in other files that
[called it or that it called](../orientation.md#choose-the-entrance-from-what-you-have).
If a test sent an event that `handlers` passed to `refundLoyaltyPoints`, that
call was observed.

The limit is the tests themselves. A flow that no test runs has no recorded
calls, and you must record a suite before the first question. Absence here means
"no recorded test did this", not "this cannot happen".

## Which to open first

Use GitNexus's flows when you are new to a repository, when its tests are few,
or when you want a list of its main paths with names. A recording cannot give
you those for code that no test runs. Look for recorded calls when you already
have a function, plan to change it, and want to know who called it in a test you
can run again.
