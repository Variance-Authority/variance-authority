# What each command needs, and what its exit code means

| Command | `variance.config.json` | Other input |
|---|---|---|
| `ask` about a run (`summary`, `changes`, `composition`, `locate`, `describe`, …), `ask costs`, `ask decisions`, `ask concerns`, `adjudicate`, `report`, `changelog`, `accept` | required | the report a finished run left; for `costs`, the mainline's published costs unless you name a report; for `decisions` and `concerns`, and `changelog` on a `remote` store, the review deployment, read with the share token |
| `ask` about a running suite (`self`, `run-signals`, `waiting`, `test-signals`, `ran`) | none | a watcher's address; for `ran`, the checkout the application was built from |
| `ask diff --at <address>` | required | a watcher's address. Compares its state with the previous successful reading |
| `view [--from <path>] [--suite <name>] [--since <n>d\|<n>w] [--concurrent]` | optional; the share and the mainline, for History | the nearest recording, the source index for the Map, and git. Writes one self-contained HTML page and prints its path; with nothing recorded, the Map alone. `--since` is 14 days by default. [The view page](https://variance-authority.dev/docs/view) says what each section shows, and a Tribunal draws the Map too ([below](#the-map-on-a-tribunal)) |
| `view live [--from <path>]` | optional; `view.lenses` names paths to come back to | the source index. Prints a local address for the Map and [stays open](https://variance-authority.dev/docs/view#switch-starts-in-the-live-map) |
| `trace [--format otlp] [--suite <name>]` | none | reads the nearest recording and prints a run as OTLP/JSON spans — run, file, phase, case — for any trace viewer; a file whose runner gave no start has no span, and a run with none says so on stderr |
| `ask` about the source (`packages`, `classify`, `entrypoint`, `symbol`, `uses`, `search`, `grep`, `discover`, `intersection`, `barrels`, `gaps`, `orient`, `stack`) | none | what `variance index` published: a question never updates it, so after you edit, run `variance index`, then ask ([workspace API](workspace-api.md)); `orient` and `search` can include recorded cases when available. `grep --test` needs a recording, and `intersection` uses the evidence required by its questions |
| `ask` about recorded tests (`slowest-tests`, `retried-tests`, `not-run`, `journey-map`, `test-composition`, `test-claims`) | none | the record a supported runner wrote. See [the runner setup](selection-wiring.md) and [recording gaps](recording-gaps.md) |
| `ask containment` | none | git history and the checkout's workspace list |
| `ask concurrent` | none | git: a mainline ref, and the other worktrees and remote branches of the checkout that moved within the window, two hours unless `--since` says ([orient](orient.md#concurrent)) |
| `ask landed` | none | git, the published source index for exported names, and the test-selection record when one is recorded: what landed on an area of the mainline over a window ([orient](orient.md#landed)) |
| `watch`, `distill`, `reach` | none | see the reference that owns it: [live run](live-run.md), [distill](distill.md), [test selection](test-selection.md) |
| `index` | none | the checkout; it writes what [test selection](test-selection.md) and [orient](orient.md) read |
| `covering`, `story`, `select`, `coverage`, `review` | optional; only the root file's `suites` and `cacheRoot` are read | the test-selection recording; with more than one suite declared, `--suite <name>`; `variance --help` lists the flags of `coverage` and `review` |
| `carry` | optional; with `--config`, its baselines and report | what the host moves between jobs; `variance --help` lists its flags |
| `layers`, `restrictions` | none | the checkout; `variance --help` lists their flags |
| `grow` | optional; only the root file's `suites` and `cacheRoot` are read | the test-selection recording and the source; `--closes` also reads the mainline record the checkout's record was laid on ([covering](covering.md#before-a-change-what-to-read-and-what-is-unguarded)) |
| `proves` | optional; refused when it names a `cacheRoot` | the test-selection recording and, after `--`, a command that runs the test file; not on Windows ([the `variance-testing` skill](../../variance-testing/references/proves.md)) |
| `janus` | none | a ref the checkout holds and a command that runs the tests ([story](story.md)) |
| `culprit` | none | a red GitHub Actions run of a branch, `gh` signed in, history back to the last green run, and a command that runs the tests ([the `variance-testing` skill](../../variance-testing/SKILL.md#find-why-a-branch-went-red)) |
| `trial` | none | `report`: `gh` signed in and pull requests whose review action ran `variance trial run` in its `test`; `run`: a test command after `--`, in a run that asks for a selection |
| `hook` | none | a host's `PostToolUse` payload on stdin ([hook](hook.md)) |
| `journeys inspect` | none | the record whose storage directory is read |

## Run it

`variance` is the `bin` of `@variance-authority/cli`, a devDependency, never
installed globally. A bare `variance`, as this skill writes it, is on `PATH`
only inside a package script: put `npm exec --`, `yarn` or `pnpm exec`
before it. Without the `--`, npm keeps options such as `--name` for itself.
From a folder whose `package.json` does not list the package, the package
manager finds no `variance`, or offers to fetch a package of that name. Yarn 2
and later have no `-s`, and `yarn -s variance` fails before the CLI starts.

## Help

Bare `variance ask` prints every question in two lines: what it takes, and the
first sentence of what it answers. A question's whole description is its MCP
tool's, at `tools/list`. `variance ask --help` prints help. Arguments such as
`--query` or `--to` with no question before them print a short diagnostic and
exit `2`. `yarn variance`, in Yarn 2 and later, prints only the CLI's output.

## The Map on a Tribunal

A Tribunal draws the Map at `/map`, coloured by area, layer or role. The other
colourings need a checkout or a recording, neither of which is published with
the map: `variance view` draws those. The page has a map once the
mainline's CI runs `variance index` and then `variance share --publish` to an
`http` share, with a run report or a suite's record to send.

## The config file

The config is `variance.config.json` in the working directory, or the file
`--config <path>` names. There is no search of parent directories and no
default: a missing file is exit `2` with `cannot read the config file
variance.config.json`.

## Exit codes

`ask` exits `0` for every answer, including one that describes changes. `run`,
`report` and `adjudicate` own the verdict and exit `1` when something needs
review. `restrictions` exits `1` when a rule is broken, `grow --closes` when it
rejects the test, and `culprit` when it leaves a failure undecided. `job` and
`janus` exit with the command they run, and `janus` exits `1` when that command
passed without reading a file it was served. `cargo` exits `101` and `python`
`1` when the suite did not pass. `review --fail-on-uncovered` exits `1` when a
changed function holds code no case ran, and `review --fail-on-lost` when
regions the mainline ran no longer run. `2` is an operator error: a crash, a
missing config, a refused question. Do not read a `1` as a crash.

## The cache

One directory keeps what can be rebuilt from the checkout: rendered images, the
test-selection recording, and the source index. It is `cacheRoot` in the
`variance.config.json` at the repository root; otherwise
`$VARIANCE_AUTHORITY_CACHE` when that is an absolute path; otherwise
`node_modules/.cache/variance-authority` inside the checkout, which a sandbox
that allows writes in the working tree allows too. Do not set
`XDG_CACHE_HOME` to make a run pass: it is not read. Rendered images and the
source index are keyed by the bytes they came from, so a stale entry, another
branch's cache or no cache at all costs a slower answer and never a different
one. The recording has its own refresh rules, in
[test selection](test-selection.md). Runs prune the render cache themselves. To
force a cold read, delete the directory. A git worktree writes its own layer in
its own cache and reads the primary checkout's too, so deleting one checkout's
cache leaves the others' in place.
