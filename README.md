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

## Features

| Feature | What it does for you |
| --- | --- |
| 🎯 **[Test selection](docs/how-to-choose-tests.md)** | Skip the tests that never ran the code you changed |
| 📈 **[Superlinear discovery](docs/quadratic-complexity.md)** | Find code whose work grows faster than its input |
| 🧪 **[Coverage per test](docs/test-level-coverage.md)** | See which tests ran a line, not only that some test did |
| 🔎 **[Code search](docs/agent-questions.md)** | Find code by name or by meaning, and everything that uses it |
| 🌐 **[Change impact](docs/polyglot.md)** | List every file a change can affect, in every language at once |
| 🧬 **[Test strength](docs/own-fewer-tests.md#do-you-need-a-test)** | Break JavaScript or TypeScript code on purpose and list the tests that did not notice |
| ✂️ **[Leaner suites](docs/path-lean-suite.md)** | Find tests that repeat what other tests already cover |
| ⚖️ **[Balanced CI shards](docs/sharding.md)** | Split the suite by recorded time instead of file count |
| 🚨 **[Red build diagnosis](packages/cli/README.md#culprit-why-a-run-on-a-branch-went-red)** | Tell a breaking commit from a flaky test, test order or the environment |
| 👁️ **[Visual review](docs/path-visual-review.md)** | Compare a screen before and after, down to the component that changed |
| 🧱 **[Package boundaries](docs/boundaries.md)** | Declare the layers of a repository and check every import against them |
| 📦 **[Public API checks](docs/how-to-check-public-api.md)** | See what a change adds to or removes from a package's exports |
| 🤖 **[Built for agents](docs/agent-workflows.md)** | Agent skills, an MCP server and short answers from the command line |

## Languages

| Language | Code search | Coverage per test | Test selection | Superlinear discovery |
| --- | :---: | :---: | :---: | :---: |
| **JavaScript, TypeScript** | ✅ | ✅ | ✅ | ✅ |
| **[Rust](docs/rust.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Python](docs/python.md)** | ✅ | ✅ | ✅ | — |
| **[Java, Kotlin](docs/jvm.md)** | ✅ | ✅ by test class | ✅ by test class | — |
| **[Swift](docs/polyglot.md)** | ✅ | — | by build target | — |
| **CSS, Sass, Less** | ✅ | — | — | — |

One index covers them all: a repository that mixes languages gets one answer.

## Test frameworks

| Framework | Coverage per test | Test selection | Shards by time | Visual review |
| --- | :---: | :---: | :---: | :---: |
| **[Vitest](docs/vitest.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Jest](docs/jest.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Playwright](docs/playwright.md)** | ✅ | ✅ | ✅ | ✅ |
| **[Storybook](docs/storybook.md)** | ✅ by story | ✅ | ✅ | ✅ |
| **[Rstest](docs/rstest.md)** | ✅ | ✅ | — | ✅ |
| **[node:test](docs/node-test.md)** | ✅ | ✅ | — | — |
| **[Cargo test](docs/rust.md)** | ✅ | ✅ | — | — |
| **[pytest](docs/python.md)** | ✅ | ✅ | — | — |
| **[JUnit Platform](docs/jvm.md)** | ✅ by test class | ✅ | — | — |

Swift tests are not recorded; [choose them by build target](docs/polyglot.md).
Using something else? [Connect your own runner](docs/start-custom.md).
[Supported versions and details](docs/supported-frameworks.md).

## Get started

```bash
npm install --save-dev @variance-authority/cli
npx variance reach --since origin/main
```

The second command lists the files your branch can affect. It needs no setup,
and neither does [code search](docs/orientation.md).

Coverage and test selection need one recorded run of your tests. The page for
your framework, linked in the table above, shows what to add to its
configuration.

| Where you work | What to use |
| --- | --- |
| Terminal | [The `variance` command](packages/cli/README.md) |
| Coding agent | [Skills and MCP server](docs/agent-workflows.md), or [llms.txt](https://variance-authority.dev/llms.txt) |
| VS Code, WebStorm | [Editor plugins](packages/editors/README.md) |
| GitHub Actions | [`Variance-Authority/action`](https://github.com/Variance-Authority/action) |

Runs on macOS (Apple silicon), Linux and Windows, with
[Node 22.15 or newer](docs/native-code.md#platforms-and-architectures).

## Add visual review

| Your screens are in | Package |
| --- | --- |
| Playwright tests | [`@variance-authority/playwright-test`](packages/playwright-test/README.md#add-an-observation-to-a-test) |
| Vitest browser mode | [`@variance-authority/vitest-browser`](packages/vitest-browser/README.md#register-the-command) |
| Storybook | [`@variance-authority/storybook-collector`](packages/storybook-collector/README.md#run-the-first-loop) |
| Pages of a running app | [`@variance-authority/route-collector`](packages/route-collector/README.md#put-one-route-through-review) |
| Anything else | [`@variance-authority/observe`](packages/observe/README.md#choose-the-entrypoint) |

[Tribunal](packages/tribunal/README.md) is the review app you host yourself, for
approving visual changes as a team.

## Can you trust a skipped test?

- **It skips on evidence.** A test is skipped only when a recorded run shows
  that it did not run the changed code. With no recording, everything runs.
- **Safeguards are model-checked.** Some of the rules that keep a needed test
  from being skipped are [specified in TLA+](docs/selection-safety.md#some-of-the-safeguards-are-model-checked)
  and checked on every pull request, and the same cases run against the real
  code.
- **It is measured on real projects.** Over sixty commits to
  [Zod](docs/selection-zod.md), selection cut test file runs
  by 57%.
- **It stays with you.** Recordings live in your own infrastructure. No account
  or hosted service is needed.

## License

[MIT](LICENSE)
