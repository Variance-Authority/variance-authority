# Over an MCP connection

The questions in this skill also arrive as MCP tools: the run questions as
`variance_*`, the live ones from a watcher, and the workspace questions as
`docs_*`. The routing in `SKILL.md` is unchanged; read the row for the question
itself. Each tool returns the same text as the command, from the same function.

## The servers

All of them speak MCP over stdio.

```bash
variance serve [--config <path>] [--just-answer]    # @variance-authority/cli: the run's variance_* tools, variance_costs, variance_decisions, variance_concerns and the docs_* tools
variance serve --workspace [--just-answer]         # @variance-authority/cli: docs_* and local change tracking
variance-authority-mcp <run-report.json>            # @variance-authority/mcp: the report is the argument
variance-authority-mcp --watch                      # the live run; prints its address to stderr
variance-authority-help [root] [--just-answer]      # @variance-authority/help: the docs_* tools only
```

`variance serve` reads the report the config names. Its `--just-answer`
affects only the `docs_*` tools ([workspace API](workspace-api.md)).

`variance-authority-mcp` and `variance-authority-help` are the `bin`s of
`@variance-authority/mcp` and `@variance-authority/help`. Both are dependencies
of the CLI, so their binaries are on the package runner's path only when the
package is also a direct devDependency. Where it is not, `variance serve` is the
same server over the same functions; it needs `variance.config.json`, as every
`variance` command that reads a run does.

## Writing the client config

For sandboxed local tests, register `variance serve --workspace` as a stdio
server in the agent host, with its working directory at the checkout root.
The host starts change tracking when it opens the session. If sessions share
the checkout, one holds its watcher and another can take over when it closes.
Run tests normally inside the sandbox. The server and tests resolve the same
cache from the checkout. If you override `VARIANCE_AUTHORITY_CACHE`, give both
processes the same absolute path outside the checkout.

On Codex, an agent setting up a trusted workspace can put the following entry
in the workspace's `.codex/config.toml` when the install provides
`node_modules/.bin/variance`. Codex loads it when it starts a session there.

```toml
[mcp_servers.variance]
command = "./node_modules/.bin/variance"
args = ["serve", "--workspace"]
```

Use `--just-answer` for a workspace server that only reads published answers.
It starts no watcher, and neither does a workspace server running in CI.

### When the host restricts MCP

If the agent host permits a host-side command, start `variance daemon` once
from the checkout root in a managed terminal session before the first local
test run. Use the host's approval flow if it needs one. Keep the session open
during the edit and test loop, then stop the process you started.
Point the watcher and the sandboxed tests at the same cache, as above.
All test commands still run in the sandbox. If the host refuses the watcher,
run tests normally and let selection scan locally.

A client launches `command` from its own `PATH`, where a local install puts
nothing, so write `npx` there and the binary first in `args`, or the same through
another package manager's runner. `npx` finds the binary in `node_modules/.bin`
without asking the registry.

```json
{
  "mcpServers": {
    "workspace-api": {
      "command": "npx",
      "args": ["variance-authority-help", "."]
    }
  }
}
```

After the binary, `args` is a bare root and no verb, which is the form that starts
a stdio server. `npx` and `.` both read the directory the client starts the
process in. A client that starts outside the workspace takes its absolute path
twice: `"args": ["--prefix", "<workspace>", "variance-authority-help",
"<workspace>"]`. The server key, `workspace-api` here, is yours to name.
`docs_orient` with no files reads the code map `variance index` makes, which needs
`@variance-authority/cli` beside this package and no config.

`npx @modelcontextprotocol/inspector@1 --cli --config .mcp.json --server
workspace-api --method tools/list` launches the entry and lists its tools, with
no client open. Version 2 needs Node 22.19, above what these packages declare. It starts the server in the directory it runs from, so run it
where the client starts.

## Tool names and arguments

| Name | What it is | Where it appears |
| --- | --- | --- |
| `@variance-authority/help` | the npm package | a manifest, a package runner |
| `variance-authority-help` | the binary that package installs | a shell, the first of an MCP entry's `args` |
| `docs_packages`, `docs_search`, … | the MCP tool names | an MCP client's tool list |

Drop the `docs_` prefix and turn `_` into `-`, and you have the `variance ask`
verb: `docs_slowest_tests` is `slowest-tests`, `docs_journey_map` is
`journey-map`. A tool takes its arguments under their schema names — `package`,
`subpath`, `name`, `query`, `from`, `to`, `limit`, `offset`, `files`, `area`,
`file` — not as positionals. `files` is an array.

## Tools no binary serves

`variance_distill`, `variance_test_attention` and `variance_observability`
belong to the `OBSERVABILITY` tool set that `@variance-authority/mcp/protocol`
exports. None of the servers above serves them. A host serves them by passing
that set to `serve` from `@variance-authority/mcp` with its own
`ObservabilitySubject`, as the package README shows. On such a connection, ask
`variance_observability` first to see which domains are present;
[distill](distill.md) owns the question behind the others. Which cases covered a
place, and which a change reached, is `variance covering`'s, on the command line
([covering](covering.md)); no MCP tool answers it.
