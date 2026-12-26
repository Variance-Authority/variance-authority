# What a "test gap" means in code-review-graph

The code-review-graph GitHub Action comments on a pull request with a risk score
and a list of "Test gaps". This page explains how it decides that a function has
no test, why a function that your tests do run can be on the list, and how to
read the list before you write anything.

Written in December 2026 from public sources. code-review-graph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The list comes from edges in a graph

The tool parses your repository into a graph of functions, calls and tests. The
[Action's documentation](https://github.com/tirth8205/code-review-graph/blob/HEAD/docs/GITHUB_ACTION.md)
describes two groups in the comment:

- **Test gaps:** changed functions with no direct test. The comment names up to
  five.
- **Reached only through a caller:** functions that no test uses directly, but
  that a tested function calls. The comment names up to five more, and the risk
  score still counts them as untested.

No test runs to produce the list. The graph is built on your runner, and the
documentation states that no code is sent elsewhere.

## Read an entry with an example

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

You change `_round`. `test_total` calls `total`, and `total` calls `_round`. No
test names `_round`, so it belongs in the second group. The entry is right about
the graph, and a test does run your changed line.

You can use that distinction. A private helper with a good test on its caller
may need nothing. A parser with many cases of its own may deserve a direct test.

Some links are hard to see in source code. The documentation marks PHP gaps as
estimates for this reason: Laravel's container and routes connect a test to code
that the test never names.

## Compare it with the code that ran

Variance Authority builds
[its own review comment](../review-coverage.md) from a recorded run. In the
example, `_round` has a case, because `test_total` ran it. A function is listed
when it contains code that no test ran, such as an `else` branch that every test
avoids. That can include a function with a direct test.

| Situation | Edge from a test | Code that ran |
| --- | --- | --- |
| Helper run through its caller | Listed as indirect | Not listed |
| Direct test that skips one branch | Not listed | Listed |
| Route found by the framework | Can be listed | Not listed, if a test requested it |

To get the last column, CI has to record the suite: you add a plugin to the
test runner's configuration and a job to the workflow. Neither column shows that
a test checks the result. A test can run a line and assert nothing about it.

## When the graph is enough

Keep the Action as it is when you want a comment without changing how tests run,
when the suite is too slow or too incomplete to record, or when the risk score
and the callers of the change are what you read. If your team wants a direct
unit test for each function, the first group is the list you need, and recorded
execution would hide some of its entries.
