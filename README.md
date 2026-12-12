<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

Variance Authority gives you and your coding agent evidence to decide what to
change, observe its effects, and make the next decision with the people who own
it. Start with the question in front of you and use the runner, editor, and CI
you already have.

## Questions about a checkout

The [checkout example](examples/checkout-case) asks separate questions about a
small shop. One changes the `SAVE10` minimum subtotal and compares passing and
failing test stories. Another considers an independent discount-cap edit and
checks for overlapping work and tests that ran the region before the edit.

| Question | What Variance reads | What the example shows |
| --- | --- | --- |
| Which files can reach the policy through imports? | The [source index](docs/source-index.md), built from the checkout | `ask discover` finds discount calculation, checkout, and receipt among files whose imports can lead to the policy. [Output](examples/checkout-case/artifacts/orientation.txt) |
| What differed when the minimum changed? | The recorded [test stories](docs/test-stories.md) for passing and failing runs | `story --compare outcome` shows `isEligible=true` on both passing runs and `false` on both failures. It names the file whose regions it could not compare. [Output](examples/checkout-case/artifacts/execution.txt) |
| Who else is editing the cap calculation? | Git worktrees and, when available, open pull requests | `ask concurrent` finds another worktree editing line 21 and reports that it could not read open pull requests. [Output](examples/checkout-case/artifacts/coordination.txt) |
| Which tests ran the cap calculation? | The [execution record](docs/execution-record.md) written by Vitest | `covering` names six cases that ran `applyDiscount` at the diff’s base. Four ran the region the edit changes, including a policy test and a receipt test. [Output](examples/checkout-case/artifacts/change.txt) |

## Follow the change cycle

Start at the decision you need to make. A finding can supply the file, test,
or observation for the next question.

1. **Find the uncertainty that matters.** Start with a reported symptom or
   [inspect retained run history](docs/view.md#what-each-tab-shows) from a share
   that keeps mainline records.
2. **State the intended outcome.** People decide what should change and what
   must stay the same. [Authored tests](docs/on-testing.md#tests-are-feedback-not-inventory)
   check behavior; a [visual claim](packages/report/README.md#check-a-run-against-what-you-said-you-were-doing)
   names a component or shape and can declare a limit on affected subjects.
3. **Intervene and observe.** [Find where the work belongs](docs/path-agent-orientation.md),
   check for [overlapping work](docs/agent-questions.md#route-from-the-evidence)
   against a mainline ref, and [run the tests an edit needs](docs/test-an-edit.md).
   A signed-in `gh` can include open pull requests in the overlap check.
4. **Account for the effects.** [Investigate a failed or stalled test](docs/path-test-failure.md)
   or [trace a visual change](docs/explain-variance.md), including what the
   available evidence did not observe.
5. **Decide what to do.** The owner reviews the evidence and chooses whether to
   accept, revise, seek more evidence, or stop. [Review a pull request](docs/path-code-review.md)
   or [a visual change](docs/path-visual-review.md), and record the decision and reason.
6. **Carry the learning forward.** A [published mainline record](docs/record-lifecycle.md)
   can guide a later checkout. Keep the decision and the conditions of the
   evidence where the next person can judge whether they apply.

[Find the guide for each decision](docs/README.md#follow-the-change-cycle).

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
