# Choose an agent workflow

A source declaration, a failing test, and a changed screen each need different
evidence. Start with the CLI, then prepare the source or run that can answer
your question. If your client uses MCP, connect it as well.

## Check the CLI installation

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance ask
```

Bare `ask` lists the questions and the arguments they take. It works before
any configuration, index, suite recording, or report exists. Use
`yarn variance` or `pnpm exec variance` in a project that uses one of those
package managers.

## Set up the evidence for your question

| When your agent needs to know | What it reads | Where to start |
| --- | --- | --- |
| Where a name is declared, what imports it, or which code handles a task | The index published from the checkout by `variance index` | [Connect the workspace API](agent-workspace-api.md#connect-your-agent). The source setup needs no browser or test run. |
| Whether another worktree or pull request is changing the same lines | Git with a mainline ref and, for open pull requests, a signed-in `gh` | [Check concurrent work](agent-questions.md#route-from-the-evidence). |
| Which tests went through the changed code, and which to run | The [execution record](execution-record.md) your runner writes | [Record a suite](supported-frameworks.md#record-which-tests-ran-each-line), then [test an edit](test-an-edit.md). |
| Where a finished test diverged, or whether a smaller test still serves its purpose | Recorded paths or [Eyes](eyes.md) journals paired with the cases that ran | [Compare test stories](test-stories.md) or [distil a test](distill.md). |
| What a running suite is waiting for, or what a manual interaction ran | Signals from a watcher started before the instrumented suite or application | [Inspect a live run](vantage.md) or [interrogate a paused Playwright test](agent-interrogate.md). |
| What changed in an interface and which declaration accounts for it | A completed report produced with a UI harness you already use | [Choose a visual integration](start.md), then [ask about the report](agent-cli.md). |
| What the checks establish for a reviewer | A recorded run and the diff it is being compared with | [Review a pull request](path-code-review.md). |

Start with the evidence you already have. A question about a recorded case
can name the function to find in the [source index](source-index.md). A source location can name
the test to check next in the execution record. When an answer names a missing
reading, use the producer for that reading. [Everything an agent can ask](agent-questions.md)
links questions to their inputs.

## Add MCP if your client uses it

For workspace source, [add the workspace API server](agent-workspace-api.md#add-the-mcp-server).
To share a completed report, [connect the report server](agent-mcp.md). A live
suite can expose its [watcher through MCP](agent-live-run.md) while it runs.
