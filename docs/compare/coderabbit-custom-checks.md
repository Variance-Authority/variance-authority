# Can a CodeRabbit custom check verify that a change is tested?

CodeRabbit can run custom checks on a pull request, written in plain English,
such as "every new API route has a test". This page explains what evidence such
a check has, why it cannot confirm that a test ran, and how to give it that
fact.

Written in December 2026 from public sources. CodeRabbit and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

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

## Where reading is not enough

Take a pull request that adds a branch to `applyCoupon`:

```ts
if (coupon.expired) return { price, reason: 'expired' };
```

The pull request also adds a test named "handles an expired coupon". Its fixture
has an `expiresAt` date but never sets `expired`, so the test takes the other
path and passes. The check finds a test file, a matching name and a call to the
right function. To see the problem it must work out the value of `coupon.expired`
by reading, and it may or may not do that.

An instruction such as "fail if the coverage is below 80%" has the same problem.
The agent has no result to read, unless something puts one in front of it.

## Put the evidence in the description

The check reads the pull request's description, so a CI job or the author can
add facts there. Variance Authority records which code each test
case ran, and prints a block made for this:

```bash
npm exec -- variance review --since origin/main --format handover
```

The block lists the changed functions, beginning with code that no recorded case
ran:

```text
- 🔴 `applyCoupon` in `src/cart.ts` — a part the record holds no case for; the rest 3 cases, near: `test/cart.test.ts`
```

Paste it [below the description](../agent-code-review.md#hand-the-first-reading-to-a-review-bot).
Then write the custom check for what it contains:

```text
Fail if the description lists a changed function marked 🔴 and
the author has not explained why it needs no test.
```

Now the check judges an explanation, which reading can do, and the run provides
the fact.

Two limits remain. The author can edit a description, so this is not a secure
gate. And the block is as old as the run behind it: record your tests again
after a new commit, then replace it.

## When the plain check is enough

If your team only needs a reminder to add tests, the instruction alone does the
job with nothing to install. The recorded run needs [setup in your test
runner](../test-level-coverage.md).

If you want a gate that no text can change, do not use an agent for it. Let the
CI job that has the test results fail, and leave CodeRabbit the questions that
need judgement.
