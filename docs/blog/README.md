# Blog

Comparisons with tools that answer a neighbouring question. Each post takes a piece of public code, gives it to [Variance Authority](../README.md), our tool, which records which tests ran which code, and to one or more others, and describes what came back and why. In the posts we call our tool by the name of its command, `variance`.

We are not neutral, so we hold ourselves to four rules:

- **We run the other tool**, at a version we name, on code you can check out. Where we only read about it, the post says so near the top and links the vendor's documentation.
- **One target is an example, not a benchmark.** A number explains what happened on that target. It does not rank two tools.
- **Every post names something the other tool does better.**
- **Every post ends with how it was run** and what we did not check.

Two targets, the pricing page and the changing image, are small examples we wrote ourselves. The rest is code by other people. Most of the edits to it are ours.

| Post | Compared with | The target |
| --- | --- | --- |
| [A call graph and a test record give different answers](codegraph.md) | codegraph | One method in TanStack Query that is called through a list |
| [What an agent remembers after the code changes](tracedecay.md) | TraceDecay | A stored fact about how a paused mutation resumes |
| [Five searches for code you cannot name](code-search.md) | ripgrep, ast-grep, codegraph, TraceDecay | The file that refetches when you come back to a tab |
| [The branch that no generated history took](tanstack-oracles.md) | TanStack Oracles | A condition in TanStack DB that did not cover one case |
| [Forty-four inserted rows, two image diffs](argos-chromatic.md) | pixelmatch, odiff, Argos, Chromatic | A notice that pushes a pricing page down |
| [Four meanings of "affected"](affected-tests.md) | Nx, Turborepo, CircleCI | Three small edits in the TanStack Query monorepo |
| [A perfect mutation score, and the bug it missed](stryker.md) | StrykerJS | A 13-line object comparison |
| [Two ways to keep a test record in Python](pytest-testmon.md) | pytest-testmon | Seven small edits to itsdangerous |
| [What `vitest --changed` does at a barrel file](vitest-changed.md) | Vitest | Edits to files that `index.ts` exports |
| [Why did this image change when nobody changed it?](playwright-trace.md) | Playwright trace viewer | An image URL that returns different bytes on each read |

For a feature-by-feature view instead of a story, read the [comparison page](../comparison.md).
