# How GitNexus builds execution flows, and why one can be missing

GitNexus indexes a repository and shows an agent its "processes": named
execution flows such as `HandleLogin → CreateSession`, derived from source code
without running it. Suppose `handleOrder` calls six functions,
`refundLoyaltyPoints` is one of them, and no flow in the list goes through it.
The call can still be in the graph, and the flow can be missing because GitNexus
limits how many paths it follows and keeps. This page explains how a flow is
built, which limits can remove one from the list, and how to compare a flow with
calls that happened.

Written in December 2026 from public sources. GitNexus and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A flow starts at a likely entry point

Whether `refundLoyaltyPoints` appears in a flow depends on how flows are found,
which you can read in
[GitNexus's process detection source](https://github.com/abhigyanpatwari/GitNexus/blob/HEAD/gitnexus/src/core/ingestion/process-processor.ts):

1. It looks for entry points: functions that call others but have few or no
   callers in the repository. Each candidate gets a score.
2. From each entry point it follows the call edges forward.
3. It removes duplicate and contained paths.
4. It names each flow after its first and last function.

An agent can then ask for the flows through a symbol, or use `detect_changes`
to map a Git diff to the flows it touches.

## Four branches out of six calls

A call graph of a real application has too many paths to list, so the search is
bounded. The defaults in that file are:

| Limit | Default |
| --- | --- |
| Entry points tried | 200 |
| Calls followed from one entry point | 10 deep |
| Branches followed at each function | 4 |
| Shortest flow kept | 3 steps |
| Flows kept | 75 |

The limit on branches is one that can affect `handleOrder`. It calls six
functions and only four branches are followed, so a flow through
`refundLoyaltyPoints` may not be listed, although the call edge is still in the
graph. So when a flow is absent, ask for the symbol's callers and callees with
the `context` tool before you conclude that nothing calls it.

## A path in the graph, or a call in a run

Finding the edge tells you that the code allows the call, and a static flow
shows no more than that about a whole path. The conditions on the path are not
in it, so two steps in a flow may never happen in the same request. The opposite
case exists too: when the target is chosen at run time, such as one read from
`handlers[event.type]`, the call can happen while source code alone may not name
the function it reaches.

To see which calls did happen, something has to run the code. Variance Authority
reads calls from your test run, and you ask it about a file:

```bash
npm exec -- variance ask orient --files src/orders/handle.ts
```

The answer lists what the file declares, and from the recording, the tests that
ran it and the functions in other files that
[called it or that it called](../orientation.md#choose-the-entrance-from-what-you-have).
If a test sent an event that `handlers` passed to `refundLoyaltyPoints`, that
call was observed.

This answer has a limit of its own, which is the tests themselves. You must
record a suite before the first question, and a flow that no test runs has no
recorded calls. If `refundLoyaltyPoints` is absent here, it means "no recorded
test did this", not "this cannot happen".

## Which to open first

Use GitNexus's flows when you are new to a repository, when its tests are few,
or when you want a list of its main paths with names, because a recording does
not give you those for code that no test runs. Look for recorded calls when you
already have a function, plan to change it, and want to know who called it in a
test you can run again.

For `refundLoyaltyPoints`, then, a missing flow leaves the question open, since
the search may not have followed that branch. An edge in the graph says the code
allows the call, and a recorded call says that a test made it.
