# Documentation

Use source, test runs, and browser observations to decide what to change and
check. Start with the documentation that meets your need.

## Tutorials

[Follow a function’s imports](tutorial-source.md) in a small project you create
for the lesson. You will find a call through a renamed import and see how a new
caller appears after you refresh the [source index](source-index.md). The lesson does not change
an existing project or require a test run or browser. [See all tutorials](tutorials.md).

## Follow one change through

The [checkout example](../examples/checkout-case) follows a proposed change to
its discount cap. First, the source index finds code that imports the pricing
policy and mentions coupons. Among the results, the receipt has a type import
through checkout; that is an import relationship, not a record of execution:

```text
src/receipt/receipt.ts (type import) → src/checkout/checkout.ts → …
```

[See the source answer](../examples/checkout-case/artifacts/orientation.txt).
Before editing the cap line, the Git answer finds another worktree editing that
same line. Sharing a line is not a conflict, and the shop's origin is a
repository on the machine, so there are no open proposals to read:

```text
worktree ../shop-coupons (coupons)
  same lines: src/pricing/apply-discount.ts 21
No open proposals to read: the mainline's remote `origin` is a repository on this machine.
```

[See the coordination answer](../examples/checkout-case/artifacts/coordination.txt).
After the cap edit, the recorded test run identifies the cases that ran the
changed region at the diff's base:

```text
12-25 function applyDiscount — 6 cases
21-24 continuation applyDiscount — 4 cases
```

[See the cases](../examples/checkout-case/artifacts/change.txt), including the
policy and receipt tests. Inspect them first, then run tests on the edited code.
The earlier run shows what ran at the base; it does not establish which other
tests are safe to skip or what will pass after the edit.

<a id="what-each-answer-needs"></a>
<a id="what-do-you-need-to-do"></a>
<a id="follow-a-task-through-to-a-result"></a>

## How-to guides

[Find a guide for your task](how-to.md). Start with a checkout to find code,
a recorded run to investigate test execution, a watcher to inspect a running
application, or a rendered state to compare an interface.

- [Choose tests for an edit](how-to-choose-tests.md) from a recorded run.
- [Write the tests a change needs](how-to.md#choose-or-record-tests) with
  `variance grow`, check what they notice with `variance proves`, and run the
  old tests on the new code with [`variance janus`](janus.md).
- [Find out why a test failed or hangs](path-test-failure.md).
- [Review a visual change](path-visual-review.md) with your existing harness.
- [Set up visual review in CI](placement.md#who-accepts-a-change), so a reviewer
  can accept a red check. Two example repositories show a smaller visual review
  setup than the one that page prints.
  [One renders a Storybook](https://github.com/Variance-Authority/example-storybook),
  keeps its baselines in the CI cache, and is set up for a reviewer to accept by
  ticking a box in the pull request's comment.
  [The other renders built HTML pages](https://github.com/Variance-Authority/example-static-site)
  and commits its baselines through git-LFS. There, a reviewer accepts by the same
  box, or by running the workflow with **accept** ticked.

<a id="start-from-the-tools-you-already-use"></a>

For setup, choose a [supported test runner](supported-frameworks.md) or an
[integration for your rendered UI](start.md).

<a id="give-your-coding-agent-the-same-evidence"></a>

## Reference

Look up [CLI commands and options](cli-reference.md#commands), a
[question and its inputs](agent-questions.md), the
[workspace commands and their answers](agent-workspace-api.md), or a
[package API](../packages). To connect a client, see the
[MCP reference](agent-mcp.md).

<a id="understand-the-model-when-you-need-it"></a>

## Explanation

[What a source, run or visual answer can support](evidence-field.md) explains
which evidence each reading supplies. [First principles](first-principles.md)
sets out why understanding matters when software changes,
[our promises](promises.md) says what must be true of every answer, and
[tests](tests.md) explains what a passing test can and cannot establish.
