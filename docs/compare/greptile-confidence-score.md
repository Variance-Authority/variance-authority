# Greptile's confidence score: what 5/5 means before you auto-approve

Greptile reviews a pull request and gives it a score from 0 to 5. It can also
approve the ones that score 5/5. This page explains what the score is made of,
which fact it does not include, and how to decide which pull requests may merge
without a person.

Written in December 2026 from public sources. Greptile and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What goes into the number

[The documentation](https://www.greptile.com/docs/code-review/first-pr-review)
names three inputs: how serious and how many the issues are, how complex the
change is, and how well it fits the patterns of your codebase. It describes the
score as depending on context.

This has a practical result. A 3/5 does not always mean that Greptile found a
bug. It can also mean that the change is large and unusual. Read the comments,
and do not ask an author to "get it to 5".

## What auto-approval adds

With [auto-approve](https://www.greptile.com/docs/code-review/auto-approve-prs),
a clean 5/5 can receive an approval. You can also set a highest risk level,
which Greptile reads from the diff:

| Risk | Typical change |
| --- | --- |
| Low | Documentation, tests, styling |
| Medium | Application logic |
| High | Dependencies, build, shared core code |

Set this limit. Without one, a 5/5 is approved at any level.

## A clean review of code that nothing ran

Imagine a pull request of 12 lines that rounds an invoice total in a new way. It
is small, it looks like the code around it, and the reviewer sees no issue: 5/5,
medium risk. No test in the repository calls that function.

None of the documented inputs is about that. The score is a judgement of the
text. "Did any test run these lines?" is a question about your last test run.

Variance Authority records which code each test ran. Its review
action can make that a separate check:

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx jest
    fail-on-uncovered: 'true'
```

The job fails when a changed function contains code that no test ran. When you
[make it a required check](../review-coverage.md#require-it-or-show-a-badge),
the invoice change waits for a test, whatever its score.

The two kinds of answer behave differently. The check gives the same result for
the same code and the same run, and you can work out why it failed. But it has
no judgement. It stops a harmless log line that no test runs, and it passes a
wrong formula that a test ran without checking the result.

## A policy you can start with

1. Auto-approve at 5/5 with the limit at **Low**. Documentation and styling do
   not need a second person.
2. Raise the limit to **Medium** only for repositories where a required check
   confirms that tests ran the changed code.
3. Keep a person on **High**. A dependency upgrade can pass both.

If a person approves every pull request, you do not need this. Use the score to
decide which to open first. The extra check costs [a recorder in your test
runner](../review-coverage.md#record-your-tests) and a CI job. That is worth it
at the moment a merge no longer needs a person.
