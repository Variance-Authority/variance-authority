# How Codecov calculates `codecov/patch`, and what 100% leaves open

`codecov/patch` is the status Codecov adds to a pull request for the lines you
changed. It can be red while the project's coverage hardly moves, and green
while a test is missing. A function with four lines to run is enough to show
both, so this page calculates its patch coverage by hand, and then shows how to
find out which test ran a changed line.

Written in December 2026 from public sources. Codecov and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Four new lines that set a shipping fee

A pull request changes this function, and the four lines of the body that can
run are all new:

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
adjusted](https://docs.codecov.com/docs/commit-status). For this function that
is four lines. Codecov [calls each line a hit, a partial or a
miss](https://docs.codecov.com/docs/about-code-coverage), and divides the hits
by all three. A partial is a line that ran, but not for each of its branches. It
exists only if your report contains branches, which is why the same tests can
give two numbers:

| Tests in the pull request | Report with lines only | Report with branches |
|---|---|---|
| None | 0 of 4, 0% | 0 of 4, 0% |
| `shippingFee(50, false)` | 3 of 4, 75% | 1 of 4, 25% |
| Also `shippingFee(50, true)` | 4 of 4, 100% | 3 of 4, 75% |
| Also `shippingFee(150, false)` | 4 of 4, 100% | 4 of 4, 100% |

In the second row, the one test runs every line except `return 15`, so by lines
it is 3 of 4. But the `if` and the conditional expression each took one
side, so with branches both are partial, and only `return fee` is still a hit.

## Why 75% can be red

Whether 75% is good enough depends on the target the status compares it with.
[By default the target is `auto`](https://docs.codecov.com/docs/commit-status):
the coverage of the commit you branched from. If the project was at 80%, a patch
at 75% is red. A team can set a fixed number instead.

The project status can be green at the same time, because it uses all lines of
the repository, and four lines hardly move it. To turn the patch green as well,
test the changed lines and branches that Codecov marks as missed or partial.

## What the green 100% leaves open

In the third row, a report with lines only is already at 100%. That number
leaves three things about `shippingFee` open:

- **A path that never ran.** Both tests use a total of 50, so no test has used a
  total over 100. A report with branches still counts that line as a partial.
- **A line that ran by accident.** Suppose the only test that runs `shippingFee`
  is an end-to-end test that opens the order page and checks the heading. Every
  line it ran counts as a hit, although no test checks a fee.
- **Which test it was.** The report Codecov usually receives adds all tests
  together. [Coverage for each test is seldom
  kept](../compare-coverage.md#why-per-test-coverage-is-rare), so the file
  cannot name that end-to-end test.

## Ask which test ran `shippingFee`

Variance Authority keeps that name, because it records [what each test ran, by
function and branch](../execution-record.md). Two commands use the record on a
pull request:

```bash
variance covering --file src/shipping.ts --function shippingFee
variance review --fail-on-uncovered
```

The first [lists the tests that ran the
function](../own-fewer-tests.md#ask-which-tests-cover-a-line), so if you see
only an end-to-end test, you know what to write. The second exits with 1 when a
function you changed contains code that no test ran, such as the body of
`if (express)`. It does not see the untested total over 100, because [the two
sides of a `? :` count as one](../execution-record.md), so here a Codecov report
with branches shows more.

Recording has a cost: you wrap the runner's configuration and [keep the record
between CI runs](../sharing.md). For one patch number alone, that is too much
work. The reason most projects would create the record is that it can also
[leave out the tests a change does not need](../selecting.md).

## Codecov for the number, a record for the name

If your pull requests are small and reviewers read the tests, `codecov/patch` is
enough. Keep Codecov, too, for what it does as a service: a percentage a team
can require on each pull request, and a history of it. [Variance Authority has
no percentage gate and no
trend](../compare-coverage.md#what-it-does-not-replace), and its percentage
counts functions and branches, so the two numbers differ.

With either one, a line that ran is still only a line that ran. Neither tool can
tell you that a test checks the fee.
