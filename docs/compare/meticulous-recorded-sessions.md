# How Meticulous tests a pull request without written tests

Meticulous records people using your application, then replays those sessions on
each pull request and compares the screens. This page explains what is in a
recording, how old network responses can work with new code, and which defects a
replay cannot show.

Written in December 2026 from public sources. Meticulous and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What is recorded, and what is played back

A recorded session has the user's clicks and typing, the browser's stored state,
and each network request with its response. It has no pictures. The pictures are
made later, on your pull request:

1. Meticulous chooses sessions that ran the code you changed.
2. It replays each one twice, on the base commit and on your commit.
3. It takes screenshots during both replays and shows you the differences.

No backend runs in step 2. Requests are answered
[from the recording](https://app.meticulous.ai/docs/concepts/network-recording-and-patching),
in order: the second request for `/cart` gets the second recorded response. This
is why a cart that was empty and then had one item behaves the same way in the
replay.

## When your code asks for something new

Suppose your branch adds a `discount` field to the cart query. No old session
has that field. Meticulous looks in its other sessions for a request of the same
shape, meaning the same address and the same fields. The values may be
different.

If somebody has already used your branch in a recorded environment, there is a
response to borrow. If not, the replay may show an error or an empty area. That
is visible in the comparison, but it is a gap in the recordings and not a defect
in your code.

## Four changes, and who notices

| Change | Does a replay show it? |
|---|---|
| A CSS edit moves the checkout button | Yes, if a session opened checkout |
| The server now returns prices in cents | No. The replay uses the old response |
| A new error message that nobody has seen yet | No. That state was never recorded |
| A second click now leaves the panel empty | Yes, if a session clicked twice |

The third row matters most for new features. Recordings cover what people have
done. The [session pool](https://app.meticulous.ai/docs/how-to/testing-pool)
keeps sessions that together run as much different code as possible, so it
improves as more people use the application. On the first day of a feature, no
session has opened it.

## States that you write down

Variance Authority records nobody. It watches the stories and
tests that you already have, and stores which lines each one ran. That needs a
plugin in your build and an earlier run to read from. For a pull request it
[runs the ones that ran the changed
lines](../visual-review-cost.md#a-recorded-run-knows-which-states-touch-which-lines).
Choosing by the code that ran is an idea both tools share. They differ in where
the states come from.

The new error message shows the difference. You write a story for it, and it is
checked from its first pull request. If you forget to write it, nothing checks
it. The work of writing and repairing those tests is yours, and that is the work
Meticulous removes.

The two can also share material. Meticulous can
[record sessions from your existing Playwright tests](https://app.meticulous.ai/docs/session-recording/ingest-existing-tests),
so a flow you wrote once can serve both.

## Which gap do you have?

**Choose Meticulous** if the application is large, has few tests, and people use
it every day in an environment where you may record. Think about what the
recordings contain, because they include network responses.

**Choose written states** if you build a component library, if the important
screens are rare ones such as errors and empty lists, or if you may not record
users.

**Neither one tests the server.** If your defects come from the API, add tests
that call the real one.
