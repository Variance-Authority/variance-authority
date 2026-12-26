# What a "test gap" means in code-review-graph

The code-review-graph GitHub Action comments on a pull request with a risk score
and a list of "Test gaps". A function that your tests do run, such as the small
`_round` helper below, can still be named in that comment as having no direct
test, because the tool looks for a link from a test to the function and does not
run the tests. This page follows `_round` through the comment, so that you can
read an entry before you write anything.

Written in December 2026 from public sources. code-review-graph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A helper that no test names

```python
# pricing.py
def _round(value):
    return round(value, 2)

def total(items):
    return _round(sum(item.price for item in items))

# test_pricing.py
def test_total():
    assert total([Item(1), Item(2)]) == 3
```

Suppose you change `_round`. `test_total` calls `total`, and `total` calls
`_round`, so a test does run your changed line. But no test names `_round`, and
that is what the comment is about.

The tool parses your repository into a graph of functions, calls and tests, and
reads the list from the edges between them. The
[Action's documentation](https://github.com/tirth8205/code-review-graph/blob/HEAD/docs/GITHUB_ACTION.md)
describes two groups in the comment:

- **Test gaps:** changed functions with no direct test. The comment names up to
  five.
- **Reached only through a caller:** functions that no test uses directly, but
  that a tested function calls. The comment names up to five more, and the risk
  score still counts them as untested.

`_round` belongs in the second group, because its only path from a test goes
through `total`. No test runs to produce the list. The graph is built on your
runner, and the documentation states that no code is sent elsewhere.

## What the entry for `_round` asks of you

The entry is right about the graph, and which group a function is in helps you
decide what to do about it. A private helper like `_round` may need nothing when
its caller has a good test, while a parser with many cases of its own may
deserve a direct test.

Not every link is as easy to see in the source code as the one from `total` to
`_round`. Laravel's container and routes connect a test to code that the
test never names, and for this reason the documentation marks PHP gaps as
estimates.

## The same helper in a recorded run

Another way to ask about `_round` is to run the tests and record which code
they enter. Variance Authority builds
[its own review comment](../review-coverage.md) from such a recorded run, and
there `_round` has a case, because `test_total` ran it. What gets a function
listed is code inside it that no test ran, such as an `else` branch that every
test avoids, and that can include a function with a direct test. So the two
lists differ in both directions:

| Situation | Edge from a test | Code that ran |
| --- | --- | --- |
| Helper run through its caller | Listed as indirect | Not listed |
| Direct test that skips one branch | Not listed | Listed |
| Route found by the framework | Can be listed | Not listed, if a test requested it |

The last column has a cost, because CI has to record the suite: you add a plugin
to the test runner's configuration and a job to the workflow. And neither column
shows that a test checks the result, since a test can run a line and assert
nothing about it.

## When the graph is enough

Keep the Action as it is when you want a comment without changing how tests run,
when the suite is too slow or too incomplete to record, or when the risk score
and the callers of the change are what you read. If your team wants a direct
unit test for each function, the first group is the list you need, and recorded
execution would hide some of its entries.
