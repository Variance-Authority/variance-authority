<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

**Understand the code. Investigate the behavior. Check the work.**

[![npm version](https://img.shields.io/npm/v/@variance-authority/cli)](https://www.npmjs.com/package/@variance-authority/cli)
[![CI](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml)
[![Regions of this repository its tests run](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FVariance-Authority%2Fvariance-authority%2Frefs%2Fbadge%2Fmain%2Fregions-run.json)](docs/review-coverage.md)
[![MIT licence](https://img.shields.io/npm/l/@variance-authority/cli)](LICENSE)

An edit can take seconds. Finding where it belongs, and what it did, takes
investigation. Variance Authority gives you and your coding agent tools to find
the code a change concerns, see what a test ran, and compare a screen before and
after. Its answers come from your source and from recorded runs, and it works
with the test runner and CI you already have.

[Documentation](https://variance-authority.dev) ·
[Tutorials](docs/tutorials.md) ·
[Find a guide for your task](docs/how-to.md) ·
[Compare with your tools](docs/comparison.md)

## Understand the code

Who calls `applyDiscount`? One file imports it under another name, so a text
search for `applyDiscount` finds the import and misses the call:

```js
import { applyDiscount as discount } from './pricing.mjs';
export const total = discount(600);
```

```text
$ npm exec -- variance ask uses --name applyDiscount
checkout.mjs:1 (as discount); used on line 2
```

That line of the answer comes from an index of your source, so it needs no build
and no test run. You can also [search for code by what it
does](docs/orientation.md), or [connect your coding
agent](docs/agent-workflows.md) through the CLI or MCP so that it asks the same
questions before it edits.

## Investigate the behavior

A coupon test used to pass and now fails. Record it both ways, and one command
compares the runs. This is part of its output:

```text
$ npm exec -- variance story --name 'a coupon over its minimum takes its share off the total' --compare outcome
  only when it passed, on every reading:
    went into  applyDiscount  src/pricing/apply-discount.ts:12-25, the else of the if on 18
    said       » gave isEligible=true

  only when it threw, on every reading:
    went into  applyDiscount  src/pricing/apply-discount.ts:12-25, the then of the if on 18
    said       » gave isEligible=false
```

The runs separate at the `if` on line 18: the failing run decided the order was
not eligible for the coupon. [Compare two runs of a test](docs/test-stories.md),
[inspect a test that hangs](docs/path-test-failure.md), or read the [whole
example](examples/checkout-case).

## Check the work

**Run the tests your change needs.** Change one line of the Russian locale in
[Zod](docs/selection-zod.md), a library with 202 test files:

| Choose tests by | Test files to run |
| --- | ---: |
| The package graph | 201 |
| The files that load the changed module | 197 |
| **The record of what each test ran** | **6** |

Two of the six ran the changed line. The other four have no complete record, so
they always run. On an M4 Max with Node 26, the six took 1.5 seconds and the
whole suite 8.2. Over sixty real commits, the record skipped 57% of the test file
runs. [The method and the scripts](docs/selection-zod.md) are public.

**Then check what the change did:**

- [Review a visual change](#see-a-visual-change-traced-to-source) knowing which
  component is behind it and where it is in your source.
- [Run the old tests on the new code](docs/janus.md) when a change edits both,
  to catch a test rewritten to pass.
- [List the changed code no test guards](docs/how-to.md#choose-or-record-tests),
  or break code on purpose and see which tests notice.

## Try it

You need Node.js 22.15 or newer. Ask about your own code first. Put the name of
one of your exported functions in the last line:

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance index --wait
npm exec -- variance ask uses --name applyDiscount
```

To choose tests by what they ran, connect your test runner:
[Vitest](docs/vitest.md) · [Jest](docs/jest.md) ·
[Rstest](docs/rstest.md) · [Playwright](docs/playwright.md) ·
[Storybook](docs/storybook.md) · [`node:test`](docs/node-test.md) ·
[JUnit on the JVM](docs/jvm.md) · [pytest](docs/python.md) ·
[Cargo](docs/rust.md). Run the whole suite once to write the record. After an
edit, put an empty `VARIANCE_AUTHORITY_SINCE=` before your test command. It runs
the test files your edits reach since each last ran to the end:

```bash
$ VARIANCE_AUTHORITY_SINCE= npm test
variance-authority: selected 12 of 340
```

Here `npm test` starts Vitest, Jest, Rstest or Playwright. For the others, the
runner's page gives the command.

## Why you can trust a skipped test

- **No record, no skip.** Without a record, CI runs every test file, and the
  first line of output says why. A test file whose last recorded run failed or
  stopped early always runs.
- **The safeguards are model-checked.** In CI, a test with a missing or
  incomplete record must never be skipped. That rule is written in
  [TLA+](https://lamport.azurewebsites.net/tla/tla.html). Our CI checks the
  model, checks that deliberately wrong versions of the rule fail, and replays
  cases from it against the real code. [What the models cover, and what they do
  not](docs/selection-safety.md#the-safeguards-are-model-checked).
- **Your main branch is the backstop.** Keep running the whole suite there. That
  run makes the record [your branches
  read](docs/record-lifecycle.md#how-other-machines-get-the-mainlines-record), and
  it catches [what a skip can miss](docs/selection-safety.md#what-no-record-shows),
  such as a change to a file a test reads without importing it.
- **You can watch before you skip.** [Compare its choice with your full
  run](docs/selection-safety.md#try-it-before-it-skips-anything) on your own pull
  requests until you are convinced.

## See a visual change traced to source

| Before | After | Diff |
| --- | --- | --- |
| ![A blue Variance button before the change.](examples/readme-case/artifacts/before.png) | ![The same Variance button in purple after the change.](examples/readme-case/artifacts/after.png) | ![The generated image diff, highlighting the repainted button in red.](examples/readme-case/artifacts/diff.png) |

The [generated report](examples/readme-case/artifacts/report.txt) lists one
change to review: the `Button` component changed colour, and nobody declared that
change. The component is at line 9 of `Button.js`.

```text
1 root(s): 0 authorized, 1 to review, 0 violation(s).
  [needs-review] Button — Button
      undeclared component change: `Button` (token/paint) reached 1 subject(s)
      examples/readme-case/src/Button.js:9
```

[Run this example](examples/readme-case) from a checkout, or start from a screen
your tests already reach:

| Existing host | Integration recipe |
| --- | --- |
| Playwright Test | [`@variance-authority/playwright-test`](packages/playwright-test/README.md#add-an-observation-to-a-test) |
| Browserless Jest, Vitest, or Rstest with jsdom | [Capture in the test and render later](docs/start-unit.md) |
| Vitest browser mode | [`@variance-authority/vitest-browser`](packages/vitest-browser/README.md#register-the-command) |
| Storybook | [`@variance-authority/storybook-collector`](packages/storybook-collector/README.md#run-the-first-loop) |
| Application routes or a static build | [`@variance-authority/route-collector`](packages/route-collector/README.md#put-one-route-through-review) |
| Custom renderer, store, or pipeline | [`@variance-authority/observe`](packages/observe/README.md#choose-the-entrypoint) |

## Go further

- [Look up a question](docs/agent-questions.md) and what it needs. Agents can
  find these guides in [`llms.txt`](https://variance-authority.dev/llms.txt).
- [Split the suite across CI jobs](docs/sharding.md) by how long each test took
  last time.
- [Follow a change through a small shop](examples/checkout-case), from the edit
  to the failing test. The [external cases](cases/README.md) run real hosts and
  runners.
- Run a smaller example: [choose UI states from the source
  graph](examples/selection-reuse), [find a change that alters no
  pixel](examples/structural-change), or [separate an edit from an unstable
  image](examples/dynamic-route-flake).
- Read [what each package is for](docs/architecture.md#packages) and [why the
  project exists](docs/first-principles.md).

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026
[Machine Garden](https://machine-garden.com/). [GitHub](https://github.com/Machine-Garden).
