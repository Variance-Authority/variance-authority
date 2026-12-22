<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority logo" width="800">
  </a>
</p>

# Variance Authority

**Understand the code. Investigate the behavior. Check the work.**

[![npm version](https://img.shields.io/npm/v/@variance-authority/cli)](https://www.npmjs.com/package/@variance-authority/cli)
[![CI](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml)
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

Who calls `applyDiscount`? In this [two-file shop](docs/tutorial-source.md), one
file imports it under another name, so a text search for `applyDiscount` finds the
import and misses the call:

```js
import { applyDiscount as discount } from './pricing.mjs';
export const total = discount(600);
```

```text
$ npm exec -- variance ask uses --name applyDiscount
checkout.mjs:1 (as discount); used on line 2
```

That line of the answer comes from an index of your source, so it needs no build
and no test run. The index reads imports in JavaScript, TypeScript, stylesheets,
Python, Rust, Java, Kotlin and Swift. From the same checkout you can:

- [Search for code by what it does](docs/orientation.md) when you do not know
  its name.
- [See who else is changing the same
  lines](docs/agent-questions.md#route-from-the-evidence), in another worktree or
  on a recently pushed branch, before you or your agents edit them.
- [Connect your coding agent](docs/agent-workflows.md) through the CLI or MCP, so
  that it asks the same questions before it edits.

## Investigate the behavior

In [another example shop](examples/checkout-case), a coupon test used to pass and
now fails. Record it both ways, and one command compares the runs:

```text
$ npm exec -- variance story --name 'a coupon over its minimum takes its share off the total' --compare outcome
  …
  left out of the comparison: src/pricing/coupons.ts, each run at a text whose regions the record cannot name

  only when it passed, on every reading:
    went into  applyDiscount  src/pricing/apply-discount.ts:12-25, the else of the if on 18
    went into  applyDiscount  src/pricing/apply-discount.ts:12-25, past the if on 21-24
    said       » gave isEligible=true

  only when it threw, on every reading:
    went into  applyDiscount  src/pricing/apply-discount.ts:12-25, the then of the if on 18
    said       » gave isEligible=false
```

The runs separate at the `if` on line 18: the failing run decided the order was
not eligible for the coupon. The answer also names the file it could not compare,
so you know where else to look. Start from your own question:

- [Why does this test fail or hang?](docs/path-test-failure.md)
- [Why did this branch go
  red?](packages/cli/README.md#culprit-why-a-run-on-a-branch-went-red) A flaky
  test, the order of the tests, the environment, or one commit.
- [Which code slows down faster than its data
  grows?](docs/quadratic-complexity.md) The tests you already have can show it,
  with no benchmark to write.
- [Which tests ran this line?](packages/editors/README.md) See them beside the
  code in VS Code or a JetBrains IDE, or [open the whole record as one
  page](docs/view.md).

## Check the work

**Run the tests your change needs, and skip the rest.** Change one line of the
Russian locale in [Zod](docs/selection-zod.md), a validation library with 202 test
files:

| Choose tests by | Test files to run |
| --- | ---: |
| The package graph | 201 |
| The files that load the changed module | 197 |
| **The record of what each test ran** | **6** |

Two of the six ran the changed line. The other four have no complete record, so
they run too. On an M4 Max with Node 26, the six took 1.5 seconds and the
whole suite 8.2. Over sixty real commits, the record skipped 57% of the test file
runs that running everything would take. Choosing by imports alone started fewer
still, but it could not see tests that a setup file or a dependency change had
reached. [The method and the scripts](docs/selection-zod.md) are public.

**Then check what the change did:**

- [Review a visual change](#a-visual-change-traced-to-source) knowing which
  component is behind it and where it is in your source.
- [Get one comment on each pull request](docs/review-coverage.md) that names the
  changed functions no test ran. A GitHub Action posts it.
- [Run the old tests on the new code](docs/janus.md) when a change edits both,
  to catch a test rewritten to pass.
- [List the changed code no test guards](docs/how-to.md#choose-or-record-tests),
  or break code on purpose and see which tests notice.
- [Find tests that do more than they need](docs/path-lean-suite.md), and shrink,
  merge or delete them.

### A visual change, traced to source

| Before | After | Diff |
| --- | --- | --- |
| ![A blue Variance button before the change.](examples/readme-case/artifacts/before.png) | ![The same Variance button in purple after the change.](examples/readme-case/artifacts/after.png) | ![The generated image diff, highlighting the repainted button in red.](examples/readme-case/artifacts/diff.png) |

The [generated report](examples/readme-case/artifacts/report.txt) lists one
change to review: the `Button` component changed colour, and nobody had marked
that change as intended. The component is at line 9 of `Button.js`.

```text
1 root(s): 0 authorized, 1 to review, 0 violation(s).
  [needs-review] Button — Button
      undeclared component change: `Button` (token/paint) reached 1 subject(s)
      examples/readme-case/src/Button.js:9
```

[See how the example is built](examples/readme-case), or [connect the screens your
tests already reach](#screens-for-visual-review).

## Try it

You need Git, Node.js 22.15 or newer, and [a supported
platform](docs/native-code.md#platforms-and-architectures): macOS on Apple silicon,
Linux with glibc, or Windows on x64. Ask about your own code first. Put the name of
one of your exported functions in the last line:

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance index --wait
npm exec -- variance ask uses --name applyDiscount
```

To choose tests by what they ran, open the page for [your test
runner](#test-runners) and connect it. Run the whole suite once to write the
record. After an edit, put an empty `VARIANCE_AUTHORITY_SINCE=` before your test
command. It runs the test files your edits reach since each last ran to the end:

```bash
$ VARIANCE_AUTHORITY_SINCE= npm test
variance-authority: selected 12 of 340
```

Here `npm test` starts Vitest, Jest, Rstest or Playwright. For the others, the
runner's page gives the command.

## What it works with

### Test runners

These runners leave out the tests a change did not reach, inside the command you
already use:

- [Vitest 4.1 or newer](docs/vitest.md)
- [Jest 30](docs/jest.md)
- [Rstest](docs/rstest.md)
- [Playwright](docs/playwright.md)
- [`node:test`](docs/node-test.md)

For [Storybook](docs/storybook.md), `variance run --since` leaves them out.

For [JUnit on the JVM](docs/jvm.md), [pytest](docs/python.md) and
[Cargo](docs/rust.md), `variance select` prints the tests to skip, and your
script leaves them out.

[Compare what each runner supports](docs/supported-frameworks.md), see which
runners are not recorded, or connect one of your own.

### Screens for visual review

| Where your screens run now | Integration recipe |
| --- | --- |
| Playwright Test | [`@variance-authority/playwright-test`](packages/playwright-test/README.md#add-an-observation-to-a-test) |
| Browserless Jest, Vitest, or Rstest with jsdom | [Capture in the test and render later](docs/start-unit.md) |
| Rstest with a browser page | [Observe the page a test already drives](docs/start-rstest.md#in-place-observe-the-page-the-test-is-already-driving) |
| Vitest browser mode | [`@variance-authority/vitest-browser`](packages/vitest-browser/README.md#register-the-command) |
| Storybook | [`@variance-authority/storybook-collector`](packages/storybook-collector/README.md#run-the-first-loop) |
| Application routes or a static build | [`@variance-authority/route-collector`](packages/route-collector/README.md#put-one-route-through-review) |
| Custom renderer, store, or pipeline | [`@variance-authority/observe`](packages/observe/README.md#choose-the-entrypoint) |

## How it works

The tools share three kinds of evidence. You can start with one and add the others
when you have a question for them:

| Evidence | Where it comes from | What it can answer | What it cannot |
| --- | --- | --- | --- |
| **What the source declares** | `variance index` reads your checkout and writes a [source index](docs/source-index.md) | Where a name is declared, and which files import it | Whether any test ran that code |
| **What a test ran** | Your test runner writes an [execution record](docs/execution-record.md) while the suite runs | Which tests ran a line, and where a passing and a failing run separate | Whether a test would notice a wrong result |
| **What a screen showed** | A [capture](docs/information.md) keeps the markup, the accessible names and the styles; in a browser, the layout and the image too | What changed on the screen, and which component is behind it | Whether you wanted the change |

When the evidence for a question is missing, the answer says so. [See why two
answers can differ](docs/evidence-field.md) about the same change.

The tools run on your machine and in your CI. The index and the record are kept
in [one cache directory](docs/cache.md), inside `node_modules` unless you choose
another place. You can delete it: the next run is slower, and no approved image is
lost.

### Why you can trust a skipped test

- **No record, no skip.** Without a record, CI runs every test file, and the
  first line of output says why. CI also runs every test file whose last recorded
  run failed or stopped early.
- **Some of the safeguards are model-checked.** In CI, a test with a missing or
  incomplete record must never be skipped. That rule is written in
  [TLA+](https://lamport.azurewebsites.net/tla/tla.html). Our CI checks the
  model, checks that deliberately wrong versions of the rule fail, and replays
  cases from it against the real code. [What the models cover, and what they do
  not](docs/selection-safety.md#some-of-the-safeguards-are-model-checked).
- **Your main branch is the backstop.** Keep running the whole suite there. That
  run makes the record [your branches
  read](docs/record-lifecycle.md#how-other-machines-get-the-mainlines-record), and
  it catches [what a skip can miss](docs/selection-safety.md#what-no-record-shows),
  such as a change to a file a test reads without importing it.
- **You can watch before you skip.** [Compare its choice with your full
  run](docs/selection-safety.md#try-it-before-it-skips-anything) on your own pull
  requests until you are convinced.

## Put it to work

**With your coding agent.** The CLI answers in text an agent can read from its
shell. It ships [two skills](docs/agent-cli.md#point-an-agent-at-it), one for the
commands and one for writing and fixing tests. If your client uses MCP, [add the
server](docs/agent-workspace-api.md#add-the-mcp-server). An agent can find every
guide in [`llms.txt`](https://variance-authority.dev/llms.txt).

**In CI.** [Make a slow suite faster](docs/path-faster-ci.md) one step at a time:
[split it across jobs](docs/sharding.md) by how long each test file took, run only
what a change needs, then let the next push run only what it changed. [Share the main branch's
results](docs/sharing.md), so that a laptop and a pull request can both read them.

**With your team.** [Review a pull request](docs/path-code-review.md) with the
tests that ran each change beside the diff. For visual review, [choose where
approved images are kept and who approves them](docs/flows.md). If you want a
review page and a history, host [Tribunal](packages/tribunal/README.md), our review
service, on your own infrastructure.

### More questions it answers

| Your question | Guide |
| --- | --- |
| Which installed package already does this job? | [Your tech stack](docs/tech-stack.md) |
| How do my packages build on each other, and which import breaks the rules? | [Package layers and restrictions](docs/boundaries.md) |
| Does this release remove a name people import? | [Compare a public API](docs/how-to-check-public-api.md) |
| In what order did this test run my code? | [Test stories](docs/test-stories.md) |
| What is my suite waiting for, or what did that click run? | [Watch a live run](docs/vantage.md) |
| Is this screen unstable, or did it change? | [Flakiness](docs/flakiness.md) |
| What does this feature flag change on screen? | [Compare two variants](docs/a-b-testing.md) |
| Did my edit blur a heading into its text, or a row into its group? | [Presentation](docs/presentation.md) |
| Why does the approved image look like this? | [The baseline changelog](docs/changelog.md) |
| How far has this design moved over many approvals? | [History](docs/history.md) |

## Find your way around

- **Learn it.** Follow a [tutorial](docs/tutorials.md), or pick [the guide for your
  task](docs/how-to.md). To find the command for a question, and what it needs, use
  [the question list](docs/agent-questions.md).
- **Decide on it.** [Compare it with the tools you
  have](docs/comparison.md), and read [why the project
  exists](docs/first-principles.md).
- **See it run.** [`examples/`](examples) holds small projects:
  [a coupon change followed to its failing test](examples/checkout-case),
  [UI states chosen from the source](examples/selection-reuse), [a change that
  alters no pixel](examples/structural-change) and [an edit told apart from an
  unstable image](examples/dynamic-route-flake). [`cases/`](cases/README.md) runs
  it against software we do not control.
- **Read the code.** [`packages/`](packages) holds what we publish to npm. [What
  each package is for](docs/architecture.md#packages) also says what each one
  requires. [`editors/`](editors) holds the VS Code and WebStorm plugins, and
  [`jvm/`](jvm/README.md) the recorder for Java and Kotlin tests.
- **Take part.** [Open an
  issue](https://github.com/Variance-Authority/variance-authority/issues) with a
  question or a bug. [CONTRIBUTING.md](CONTRIBUTING.md) covers setting up a
  checkout, running the tests and sending a change.

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026
[Machine Garden](https://machine-garden.com/). [GitHub](https://github.com/Machine-Garden).
