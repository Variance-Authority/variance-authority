# Blog

Comparisons with tools that answer a neighbouring question. Each post runs our tool, [Variance Authority](../README.md), and at least one other on the same target, and explains why the answers differ. Variance Authority records which tests ran which code.

We are not neutral, so we hold ourselves to four rules:

- **We run every tool we compare**, at a version we name. The code is public, and a post says when part of its setup is not.
- **One target is an example, not a benchmark.** A number explains what happened on that target. It does not rank two tools.
- **Every post names something the other tool does better.**
- **Every post ends with how it was run** and what we did not check.

One target, the changing image, is a small example we wrote, and another is our own repository. The rest is code by other people. We made most of the edits that the posts test.

| Post | Compared with | The target |
| --- | --- | --- |
| [A call graph and a test record give different answers](codegraph.md) | [codegraph](https://github.com/colbymchenry/codegraph) | One method in TanStack Query that is called through a list |
| [What an agent remembers after the code changes](tracedecay.md) | [TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) | A stored fact about how a paused mutation resumes |
| [Five searches for code you cannot name](code-search.md) | [ripgrep](https://github.com/BurntSushi/ripgrep), [ast-grep](https://ast-grep.github.io), [codegraph](https://github.com/colbymchenry/codegraph), [TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) | The file that notices when you come back to a tab |
| [The branch that no generated history took](tanstack-oracles.md) | [TanStack Oracles](https://github.com/TanStack/oracles) | A condition in TanStack DB that did not cover one case |
| [Two edits in one file: 33 test files or 1,057](affected-tests.md) | [Nx](https://nx.dev), [Turborepo](https://turborepo.dev) | Two functions in one file that nearly all of our repository depends on |
| [A perfect mutation score, and the bug it missed](stryker.md) | [StrykerJS](https://stryker-mutator.io) | A 13-line object comparison |
| [Two ways to keep a test record in Python](pytest-testmon.md) | [pytest-testmon](https://testmon.org) | Seven small edits to itsdangerous |
| [What `vitest --changed` does at a barrel file](vitest-changed.md) | [Vitest](https://vitest.dev) | Edits to files that `index.ts` exports |
| [Why did this image change when nobody changed it?](playwright-trace.md) | [Playwright trace viewer](https://playwright.dev/docs/trace-viewer) | An image URL that returns different bytes on each read |

For a feature-by-feature view instead of a story, read the [comparison page](../comparison.md).
