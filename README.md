<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

Variance Authority gives you and your coding agent evidence to choose what to
change, check what happened, and carry the result into the next change. Start
with the decision in front of you and use the runner, editor, and CI you already
have.

## Follow a coupon change from source to a failing test

In the [checkout example](examples/checkout-case), a coupon test starts failing
after a change to the minimum subtotal. You can start with the failing case or
with the policy you changed.

| Question | What Variance reads | What the example shows |
| --- | --- | --- |
| Where is the policy used? | The [source index](docs/source-index.md), built from the checkout | `ask discover` follows imports from the policy to discount calculation, checkout, and receipt. [Output](examples/checkout-case/artifacts/orientation.txt) |
| Who else is editing the same line? | Git worktrees and, when available, open pull requests | `ask concurrent` finds another worktree editing line 21 and reports that it could not read open pull requests. [Output](examples/checkout-case/artifacts/coordination.txt) |
| Which tests ran the changed calculation? | The [execution record](docs/execution-record.md) written by Vitest | `covering` names six cases that entered `applyDiscount`. Four reached the calculation, including a policy test and a receipt test. [Output](examples/checkout-case/artifacts/change.txt) |
| Why did the coupon test fail? | The recorded [test stories](docs/test-stories.md) for passing and failing runs | `story --compare outcome` shows `isEligible=true` on both passing runs and `false` on both failures. It names the file whose regions it could not compare. [Output](examples/checkout-case/artifacts/execution.txt) |

The source answer points to code to read. The run names the cases that went
through that code. A deeper recording of one case shows the branch it took and
what the code reported there.

## Follow the change cycle

Start at the decision you need to make. A finding from one can give you the
file, test, or observation to use in the next.

1. **Choose what needs attention.** Start with a reported symptom, a recurring
   retry, or a costly test. [Inspect retained run history](docs/view.md#what-each-tab-shows).
2. **Scope the change with others.** [Find where the change belongs](docs/path-agent-orientation.md)
   across the [languages Variance reads](docs/polyglot.md) and
   [check for overlapping work](docs/agent-questions.md#route-from-the-evidence).
3. **Make and check the change.** [Run the tests the edit needs](docs/test-an-edit.md)
   using what your runner recorded.
4. **Explain what happened.** [Follow a failed or stalled test](docs/path-test-failure.md)
   or [trace a visible change to its source](docs/explain-variance.md).
5. **Review and carry the result forward.** [Put the cases that ran beside the
   diff](docs/path-code-review.md), then [give the next checkout the mainline
   record](docs/record-lifecycle.md).

A [published mainline record](docs/sharing.md) can guide test selection on the
next change. When the share retains a series of runs, its timings and retries
can also tell you what to investigate next. [Find the guide for each decision](docs/README.md#follow-the-change-cycle).

## See a visual change traced to source

| Before | After | Diff |
| --- | --- | --- |
| ![A blue Variance button before the change.](examples/readme-case/artifacts/before.png) | ![The same Variance button in purple after the change.](examples/readme-case/artifacts/after.png) | ![The generated image diff, highlighting the repainted button in red.](examples/readme-case/artifacts/diff.png) |

The [generated report](examples/readme-case/artifacts/report.txt) names the
component and declaration behind the repaint:

```text
1 root(s): 0 authorized, 1 to review, 0 violation(s).
  [needs-review] Button — Button
      undeclared component change: `Button` (token/paint) reached 1 subject(s)
      examples/readme-case/src/Button.js:9
```

[Start from a UI state your harness already reaches](docs/start.md), or open
its integration recipe directly.

| Existing host | Integration recipe |
| --- | --- |
| Playwright Test | [`@variance-authority/playwright-test`](packages/playwright-test/README.md#add-an-observation-to-a-test) |
| Browserless Jest, Vitest, or Rstest with jsdom | [Capture in the test and render later](docs/start-unit.md) |
| Vitest browser mode | [`@variance-authority/vitest-browser`](packages/vitest-browser/README.md#register-the-command) |
| Storybook | [`@variance-authority/storybook-collector`](packages/storybook-collector/README.md#run-the-first-loop) |
| Application routes or a static build | [`@variance-authority/route-collector`](packages/route-collector/README.md#put-one-route-through-review) |
| Custom renderer, store, or pipeline | [`@variance-authority/observe`](packages/observe/README.md#choose-the-entrypoint) |

[Run the example](examples/readme-case) from a checkout to regenerate the
report and images.

## Use Variance with your agent or CI

- [Connect your agent](docs/agent-workflows.md) through the installed CLI or
  MCP. The skills shipped with the CLI help it choose a question and follow the
  answer. Agents can discover the guides through
  [`llms.txt`](https://variance-authority.dev/llms.txt).
- [Connect a test runner](docs/supported-frameworks.md#record-which-tests-ran-each-line)
  to record the cases that ran and [choose how CI passes that record to the
  next checkout](docs/record-lifecycle.md).
- [Choose a visual review setup](docs/flows.md) for local review, CI, or a
  review service you deploy.

## Documentation

[Find a guide for your task](docs/README.md) at
[variance-authority.dev](https://variance-authority.dev). The
[package map](docs/architecture.md#packages) describes the library entry points
and what each needs. [First principles](docs/first-principles.md) explains why
understanding needs to keep pace with the ability to change software.

### Where it fits

[Adoption gates](docs/gates.md) explains which checks visual review can support.
[Compare with the tools you already use](docs/comparison.md) for visual review,
test selection, and coverage.

Other examples cover [selection reuse](examples/selection-reuse),
[structural changes](examples/structural-change), and
[flake diagnosis](examples/dynamic-route-flake). The
[external cases](cases/README.md) exercise real hosts and runners.

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026
[Machine Garden](https://machine-garden.com/). [GitHub](https://github.com/Machine-Garden).
