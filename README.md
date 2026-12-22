<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

**Run only the tests that ran the code you changed.**

[![npm version](https://img.shields.io/npm/v/@variance-authority/cli)](https://www.npmjs.com/package/@variance-authority/cli)
[![CI](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml)
[![Regions of this repository its tests run](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FVariance-Authority%2Fvariance-authority%2Frefs%2Fbadge%2Fmain%2Fregions-run.json)](docs/review-coverage.md)
[![MIT licence](https://img.shields.io/npm/l/@variance-authority/cli)](LICENSE)

Variance Authority records which lines each test runs, in the test runner you
already use. When you change a line, that record picks the tests to run. When a
test fails, it can show where the failing run went a different way from a passing
one. Visual review names the component behind a changed screen, and where it is
in your source.

[Documentation](https://variance-authority.dev) ·
[Set up your runner](docs/supported-frameworks.md) ·
[Tutorials](docs/tutorials.md) ·
[Compare with your tools](docs/comparison.md)

## One changed line, 6 test files instead of 201

Change one line of the Russian locale in [Zod](docs/selection-zod.md), a library
with 202 test files:

| Choose tests by | Test files to run |
| --- | ---: |
| The package graph | 201 |
| The files that load the changed module | 197 |
| **The record of what each test ran** | **6** |

Two of the six ran the changed line. The other four have no complete record, so
they always run. On an M4 Max with Node 26, the six took 1.5 seconds and the
whole suite 8.2. Over sixty real commits, the record skipped 57% of the test file
runs, and recording added no measurable time. [The method and the
scripts](docs/selection-zod.md) are public.

## What you can do with it

- **Shorten CI and the edit loop.** [Leave out the tests a change did not
  reach](docs/test-an-edit.md), and [split the rest across
  jobs](docs/sharding.md) by how long each took last time.
- **Find out why a test failed.** [Compare a passing and a failing
  run](docs/test-stories.md) of the same test, down to the branch and the value
  that differ.
- **Review what changed on screen.** [Approve a visual change](docs/flows.md)
  knowing which component is behind it and where it is in your source, on
  machines you control.
- **Catch a test rewritten to pass.** [Run the old tests on the new
  code](docs/janus.md) when a change edits both.
- **Find what no test checks.** [List the code a change leaves
  unguarded](docs/how-to.md#choose-or-record-tests), then break it on purpose
  and see which tests notice.
- **Give your coding agent facts.** [Answer its
  questions](docs/agent-workflows.md) about who uses a name or which tests ran a
  line, through the CLI or MCP. It can find these guides in
  [`llms.txt`](https://variance-authority.dev/llms.txt).

## Try it

You need Node.js 22.15 or newer.

1. Follow the short setup for your runner:
   [Vitest](docs/vitest.md) · [Jest](docs/jest.md) ·
   [Rstest](docs/rstest.md) · [Playwright](docs/playwright.md) ·
   [Storybook](docs/storybook.md) · [`node:test`](docs/node-test.md) ·
   [JUnit on the JVM](docs/jvm.md) · [pytest](docs/python.md) ·
   [Cargo](docs/rust.md)
2. Run the whole suite once. That run writes the record.
3. Change a line and run your tests again with `VARIANCE_AUTHORITY_SINCE` set.
   Leave it empty to run the test files your edits reach since each last ran to
   the end:

```bash
$ VARIANCE_AUTHORITY_SINCE= npm test
variance-authority: selected 12 of 340
```

Step 3 is the same for Vitest, Jest, Rstest, Playwright and `node:test`. For the
others, the runner's page gives the command.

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

- [Find a guide for your task](docs/how-to.md), or [look up a
  question](docs/agent-questions.md).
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
