# First principles

**No magic, and not alone.** When you ask [Variance Authority](README.md) which
tests to run, you should be able to see why it chose them and hand that choice
to the runner you already use. Asking for a list should give
you a list. Starting the run is a separate choice.

## Can a customer finish checkout?

Every line in checkout can run in a test while nobody tests whether a paid
order reaches the shop. Coverage is a useful map when you want to find an
untested line. When you want to know whether a customer can buy something,
follow a purchase through payment to the order the shop receives. What matters
to the customer happens between pieces that can each pass on their own.

## Reuse what the last run established

Before making a test run faster, ask which tests the edit gives you a reason
to run again. A change to the payment calculation can share a file with the
receipt formatter. If the last run recorded which tests entered each function,
you already have evidence to [choose the tests for that edit](selection-safety.md).
The saving comes from answering a question with work you already paid for.

## Leave execution to your runner

Your runner knows how to set up a checkout test, run its assertions and report
a failure. Variance can hand it a list of test files to skip. You can adopt
that one decision and keep the fixtures, assertions and failure output you
already rely on. [Extend what you already use](extend-what-you-use.md).

## Find the file first. Parse it when the question needs it.

To find the payment calculation, the [source index](source-index.md) can point
you to the file that declares it. If you then want to find a rounding operation
inside it, parse that file into a syntax tree and inspect the expression.
Finding the declaration requires neither reducing every word to its stem nor
recording every function call. The more specific question tells you which
detail is worth obtaining, and where.

## Build different workflows from the same API

Variance builds its own workflows from tools you can call through its
[public API](../packages/sense). In CI, give the selector a change and hand
its skip list to the runner. In an editor, pair a source line with the lookup
for tests that reached it and open one of those tests. Both workflows use the
same record of what ran. Only the first needs to assemble a test run.
