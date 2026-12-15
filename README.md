<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

Which tests ran the code you’re about to change? Why did a passing checkout
start failing? Variance Authority connects source, recorded test runs and
visual changes so you and your coding agent can investigate an edit and review
its effects. It works with the runner, editor and CI you already have.
Start with a [hands-on tutorial](docs/tutorial-source.md),
[find a guide for your task](docs/how-to.md),
[look up a question](docs/agent-questions.md), or
[understand the evidence](docs/evidence-field.md).

## Investigate an edit to a checkout

The [checkout example](examples/checkout-case) is a small shop whose Vitest
suite [records which cases ran each line](docs/supported-frameworks.md#record-which-tests-ran-each-line).
The commands come from `npm install --save-dev @variance-authority/cli`. After
editing the discount cap in `applyDiscount`, ask which tests ran the changed
region in the recorded version:

```text
$ npm exec -- variance covering --since HEAD
  src/pricing/apply-discount.ts
    12-25 function applyDiscount — 6 cases
      …
    21-24 continuation applyDiscount — 4 cases
      src/checkout/apply-coupon.test.ts > a coupon code is read whatever its case and spacing
      src/checkout/apply-coupon.test.ts > a coupon over its minimum takes its share off the total
      src/pricing/policy.test.ts > no coupon takes more than the policy allows
      src/receipt/receipt.test.ts > a receipt names the coupon and the amount it took off
```

Six cases ran `applyDiscount` at the diff’s base, and four of them ran the
lines the cap edit changes ([full output](examples/checkout-case/artifacts/change.txt)).
Those four are the ones whose result can move with the cap: a coupon applied,
the policy limit, and the receipt that prints the amount. They are where to look
first. The count alone does not establish which tests are safe to skip: it says
what ran before the edit, not what the edited code will reach.

A separate edit raises the `SAVE10` minimum subtotal, and one coupon test
starts failing. `variance story --compare outcome` sets the passing and
failing runs of that test side by side: `isEligible=true` on both passing runs
and `false` on both failures, so eligibility is where they diverged. It also
names what it could not observe: the record holds no line-level regions for
`src/pricing/coupons.ts` as those runs saw it, so that file was left out of the
comparison ([output](examples/checkout-case/artifacts/execution.txt)).

The same example finds [which files import their way to the
policy](examples/checkout-case/artifacts/orientation.txt) from the source index
alone, and [another worktree editing the cap line](examples/checkout-case/artifacts/coordination.txt)
from Git. [Follow one change through](docs/README.md#follow-one-change-through)
shows how each answer feeds the next.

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
  to record the cases that ran, on a [JVM](docs/jvm.md), with
  [pytest](docs/python.md) or with [Cargo](docs/rust.md) too, and [choose how
  CI passes that record to the next checkout](docs/record-lifecycle.md).
- [Write the tests a change needs](docs/how-to.md#choose-or-record-tests):
  `variance grow` lists the regions no test guards, `variance proves` breaks
  each region to show which tests notice, and [`variance janus`](docs/janus.md)
  runs the old tests on the new code.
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
