# Blog

Comparisons with tools that answer a neighbouring question. Each post takes one real piece of code or one real change, gives it to [Variance Authority](../README.md) and to another tool, and describes what came back and why.

We make variance, so read us with that in mind. To keep the posts useful anyway, we hold ourselves to four rules:

- **We run the other tool**, at a version we name, on public code you can check out. Where we could not run it, the post says so and links the vendor's documentation.
- **One target is an example, not a benchmark.** A number explains what happened on that target. It does not rank two tools.
- **Every post names something the other tool does better.**
- **Every post ends with how it was run**, including what we did not check.

| Post | The target |
| --- | --- |
| [A call graph and a test record give different answers](codegraph.md) | One method in TanStack Query that is called through a list |
| [What an agent remembers after the code changes](tracedecay.md) | A stored fact about how a paused mutation resumes |
| [Five searches for code you cannot name](code-search.md) | The file that refetches when you come back to a tab |
| [The branch that no generated history took](tanstack-oracles.md) | A guard in TanStack DB, just before its bug was fixed |
| [Forty-four inserted rows, four image diffs](argos-chromatic.md) | A notice that pushes a pricing page down |
| [Four meanings of "affected"](affected-tests.md) | A one-line edit in a monorepo of 26 projects |
| [A perfect mutation score, and the bug it missed](stryker.md) | A 17-line object comparison |
| [Two ways to keep a test record in Python](pytest-testmon.md) | Six small edits to itsdangerous |
| [What `vitest --changed` does at a barrel file](vitest-changed.md) | A comment, edited behind `index.ts` |
| [Why did this image change when nobody changed it?](playwright-trace.md) | An image URL that returns different bytes on each read |

For a feature-by-feature view instead of a story, read the [comparison page](../comparison.md).
