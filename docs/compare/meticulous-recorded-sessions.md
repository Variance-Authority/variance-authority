# How Meticulous tests a pull request without written tests

Meticulous records people using your application, then replays those sessions on
each pull request and compares the screens. So when somebody opens an empty
cart, puts one item in it and goes on to checkout, that visit can become a test
that nobody wrote. The same cart shows below what a recording holds, how its old
network responses can work with new code, and which defects a replay cannot
show.

Written in December 2026 from public sources. Meticulous and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What a recorded cart contains

The recorded session has the user's clicks and typing, the browser's stored
state, and each network request with its response. What it does not have is
pictures, because those are made later, on your pull request:

1. Meticulous chooses sessions that ran the code you changed.
2. It replays each one twice, on the base commit and on your commit.
3. It takes screenshots during both replays and shows you the differences.

No backend runs in step 2, so something else has to tell the page what is in the
cart. Requests are answered
[from the recording](https://app.meticulous.ai/docs/concepts/network-recording-and-patching),
in order, and the second request for `/cart` gets the second recorded response.
This is why a cart that was empty and then had one item behaves the same way in
the replay.

## When the cart asks for a discount

This works as long as your code asks the questions that the recording can
answer. Suppose your branch adds a `discount` field to the cart query. No old
session has that field, so Meticulous looks in its other sessions for a request
of the same shape, meaning the same address and the same fields, although the
values may be different.

If somebody has already used your branch in a recorded environment, there is a
response to borrow. If not, the replay may show an error or an empty area. You
will see that in the comparison, but it is a gap in the recordings and not a
defect in your code.

## Four changes to the shop, and who notices

A missing response can at least be seen. Some other changes make no visible
difference in a replay, depending on what was recorded:

| Change | Does a replay show it? |
|---|---|
| A CSS edit moves the checkout button | Yes, if a session opened checkout |
| The server now returns prices in cents | No. The replay uses the old response |
| A new error message that nobody has seen yet | No. That state was never recorded |
| A second click now leaves the panel empty | Yes, if a session clicked twice |

The third row matters most for new features, because recordings cover what
people have done, and on the first day of a feature no session has opened it.
The [session pool](https://app.meticulous.ai/docs/how-to/testing-pool) keeps
sessions that together run as much different code as possible, so it improves as
more people use the application.

## The error message that nobody has seen yet

While no session contains that message, you can still write the state down
yourself, and written states are what Variance Authority works from. It records
nobody. It watches the stories and tests that you already have and stores which
lines each one ran, which needs a plugin in your build and an earlier run to
read from. For a pull request it [runs the ones that ran the changed
lines](../visual-review-cost.md#a-recorded-run-knows-which-states-touch-which-lines).
Choosing by the code that ran is an idea both tools share, and they differ in
where the states come from.

So you write a story for the new error message, and it is checked from its first
pull request. If you forget to write it, nothing checks it. The work of writing
and repairing those tests is yours, and that is the work Meticulous removes.

The two can also share material, because Meticulous can
[record sessions from your existing Playwright tests](https://app.meticulous.ai/docs/session-recording/ingest-existing-tests),
and a flow you wrote once can then serve both.

## Which gap do you have?

**Choose Meticulous** if the application is large, has few tests, and people use
it every day in an environment where you may record. Think about what the
recordings contain, because they include network responses.

**Choose written states** if you build a component library, if the important
screens are rare ones such as errors and empty lists, or if you may not record
users.

**Neither one tests the server.** If your defects come from the API, add tests
that call the real one.

In the shop, that means a recorded visit for the moved checkout button, a
written story for the new error message, and a test that calls the real server
for the prices in cents.
