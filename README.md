<p align="center">
  <a href="https://variance-authority.dev">
    <img src="assets/brand/variance-authority-logo.svg" alt="Variance Authority" width="800">
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@variance-authority/cli"><img src="https://img.shields.io/npm/v/@variance-authority/cli" alt="npm version"></a>
  <a href="https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml"><img src="https://github.com/Variance-Authority/variance-authority/actions/workflows/check.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/npm/l/@variance-authority/cli" alt="MIT licence"></a>
</p>

<p align="center">
  <a href="https://variance-authority.dev">Documentation</a> ·
  <a href="docs/tutorials.md">Tutorials</a> ·
  <a href="docs/how-to.md">Guides</a> ·
  <a href="docs/comparison.md">Compare with other tools</a>
</p>

# Variance Authority

**Developer tools that know your code and what your tests run in it.** Find code
in any of seven languages, run only the tests a change can affect, find slow
algorithms, and review what changed on screen. For you and your coding agent,
with the test runner and CI you already have.

<p align="center">
  <img src="assets/readme/test-selection.svg" alt="You edit a line, and the tests that ran it run again; the rest are skipped" width="780">
</p>

## Features

| Feature | What it does for you |
| --- | --- |
| 🎯 **[Test selection](docs/how-to-choose-tests.md)** | Skip the tests that never ran the code you changed |
| 📈 **[Superlinear discovery](docs/quadratic-complexity.md)** | Find code whose work grows faster than its input |
| 🧪 **[Coverage per test](docs/test-level-coverage.md)** | See which tests ran a line, not only that some test did |
| 🔎 **[Code search](docs/agent-questions.md)** | Find code by name or by words that describe it, and see what uses it |
| 🌐 **[Change impact](docs/polyglot.md)** | List the files a change can affect, across the languages it indexes |
| 🧬 **[Test strength](docs/own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test)** | Break JavaScript or TypeScript code on purpose under Vitest or Jest, and see which breaks no test noticed |
| ✂️ **[Leaner suites](docs/path-lean-suite.md)** | Find tests that repeat what other tests already cover |
| ⚖️ **[Balanced CI shards](docs/sharding.md)** | Split the suite by recorded time instead of file count |
| 🚨 **[Red build diagnosis](docs/cli-reference.md#culprit-why-a-run-on-a-branch-went-red)** | Tell a breaking commit from a flaky test, test order or the environment |
| 👁️ **[Visual review](docs/path-visual-review.md)** | Compare a screen before and after, down to the component that changed |
| 🧱 **[Package boundaries](docs/boundaries.md)** | See the layers your packages form, and fail CI when an import breaks a rule you wrote |
| 📦 **[Public API checks](docs/how-to-check-public-api.md)** | See what a change adds to or removes from a package's exports |
| 🤖 **[Built for agents](docs/agent-workflows.md)** | Agent skills, an MCP server and short answers from the command line |

<p align="center">
  <img src="assets/readme/superlinear.svg" alt="Work that grows faster than its input: 25 items take 625 checks" width="49%">
  <img src="assets/readme/shards.svg" alt="Four CI jobs split by recorded time finish close together" width="49%">
</p>

## Languages

<p align="center">
  <img src="assets/readme/languages.svg" alt="Seven languages and stylesheets in one index: find code, see who uses it, trace a change" width="780">
</p>

| Language | Code search | Coverage per test | Test selection | Superlinear discovery |
| --- | :---: | :---: | :---: | :---: |
| **JavaScript, TypeScript** | ✅ | ✅ | ✅ | ✅ |
| **[Rust](docs/rust.md)** | ✅ | ✅ | ✅ | ✅ from tests at three sizes |
| **[Python](docs/python.md)** | ✅ | ✅ | ✅ | — |
| **[Java, Kotlin](docs/jvm.md)** | ✅ | ✅ by test class | ✅ by test class | — |
| **[Swift](docs/polyglot.md)** | ✅ | — | by build target | — |
| **CSS, Sass, Less** | ✅ | — | through the files that import it | — |

One index covers them all, so a repository that mixes languages gets one answer.
It is [measured on Kibana](docs/performance.md), a repository of more than
100,000 files. In Vue and Svelte single-file components it reads
[the script and style blocks](docs/polyglot.md), not the template.

## Test frameworks

| Framework | Coverage per test | Test selection | Shards by time | Visual review |
| --- | :---: | :---: | :---: | :---: |
| **[Vitest](docs/vitest.md)** | ✅ by file in browser mode | ✅ | ✅ | ✅ |
| **[Jest](docs/jest.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Playwright](docs/playwright.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Storybook](docs/storybook.md)** | ✅ by story | ✅ | ✅ | ✅ |
| **[Rstest](docs/rstest.md)** | ✅ by file in browser mode | ✅ | — | ✅ |
| **[node:test](docs/node-test.md)** | ✅ | ✅ | — | — |
| **[Cargo test](docs/rust.md)** | ✅ | ✅ as a skip list | — | — |
| **[pytest](docs/python.md)** | ✅ | ✅ as a skip list | — | — |
| **[JUnit Platform](docs/jvm.md)** | ✅ by test class | ✅ as a skip list | — | — |

As a skip list: Variance prints the test files your change does not reach, and
your script leaves them out. Each framework's page shows how.

Swift tests are not recorded; [choose them by build target](docs/polyglot.md).
Using something else? [Record your own runner](packages/sense/README.md#record-a-runner-this-package-has-no-seam-for).
[Supported versions and details](docs/supported-frameworks.md).

## Get started

```bash
npm install --save-dev @variance-authority/cli
npx variance index --wait
npx variance reach --since origin/main
```

This indexes your repository. On a branch with a change, the last command lists
the files that change can affect.
[Code search](docs/orientation.md) works from the same index.

**To skip tests**, add Variance to your test configuration and run the whole suite
once, so it records what each test covers. The setup is on your framework's page:
[Vitest](docs/vitest.md), [Jest](docs/jest.md),
[Playwright](docs/playwright.md), or [any other](#test-frameworks).

| Where you work | What to use |
| --- | --- |
| Terminal | [The `variance` command](packages/cli/README.md) |
| Coding agent | [Skills and MCP server](docs/agent-workflows.md), or [llms.txt](https://variance-authority.dev/llms.txt) |
| VS Code, WebStorm | [Editor plugins](packages/editors/README.md) |
| GitHub Actions | [`Variance-Authority/action`](https://github.com/Variance-Authority/action) |

Runs on macOS (Apple silicon), Linux (x64 and arm64, glibc) and Windows (x64),
with [Node 22.15 or newer](docs/native-code.md#platforms-and-architectures).

## Add visual review

<p align="center">
  <img src="assets/readme/visual-review.svg" alt="A button changed between two versions of a screen, and the review names its component" width="780">
</p>

| Your screens are in | Start here |
| --- | --- |
| Playwright tests | [`@variance-authority/playwright-test`](packages/playwright-test/README.md#add-an-observation-to-a-test) |
| Vitest browser mode | [`@variance-authority/vitest-browser`](packages/vitest-browser/README.md#register-the-command) |
| Jest, Vitest or Rstest with jsdom | [Review components in unit tests](docs/start-unit.md) |
| Rstest with a browser page | [Review with Rstest](docs/start-rstest.md) |
| Storybook | [`@variance-authority/storybook-collector`](packages/storybook-collector/README.md#run-the-first-loop) |
| Pages of a running app | [`@variance-authority/route-collector`](packages/route-collector/README.md#put-one-route-through-review) |
| Phones and native apps | [Mobile visual regression testing](docs/mobile-visual-testing.md) |
| Anything else | [`@variance-authority/observe`](packages/observe/README.md#choose-the-entrypoint) |

[Tribunal](packages/tribunal/README.md) is the review app you host yourself, for
approving visual changes as a team.

## Can you trust a skipped test?

- **It skips on evidence.** A test is skipped when its last recorded run
  covered none of the code you changed. Without a recording, the test files that
  import a changed file run. Some dependencies leave no trace, such as a fixture
  read from disk. [Keep a full run on your main branch](docs/sharing.md): a test
  skipped that way fails there. [What a skipped test promises](docs/selection-safety.md)
  lists these cases.
- **Safeguards are model-checked.** Some of the rules that keep a needed test
  from being skipped are [specified in TLA+](docs/selection-safety.md#some-of-the-safeguards-are-model-checked)
  and checked on every pull request, and the same cases run against the real
  code. [Our promises](docs/promises.md) link to the models.
- **It is tested at scale.** Variance has been tested on more than 3,000 commits
  of its own repository and on many other projects. It runs in the CI of
  [faste](https://github.com/theKashey/faste) and
  [kashe](https://github.com/theKashey/kashe).
- **It stays with you.** Recordings live in your own infrastructure. No account
  or hosted service is needed.

## License

[MIT](LICENSE)
