---
name: variance-authority
description: How to use `variance`, the Variance Authority CLI. Read it before you run a `variance` command.
---

# Variance Authority

Every command here reads. It reads a file a run left, a watcher that is still
listening, the test-selection recording, or the checkout's source. None of them
renders, navigates, clicks, replays an event or starts a suite. Never drive the
page from here to manufacture the reading. The distillation loop does rerun a
test: that is an experiment you run, and its evidence comes back through the
same read-only commands.

## Questions about the code

`variance ask` answers about the source `variance index` read. These are its
main questions; pick the one that fits what you hold, each is one command:

| You hold | Ask | Example |
|---|---|---|
| A task naming a product label and a version or state value | [the files containing both](references/code-orientation.md#combine-text-clues) | `variance ask intersection 'grep --query "Acme Chat" --from src/' 'grep --query "v7" --from src/'` |
| Any other task text, with the paths and code names in it | [what its words name, what each file they name declares, and the areas the rest point to](references/workspace-classify.md) | `variance ask classify --query 'retry in src/billing/invoice.ts and PaymentRetry'` |
| Nothing yet | [the map: packages, areas, layers](references/orient.md#orient) | `variance ask orient` |
| A file | [its place on that map, and what it declares on which lines](references/orient.md#orient) | `variance ask orient --files src/billing/invoice.ts` |
| A folder whose files you need sorted | [each file's role: production, test, support or loose end, its roots, and the address a Next.js, React Router or TanStack Router page serves](references/orient.md#orient---roles-folder) | `variance ask orient --roles packages/billing` |
| A file and line you need to understand | [the enclosing declaration, condition constants and recorded neighbors within the default budget](references/orient.md#orient) | `variance ask orient --files <file>:<line>` |
| Files you plan to change, before editing | [the other worktrees and remote branches active in the last two hours that already change them, and where lines meet](references/orient.md#concurrent) | `variance ask concurrent --files <file>:<first>-<last>` |
| What a thing does | [the names that do it](references/workspace-search.md) | `variance ask search --query "retry payment" --from src/billing/` |
| A name, or several | [where each is declared: `--name <name>[,...]`](references/workspace-symbol.md) | `variance ask symbol --name PaymentRetry,RetryPolicy` |
| A name | [every file that imports it; `--from` sorts them, it does not narrow](references/workspace-uses.md) | `variance ask uses --name PaymentRetry` |
| A member: a method or a property | [where it is declared and the lines that use it](references/workspace-uses.md), read from JavaScript, TypeScript and Java top-level and member types, and the lines that use it from JavaScript, TypeScript and Java files: for a member of a Python, Rust, Kotlin or Swift file or of a Java local or anonymous class, go to `rg` or that language's server at once | `variance ask uses --name Tree.has` |
| A name and one importing file | [the source lines that use its binding](references/workspace-uses.md) | `variance ask uses --name PaymentRetry --consumer src/billing/invoice.ts` |
| A name and an area | [the files there that import it](references/workspace-discover.md) | `variance ask discover --imports src/billing/retry.ts#PaymentRetry --path '^src/checkout/'` |
| A file | [what it reaches through its imports, nearest first; `--declares <regex>` keeps the ones declaring a name](references/workspace-discover.md) | `variance ask discover --from src/billing/invoice.ts --declares Retry` |
| A file | [what reaches it through imports, and the Next.js routes it is loaded for](references/workspace-discover.md) | `variance ask discover --to src/billing/invoice.ts` |
| Two files | [the files on import paths between them](references/code-orientation.md) | `variance ask discover --from src/PriceCard.tsx --to src/pricing/price.ts` |
| Two questions | [the files both answer](references/workspace-intersection.md) | `variance ask intersection 'symbol --name PaymentRetry' 'discover --from src/checkout/'` |
| A file or directory and text to find only there | [the matching lines](references/workspace-discover.md) | `variance ask discover --path '^src/billing/' --text retryCount` |
| A string or a pattern | [the source lines that hold it](references/workspace-grep.md) | `variance ask grep --query 'retryCount' --from src/billing/` |
| A CLI command or CI invocation | [its package script, binary and registration](references/workspace-entrypoint.md#trace-an-executable-command) | `rg -n --fixed-strings 'billing:sync' package.json .github/` |
| Text nothing in the source imports: YAML, JSON, Markdown, shell, workflows, logs | not `variance`: `rg` or `git grep` | `rg 'retryCount' .github/` |

## Fill a gap with a run of what it names

When an answer names missing recording evidence, follow
[the gap it names](references/recording-gaps.md). That reference gives the
bounded run or fetch for each gap.

## Run the installed binary

`variance` is the `bin` of `@variance-authority/cli`, installed as a
devDependency and never globally. Run it through the package manager —
`npm exec variance`, `yarn variance`, `pnpm exec variance`. A bare `variance`,
as the commands in this skill are written, is on `PATH` only inside a package
script. Yarn 2 and later have no `-s`: `yarn variance` already prints only the
CLI's output, and `yarn -s variance` fails before the CLI starts. Run it from
the folder whose `package.json` lists `@variance-authority/cli`, most often
the repository root: from a package folder that does not list it, the package
manager finds no `variance` to run, or offers to fetch a package of that name,
before the CLI starts. If the
package is missing, add it as a devDependency with the project's
package manager.

Bare `variance ask` prints every question in two lines: what it takes, and the
first sentence of what it answers. It reads no config and no run, so it is the
whole install check. A question's whole description is its MCP tool's, at
`tools/list`. Question arguments such as
`--query` and `--to` require a question first: `variance ask <question> ...`.
Without it, the command prints a short diagnostic and exits `2`. Explicit
`variance ask --help` still prints help.

## What each command needs

| Command | `variance.config.json` | Other input |
|---|---|---|
| `ask` about a run (`summary`, `changes`, `composition`, `locate`, `describe`, …), `ask costs`, `ask decisions`, `ask concerns`, `adjudicate`, `report`, `changelog`, `accept` | required | the report a finished run left; for `costs`, the mainline's published costs unless you name a report; for `decisions` and `concerns`, and `changelog` on a `remote` store, the review deployment, read with the share token |
| `ask` about a running suite (`self`, `run-signals`, `waiting`, `test-signals`, `ran`) | none | a watcher's address; for `ran`, the checkout the application was built from |
| `ask diff --at <address>` | required | a watcher's address. Compares its state with the previous successful reading |
| `view [--from <path>] [--suite <name>] [--since <n>d\|<n>w] [--concurrent]` | optional; the share and the mainline, for History | reads the nearest recording and writes the whole record as one self-contained HTML page: an Overview of one suite's entered regions, time before cases, costliest test files and least entered source files, a Map whose Run evidence view draws directories by recorded regions or test cost and whose Dependencies view draws the packages by layer, gathered into areas above 120 packages and each opening on its folders, coloured by area, layer, role, what tests entered, what each package's own tests entered or how its functions split by the grade `grow` gives them, over every recorded suite, or by this change (the packages edited since the merge base with the mainline, committed or not, those that import one directly or through others outside their tests, and the rest), or by how many commits on the mainline changed each package in the window, listed beside the packages that stand on it and the share its own tests entered, or, with `--concurrent`, by how many unmerged changes edit each package, with the worktrees and remote branches that do and the files each edits (it reads those that moved in the last two hours, names what it could not read, and calls no two a conflict), with the imports of a less-tested package marked and listed, drawn from the source index and written alone when nothing is recorded (a Tribunal draws the same map at `/map`, which has no colouring by this change, by how often or by unmerged work, once the mainline's CI runs `variance index` and then `variance share --publish` to an `http` share, with a run report or a suite's record to send), a Tests section with every recorded suite's cases in rows by how much code each entered or how long it took, coloured by suite, and the suite's files, cases and timeline, a History section of every mainline record the share keeps in the window, and a Record section with the source files, regions, preconditions, run metadata and every raw section; `--since` sets that window for the commits too, default 14 days; prints its path |
| `view live [--from <path>]` | no, after indexing | prints a local address for the Map, where you can choose paths, saved lenses or the workspace and follow imports from them |
| `trace [--format otlp] [--suite <name>]` | none | reads the nearest recording and prints a run as OTLP/JSON spans — run, file, phase, case — for any trace viewer; a file whose runner gave no start has no span, and a run with none says so on stderr |
| `ask` about the source (`packages`, `classify`, `entrypoint`, `symbol`, `uses`, `search`, `grep`, `discover`, `intersection`, `gaps`, `orient`, `stack`) | none | what `variance index` published: a question never updates it, so after you edit, run `variance index`, then ask ([workspace API](references/workspace-api.md)); `orient` and `search` can include recorded cases when available. `grep --test` needs a recording, and `intersection` uses the evidence required by its questions |
| `ask` about recorded tests (`slowest-tests`, `retried-tests`, `not-run`, `journey-map`, `test-composition`, `test-claims`) | none | the record a supported runner wrote. See [the runner setup](references/selection-wiring.md) and [recording gaps](references/recording-gaps.md) |
| `ask containment` | none | git history and the checkout's workspace list |
| `ask concurrent` | none | git: a mainline ref, and the other worktrees and remote branches of the checkout that moved within the window, two hours unless `--since` says ([orient](references/orient.md#concurrent)) |
| `ask landed` | none | git, the published source index for exported names, and the test-selection record when one is recorded: what landed on an area of the mainline over a window ([orient](references/orient.md#landed)) |
| `watch`, `distill`, `reach` | none | see the reference that owns it |
| `index` | none | the checkout; it writes what [test selection](references/test-selection.md) and [orient](references/orient.md) read |
| `covering`, `story`, `select`, `coverage`, `review` | optional; only the root file's `suites` and `cacheRoot` are read | the test-selection recording; with more than one suite declared, `--suite <name>`; `variance --help` lists the flags of `coverage` and `review` |
| `carry` | optional; with `--config`, its baselines and report | what the host moves between jobs; `variance --help` lists its flags |
| `layers`, `restrictions` | none | the checkout; `variance --help` lists their flags |
| `grow` | optional; only the root file's `suites` and `cacheRoot` are read | the test-selection recording and the source; `--closes` also reads the mainline record the checkout's record was laid on ([covering](references/covering.md#before-a-change-what-to-read-and-what-is-unguarded)) |
| `proves` | optional; refused when it names a `cacheRoot` | the test-selection recording and, after `--`, a command that runs the test file; not on Windows ([the `variance-testing` skill](../variance-testing/references/proves.md)) |
| `janus` | none | a ref the checkout holds and a command that runs the tests ([story](references/story.md)) |
| `culprit` | none | a red GitHub Actions run of a branch, `gh` signed in, history back to the last green run, and a command that runs the tests ([the `variance-testing` skill](../variance-testing/SKILL.md#find-why-a-branch-went-red)) |
| `hook` | none | a host's `PostToolUse` payload on stdin ([hook](references/hook.md)) |
| `journeys inspect` | none | the record whose storage directory is read |

In a saved report for a recorded suite, start at **Overview** for coverage gaps
and test cost. Its first card names the suite the figures describe and the
recorded suites they leave out; `variance view --suite <name>` reports another.
Choose **Map → Run evidence** for the directory treemap and **Map →
Dependencies** for imports and grades. In **Test cost**, a file counts the
larger of its runner's duration and its summed phases, so the total is not the
time the run took. Use **Record → Run metadata** for the recording details and
machines.

For one entry's Map, run `variance view --from <path>` after `variance index`.
The start can be a file, a folder, or a folder's own files (`src/*`). Quote
a path containing spaces or `*`. The Map follows indexed file imports as far
as they go, drawing the packages and crossings those files reach. It counts reached files with incomplete import data, including unresolved
workspace imports, and refuses a path the index does not hold. Open a package
from **Starting packages**, ordered from the highest layer down. The scoped
graph determines the package layers. A dashed crossing is **Type only** when
every indexed import it represents is type-only.

Run `variance view live` to print a local address and keep the indexed
checkout open. Choose **Workspace** to start from files owned by the root's
declared members and follow their imports anywhere in the checkout. Submit a
file or directory with **Start from**, or pick a path from **Saved lenses**.
Put names and path strings in `view.lenses` in the root `variance.config.json`.
Submit an empty path to see the whole Map. The live session uses one published
index throughout.

The config is `variance.config.json` in the working directory, or the file
`--config <path>` names. There is no search of parent directories and no
default: a missing file is exit `2` with `cannot read the config file
variance.config.json`.

Exit codes: `ask` exits `0` for every answer, including one that describes
changes. `run`, `report` and `adjudicate` own the verdict and exit `1` when
something needs review, `restrictions` exits `1` when a rule is broken,
`grow --closes` exits `1` when it rejects the test, `culprit` exits `1` when it
leaves a failure undecided, `job` and `janus` exit with
the command they run, `cargo` exits `101` and `python` `1` when the suite did
not pass, and
`review --fail-on-uncovered` exits `1` when a changed function holds code no
case ran, and `review --fail-on-lost` when regions the mainline ran no longer
run. `2` is an operator error: a crash, a missing config, a refused question. Do
not read a `1` as a crash.

## When an answer refuses or stops short

A refusal or a short answer names what is missing, not that nothing is there.
Take its next step before you read it as an answer:

| The answer says | Next |
|---|---|
| the package manager finds no `variance` to run, or offers to fetch one | run it from the folder whose `package.json` lists `@variance-authority/cli` |
| `no readable workspace snapshot`, or a source index `written in format version <n>, and this release reads version <m>` | run `variance index`, then ask again; when the task forbids writing to the checkout, use `rg` or `git grep` instead |
| no member answer for a method of a Python, Rust, Kotlin or Swift file or of a Java local or anonymous class | `rg`, or that language's server: members are read from JavaScript and TypeScript files and Java top-level and member types only |
| `stopped itself holding <n> MiB of memory`, or `holds <n> MiB of memory, past half its limit` | a defect in variance: report the command with its output. Raising `VARIANCE_AUTHORITY_MEMORY_LIMIT` (in MiB, 20 GiB by default) does not fix it |
| `proves`: `<n> more break(s) not tried` | ask again: [variance-testing](../variance-testing/SKILL.md#see-which-regions-a-test-would-not-notice-broken) says how |

## Open the reference for the question

Read only the row your question is in. Several rows name a second file; read it
when its condition holds, not before.

| Question | Read | Then, only if |
|---|---|---|
| What did the last run find, and what changed? Where are its before, after and diff pictures? What did review decide on a subject? | [ask a run](references/ask-a-run.md) | you have a description, not a subject id: [locate](references/locate.md) |
| I changed UI code. Did the edit land, what else moved, and which declaration moved it? | [check an edit](references/check-an-edit.md) | |
| What is a suite that has not finished doing? | [live run](references/live-run.md) | nothing arrives: [producers](references/producers.md) |
| A reading, a field or a domain is unavailable | [producers](references/producers.md) | |
| Which sections occupy a record's bytes? | [record storage](references/record-storage.md) | |
| Which tests ran this line? What did my change do to the cases? | [covering](references/covering.md) | |
| Before a change: which own tests to read, and what in the area no test of its package runs? | [covering](references/covering.md#before-a-change-what-to-read-and-what-is-unguarded) | |
| Does the test I wrote close the region `grow` named? | [covering](references/covering.md#does-the-test-close-the-region) | |
| An answer ended with a `Gap`. What runs next, and what does it cost? Which reading answers this question at all? | [Fast, Smart, Deep](references/fsd.md) | the gap names Deep: [story](references/story.md) |
| Which of them ran it with discounted prices mocked or a flag on? What state did a test run under? | [case preconditions](references/case-preconditions.md) | |
| Where does this one test, or the few I am looking into, go, and in what order? What was each function handed, and where did this object come from? | [story](references/story.md) | |
| How do I make this code faster, and how do I show that it is? | [from a repeat to a faster program](references/make-it-faster.md) | you need the counts first: [story](references/story.md) |
| Does this work grow faster than its input, in JavaScript or Rust? Is a story's `--growth` or `--amplifiers` mark real? What must a change never add at scale? | [work that outgrows its input](references/superlinear.md) | |
| Which tests does this edit need, and which first? What does a distance or a `bearing` mean? | [test selection](references/test-selection.md) | you are writing a suite's `before` or `relations`, the selection came back whole, missed a config file, or a recorded run times out: [selection wiring](references/selection-wiring.md); you need distances, the `because` trail or a diff that is not a ref: [selection API](references/selection-api.md) |
| What can this test be reduced to? How much of what each test file loads does it use, as percentiles across a suite? | [distill](references/distill.md) | an input file is missing: [producers](references/producers.md) |
| Where should a coding task start? | [code orientation](references/code-orientation.md) | you need a question's complete flags: its link in [the table above](#questions-about-the-code) |
| Which binary asks a source question, and what does it need before the first one? How literally does an answer read? | [workspace API](references/workspace-api.md) | you need why a name exists or what it connects to: [what is written about a name](references/written-about-a-name.md) |
| Where am I in this codebase, what runs here, what does this file declare and on which lines, what can it import, and which tests are slowest? | [orient](references/orient.md) | |
| A file I read came back as a skeleton. How do I get its text, how is that turned on, and what does its log say? | [hook](references/hook.md) | |
| The client holds an MCP connection, or you are writing its config | [MCP](references/mcp.md) | then the row for the question itself |
| A Cloudflare tribunal needs setting up, a token, or its Access values; CI says the ingest token is not set | [deploy a tribunal](references/deploy-a-tribunal.md) | |

## Follow a golden path

For an outcome spanning several questions, follow
[its workflow](references/workflows.md). Each path links its site guide and
the references for its steps.

## Rules every answer shares

**Absent is not empty.** An unavailable domain is unknown, never an empty
reading. A missing field means the producer did not expose it; an empty list
means it measured and found nothing; a distance that could not be measured is
absent, never `0`. Every answer's header names what it read. Do not reconstruct
runtime evidence from repository files.

**Matching is lexical, and you expand the query.** `locate` and `search` match
the characters you typed, with no synonyms and no model, so `auth` does not find
a sign-in screen whose component is `CredentialGate`. Ask each likely spelling —
`login`, `session`, `credential`, `token` — as its own short query, and use the
vocabulary of the first hit for every question after it. A word under three
letters has no stem, so the reading of a description only keeps its place: ask
`session store`, not `session id store`. It still counts as written, so keep it
when it spells a name or a phrase: `node id` finds `NodeId`.

**`search` lists candidates, not every matching source line.** Ask
`grep --query <pattern> --from <path>` for source lines. Text outside the
source index takes `rg` or `git grep`, as the workspace reference explains.

**Say where you are standing.** On a large repository a common word matches
everywhere the product uses its own name. On `search` and `grep`,
`--from <path>` narrows to what that path imports, at any depth; `--to <path>`
to what imports it. Give both and the two areas are combined. `discover`
intersects its operands instead. A path has three widths and no others:
`src/a/File.ts` is that file, `src/a/*` is that folder's own files, `src/a/` is
everything under it at any depth. Write the parent with the file name —
`Provider.tsx` alone is not unique. A path is a fact about the source tree, so
ask from a checkout at the revision you are asking about.

**Name the code before you open it.** Ask `search` for meaning, `symbol` for
a name, or `discover --path <regex> --declares <regex>` for declarations in
an area. Once an answer names a plausible feature owner, read its named lines
and imports; these verbs are choices, not a sequence to complete first.
Find the next responsibility by crossing what you know, with the `discover`
and `intersection` rows of [the table](#questions-about-the-code);
`discover --imports` follows re-exports too. Take import names from the source
you read.
A historical symptom may be gone:
establish the current feature's owners before searching for the old predicate.
A file explicitly named by the task can be read directly. Any other file no
answer named takes `orient --files <path>` before the read.

**The uses of a name you change are part of the change.** Before you change
what a name takes, returns or means, or rename it, list the files that import
it: `uses --name <name> --file <declaring file>`, widened with `--limit` until
no row is left unshown. Each one is in the diff, or the change names
it as left alone and says why. For each importer, add `--consumer <path>` to read the lines using its
binding. A call and a callback passed on by name can rely on different parts
of the contract. For an inferred receiver or a value passed further, use the
language service’s find-references. Run the project’s type checker for signature
compatibility and use `covering --file <importer>` to find tests that exercised
the consumer when its behavior matters.

**A distance is a hop count.** Every `--at-distance` and every distance range
is a count of imports: `2`, `0-2` (no more than two), `3-` (three and beyond).
Zero is a test whose own source changed.

## The cache

One directory keeps what can be rebuilt from the checkout: rendered images, the
test-selection recording, and the source index. It is `cacheRoot` in the
`variance.config.json` at the repository root; otherwise
`$VARIANCE_AUTHORITY_CACHE` when that is an absolute path; otherwise
`node_modules/.cache/variance-authority` inside the checkout, which a sandbox
that allows writes in the working tree allows too. Do not set
`XDG_CACHE_HOME` to make a run pass: it is not read. Rendered images and the source index are keyed
by the bytes they came from, so a stale entry, another branch's cache or no
cache at all costs a slower answer and never a different one. The recording has
its own refresh rules, in [test selection](references/test-selection.md). Runs
prune the render cache themselves. To force a cold read, delete the directory.
A git worktree writes its own layer in its own cache and reads the primary
checkout's too, so deleting one checkout's cache leaves the others' in place.
