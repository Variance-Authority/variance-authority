# Choose an agent workflow

Give your agent a source question it can answer from your checkout. You can
find who imports a name before you record a test or configure visual review.

## Check the CLI installation

Use Node.js 22.15 or newer on a [supported scanner platform](native-code.md#platforms-and-architectures), or build the scanner addon locally. From the root of your project, install the
[CLI](../packages/cli/README.md#install) and list the questions it supports.

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance ask
```

You should see questions grouped by what they read, with arguments for each
one. This check needs no configuration. Use `yarn variance` or
`pnpm exec variance` in a project that uses one of those package managers.

## Ask your agent to find one importer

Build the [source index](source-index.md#publishing-it) in the same checkout.

```bash
npm exec -- variance index --wait
```

Choose a name your project exports and another file imports. Ask your agent
to run this command with that name in place of `applyDiscount` and identify
the importing file and the line that uses the name.

```bash
npm exec -- variance ask uses --name applyDiscount
```

In the [source tutorial](tutorial-source.md#find-the-renamed-import), one
line in the answer looks like this.

```text
checkout.mjs:1 (as discount); used on line 2
```

The agent can identify the import on line 1 and the use on line 2 even
though the file calls the function `discount`. For the exact code, add
`--consumer` with the importing file’s path. In this example,
`--consumer checkout.mjs` shows `export const total = discount(600);`.

Check the `Snapshot` time in the answer. After an edit, run
`npm exec -- variance index --wait` again before asking about the new code.
For references that depend on an inferred type, use your
[editor’s language server](agent-workspace-api.md#what-the-answer-shows-and-what-it-does-not).

An agent with shell access can use these commands now. To make them
available in future sessions, see [project instructions](agent-workspace-api.md#point-an-agent-at-it)
and the [skills that ship with the CLI](agent-cli.md#point-an-agent-at-it).

## Set up the evidence for your question

| When your agent needs to know | What it reads | Where to start |
| --- | --- | --- |
| Where a name is declared, what imports it, or which code handles a task | The index published from the checkout by `variance index` | [Connect the workspace API](agent-workspace-api.md#connect-your-agent). The source setup needs no browser or test run. |
| Whether another worktree, pull request or merge request is changing the same lines | Git with a mainline ref and, for open pull or merge requests, the `gh` or `glab` that owns the mainline's host | [Check concurrent work](agent-questions.md#route-from-the-evidence). |
| Which tests went through the changed code, and which to run | The [execution record](execution-record.md) your runner writes | [Record a suite](supported-frameworks.md#record-which-tests-ran-each-line), then [test an edit](test-an-edit.md). |
| Where a finished test diverged, or whether a smaller test still serves its purpose | Recorded paths or [Eyes](eyes.md) journals paired with the cases that ran | [Compare test stories](test-stories.md) or [distil a test](distill.md). |
| What a running suite is waiting for, or what a manual interaction ran | Signals from a watcher started before the instrumented suite or application | [Inspect a live run](vantage.md) or [interrogate a paused Playwright test](agent-interrogate.md). |
| What changed in an interface and which declaration accounts for it | A completed report produced with a UI harness you already use | [Choose a visual integration](start.md), then [ask about the report](agent-cli.md). |
| What the checks establish for a reviewer | A recorded run and the diff it is being compared with | [Review a pull request](path-code-review.md). |

If a reading is missing, [look up which tool produces it](agent-questions.md#supply-a-missing-reading).
An import identifies a dependency. To find which tests ran that code, you
need a recording from your runner.

## Add MCP if your client uses it

For source questions, [register the workspace server](agent-workspace-api.md#add-the-mcp-server).
Ask the agent to call `docs_uses` with the same `name` you used in the shell.
Check that it identifies the same importer.

For a completed report, [connect the report server](agent-mcp.md#serve-the-report-to-a-client).
For a running suite, [start the MCP watcher](agent-live-run.md#start-the-watcher-before-the-suite)
before the suite starts.
