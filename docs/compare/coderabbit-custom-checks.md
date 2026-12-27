# Can a CodeRabbit custom check verify that a change is tested?

CodeRabbit can run custom checks on a pull request, written in plain English,
such as "every new API route has a test". This page follows one such check
through a small change whose new test passes without taking the new branch. It
shows what evidence the check has, why that evidence does not confirm that a
test ran, and how to give the check that fact.

Written in December 2026 from public sources. CodeRabbit and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A test named "handles an expired coupon"

Take a pull request that adds a branch to `applyCoupon`:

```ts
if (coupon.expired) return { price, reason: 'expired' };
```

The pull request also adds a test named "handles an expired coupon". Its fixture
has an `expiresAt` date but never sets `expired`, so the test takes the other
path and passes, and nothing has run the new `return`. Whether a custom check
that asks for a test would notice depends on what the check has in front of it.

## What the check can look at

A custom pre-merge check is an instruction for an agent. According to [the
documentation](https://docs.coderabbit.ai/pr-reviews/custom-checks), the agent
works in a read-only sandbox:

| It can use | It cannot use |
| --- | --- |
| The diff, the title and the description | Your test suite: dependencies are not installed |
| Linked issues and the review discussion | `node_modules` |
| Shell commands that read the repository | `dist` and other build output |

So it can search for a test file, read it, and judge whether the test looks
right for the change. Many good rules need no more than that: a migration has a
rollback, a new setting is documented, a public function has a comment.

## What reading finds in the coupon test

In our pull request the check finds a test file, a matching name and a call to
the right function, and all three suggest that the change is tested. To see the
problem, it must work out the value of `coupon.expired` by reading, and it may
or may not do that.

Asking for a number instead, as in "fail if the coverage is below 80%", has the
same problem, because the agent has no result to read unless something puts one
in front of it.

## Put the result in the description

The left column of the table has a place for that result: the check reads the
pull request's description, and a CI job or the author can add facts there.
Variance Authority records which code each test case ran, and prints a block
made for this:

```bash
npm exec -- variance review --since origin/main --format handover
```

The block lists the changed functions, beginning with code that no recorded case
ran, so a line about `applyCoupon` looks like this:

```text
- 🔴 `applyCoupon` in `src/cart.ts` — a part the record holds no case for; the rest 3 cases, near: `test/cart.test.ts`
```

Paste the block [below the description](../agent-code-review.md#hand-the-first-reading-to-a-review-bot),
then write the custom check for what it contains:

```text
Fail if the description lists a changed function marked 🔴 and
the author has not explained why it needs no test.
```

Now the run provides the fact, and the check judges an explanation, which
reading can do.

Two limits remain:

- The author can edit a description, so this is not a secure gate.
- The block is as old as the run behind it, so after a new commit you have to
  record your tests again and replace it.

## When the plain check is enough

If your team only needs a reminder to add tests, stay with the instruction
alone, because it does the job with nothing to install, while the recorded run
needs [setup in your test runner](../test-level-coverage.md).

If you want a gate that no text can change, do not use an agent for it. Let the
CI job that has the test results fail, and leave CodeRabbit the questions that
need judgement. In the coupon pull request, whether any test took the new branch
is a question for the run. Whether the author has a good reason to leave it
without a test is one that CodeRabbit can judge by reading.
