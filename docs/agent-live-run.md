# Inspect a suite while it is running

While your suite is running there is no file to open. The only account of which
tests have started, what each has announced, and which announced work has not
ended is in the memory of a watcher process that was listening at the time — so
start one before the suite, read it from a shell or an MCP client while the run
is in flight, and expect that account to end when the watcher does.

New here? Start with [your first run](start.md).

Use this when a test hangs and the runner's timeout tells you only what the
test was waiting for. Once a run has finished, ask its output instead:
[distill a completed test](distill.md) says what one test can show, and the
[execution record](execution-record.md) — the file a run writes naming which
source each test covered — records what ran.

## Report the run from your tests

Install the Playwright binding and extend your suite with `varianceFixtures`:

```bash
npm install --save-dev @variance-authority/playwright-test @playwright/test
npx playwright install chromium
```

```ts
// tests/suite.ts
import { test } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export const suite = test.extend(varianceFixtures);
```

Write tests with `suite` where you wrote `test`. The fixture reports test open
and close for every test it runs, including tests that take no screenshot and
destructure no fixture, so a listing has no holes.

## Start the watcher before the suite

A run in flight leaves no file behind, so something has to be listening before
the suite starts. Two entrances answer the same questions; take the one you
already have.

From a shell, with the CLI installed as a devDependency:

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance watch
```

From an MCP client, install the server and add it to the client's server list,
which is `.mcp.json` at the repository root for Claude Code:

```bash
npm install --save-dev @variance-authority/mcp
```

```json
{
  "mcpServers": {
    "variance-live": {
      "command": "npx",
      "args": ["variance-authority-mcp", "--watch"]
    }
  }
}
```

`npx` and the server's repository both come from the directory the client starts
the server in. A client that starts outside the repository, as Claude Desktop
may, enters it first. On macOS and Linux:

```json
{
  "mcpServers": {
    "variance-live": {
      "command": "sh",
      "args": ["-c", "cd /path/to/repo && exec npx variance-authority-mcp --watch"]
    }
  }
}
```

Both listeners print the same assignment:

```bash
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:54321
```

Copy the line the listener printed — the port differs per listener — and start
the suite with it in the environment:

```bash
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:54321 npx playwright test
```

`VARIANCE_AUTHORITY_VANTAGE` is a discovery address, not a project setting.
Unset, each worker performs one environment read and sends nothing. Set, it
names the watcher that owns this run. The listener takes an ephemeral loopback
port, so concurrent suites, editor sessions and agents do not claim the same
address. An address added after worker startup belongs to the next run.

## Ask the same questions from either entrance

In another shell, use the address the watcher printed. The assignment on
the suite command applies only to that process and its children.

```bash
npm exec -- variance ask self --at http://127.0.0.1:54321
```

Use the same `--at` on each query or export `VARIANCE_AUTHORITY_VANTAGE`
in this shell. The table abbreviates `npm exec -- variance` to `variance`.

| Question | Shell | MCP |
| --- | --- | --- |
| Is this the watcher the suite reported to? | `variance ask self` | `variance_self` |
| Which tests opened, and which is still running? | `variance ask run-signals` | `variance_run_signals` |
| What did one test announce, in order? | `variance ask test-signals --test <id>` | `variance_test_signals` |
| What arrived since the previous reading? | `variance ask diff` | `variance_diff` |
| What did the application run for each request I made by hand? | `variance ask ran` | `variance_ran` |
| Which tests have stopped for me to look at them? | `variance ask waiting` | `variance_waiting` |
| Let a stopped test go on. | — | `variance_continue` |

Check `self` before looking for a missing test. A suite reporting to a
different watcher and one that never started both look quiet here.

In the shell, `variance ask diff` also requires `variance.config.json`.
The other watcher questions need no configuration file. For `ran`, use the
checkout the application was built from.

Both `variance ask waiting` and `variance_waiting` list tests paused at
`await variance.observe()`. To release one with `variance_continue`,
[start the watcher through MCP](#start-the-watcher-before-the-suite).
See [how to inspect a paused test](agent-interrogate.md).

A listed test with no announcements is a measured lifecycle with no application
signal, not a reconstructed empty trace. `test-signals` names the realm of each
announcement — where the reporting code ran, whether that is the browser page,
another process, or the runner's own — and pairs work starts with ends, so an
unmatched start is the place to continue diagnosis.

## Keep the lifetime honest

The watcher's state is limited in four ways:

- **The watcher keeps a bounded number of entries.** It reports when older ones
  were dropped, so you can tell *nothing was announced* from *the beginning was
  forgotten*.
- Its state does not alter the suite's retained evidence.
- A watcher that fails does not fail the test.
- Stop the watcher and the state is gone.

When the question is about what a test queried, clicked, rendered or covered,
collect portable evidence and use [`variance distill`](distill.md). The full
route from a question to the evidence that answers it is in [everything an agent
can ask](agent-questions.md).

The shell contract is in the [`@variance-authority/cli`
reference](https://variance-authority.dev/reference/packages/cli), the stdio
contract in the [`@variance-authority/mcp`
reference](https://variance-authority.dev/reference/packages/mcp), and the
producing side in
[`@variance-authority/playwright-test`](https://variance-authority.dev/reference/packages/playwright-test).
