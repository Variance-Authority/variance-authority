# How Codecov calculates `codecov/patch`, and what 100% leaves open

`codecov/patch` is the status Codecov adds to a pull request for the lines you
changed. It can be red while the project's coverage rises, and green while a test
is missing. This page calculates one by hand, explains both cases, and shows how
to find out which test ran a changed line.

Written in December 2026 from public sources. Codecov and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Calculate one

A pull request changes this function. The four lines of the body that can run
are all new:

```ts
export function shippingFee(total: number, express: boolean) {
  if (express) {
    return 15;
  }
  const fee = total > 100 ? 0 : 5;
  return fee;
}
```

[The patch status counts only lines the pull request
adjusted](https://docs.codecov.com/docs/commit-status). Codecov [calls a line a
hit, a partial or a miss](https://docs.codecov.com/docs/about-code-coverage), and
divides the hits by all three. A partial is a line that ran, but not for each of
its branches. It exists only if your report contains branches, so the same tests
can give two numbers:

| Tests in the pull request | Report with lines only | Report with branches |
|---|---|---|
| None | 0 of 4, 0% | 0 of 4, 0% |
| `shippingFee(50, false)` | 3 of 4, 75% | 1 of 4, 25% |
| Also `shippingFee(50, true)` | 4 of 4, 100% | 3 of 4, 75% |
| Also `shippingFee(150, false)` | 4 of 4, 100% | 4 of 4, 100% |

In the second row, the `if` and the conditional expression each took one side, so
both are partial.

The status compares that number with a target. [By default the target is
`auto`](https://docs.codecov.com/docs/commit-status): the coverage of the commit
you branched from. If the project was at 80%, a patch at 75% is red. A team can
set a fixed number instead.

The project status uses all lines of the repository, so four lines hardly move
it. That is how one can be red while the other is green. To turn the patch
green, test the changed lines and branches that Codecov marks as missed or
partial.

## What 100% leaves open

**A path that never ran**, if the report has lines only. The third row reaches
100% before any test uses a total over 100.

**A line that ran by accident.** Suppose the only test that runs `shippingFee` is
an end-to-end test that opens the order page and checks the heading. Every
line it ran counts as a hit, and no test checks a fee.

**Which test it was.** The report Codecov usually receives adds all tests
together. [Coverage for each test is seldom
kept](../compare-coverage.md#why-per-test-coverage-is-rare), so the file cannot
name the test.

## Ask which test ran the function

Variance Authority records [what each test ran, by function and
branch](../execution-record.md). Two commands use it on a pull request:

```bash
variance covering --file src/shipping.ts --function shippingFee
variance review --fail-on-uncovered
```

The first [lists the tests that ran the
function](../own-fewer-tests.md#ask-which-tests-cover-a-line). If you see only an
end-to-end test, you know what to write. The second exits with 1 when a function
you changed contains code that no test ran, such as the body of `if (express)`.
It does not see the untested total over 100: [the two sides of a `? :` count as
one](../execution-record.md), so here a Codecov report with branches shows more.

The same record can [leave out the tests a change does not
need](../selecting.md), which is the reason most projects would create it. For
one patch number alone, recording is too much work: you wrap the runner's
configuration and [keep the record between CI
runs](../sharing.md).

A recorded line is still only a line that ran. Neither tool can tell you that
the test checks the fee.

## Codecov for the number, a record for the name

Keep Codecov for what it does as a service: a percentage a team can require on
each pull request, and a history of it.
[Variance Authority has no percentage
gate and no trend](../compare-coverage.md#what-it-does-not-replace), and its
percentage counts functions and branches, so the two numbers differ.

If your pull requests are small and reviewers read the tests, `codecov/patch` is
enough.
