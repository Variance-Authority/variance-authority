# Greptile's confidence score: what 5/5 means before you auto-approve

Greptile reviews a pull request and gives it a score from 0 to 5, and it can
also approve the ones that score 5/5. This page explains what that score is made
of, which fact it does not include, and how to decide which pull requests may
merge without a person.

Take a pull request of 12 lines that rounds an invoice total in a new way. It is
small, it looks like the code around it, and the reviewer sees no issue, so say
it gets 5/5. No test in the repository calls that function.

Written in December 2026 from public sources. Greptile and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## How 12 lines of rounding can earn a 5

[The documentation](https://www.greptile.com/docs/code-review/first-pr-review)
names three inputs: how serious and how many the issues are, how complex the
change is, and how well it fits the patterns of your codebase. It describes the
score as depending on context. The invoice change has no reported issue, it is
short, and it looks like its neighbours.

The same inputs explain a lower number. A 3/5 does not always mean that Greptile
found a bug, because it can also mean that the change is large and unusual. So
read the comments, and do not ask an author to "get it to 5".

## Whether that 5 becomes an approval

With [auto-approve](https://www.greptile.com/docs/code-review/auto-approve-prs),
a clean 5/5 can receive an approval. You can also set the highest risk level
that may be approved this way, and Greptile reads the risk from the diff:

| Risk | Typical change |
| --- | --- |
| Low | Documentation, tests, styling |
| Medium | Application logic |
| High | Dependencies, build, shared core code |

Rounding an invoice total is application logic, so the change is medium risk.
Set this limit, because without one a 5/5 is approved at any level.

## The fact that is not in the diff

None of the documented inputs is about the missing test. The score is a
judgement of the text, while "did any test run these lines?" is a question about
your last test run.

Variance Authority records which code each test ran, so its review action can
make that question a separate check:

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

This check gives the same result for the same code and the same run, and you can
work out why it failed, but it has no judgement. It stops a harmless log line
that no test runs, and it passes a wrong formula that a test ran without
checking the result.

## Which changes can merge without a person

The score and the check answer different questions, so a policy you can start
with uses the risk level to decide when you need both:

1. Auto-approve at 5/5 with the limit at **Low**. Documentation and styling do
   not need a second person.
2. Raise the limit to **Medium** only for repositories where a required check
   confirms that tests ran the changed code.
3. Keep a person on **High**. A dependency upgrade can pass both.

## When Greptile's score is enough

If a person approves every pull request, you do not need the extra check. Use
the score to decide which pull request to open first. The check costs
[a recorder in your test runner](../review-coverage.md#record-your-tests) and a
CI job, which is worth it at the moment a merge no longer needs a person.

For the invoice change, that moment comes when the limit moves from Low to
Medium. Its 5/5 is a judgement of the 12 lines as text, and whether a test ran
them is not among the documented inputs of the score.
