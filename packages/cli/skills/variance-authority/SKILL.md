---
name: variance-authority
description: Answers where code is declared, used or implemented, what a file reaches, and which tests ran a line. Use when you hold such a question in a project with `@variance-authority/cli`, before you run a `variance` command, and to set up visual review in CI.
---

# Variance Authority

Every command here reads. It reads a file a run left, a watcher that is still
listening, the test-selection recording, or the checkout's source. None of them
renders, navigates, clicks, replays an event or starts a suite. Never drive the
page from here to manufacture the reading.

## Questions about the code

`variance ask` answers about the source `variance index` read, `covering` about
a recording. Pick the row that fits what you hold: each is one command, and its
link holds the complete flags.

| You hold | Ask | Example |
|---|---|---|
| A task naming a product label and a version or state value | [the files containing both](references/code-orientation.md#combine-text-clues) | `variance ask intersection 'grep --query "Acme Chat" --from src/' 'grep --query "v7" --from src/'` |
| Any other task text, with the paths and code names in it | [what its words name, what each file they name declares, and the areas the rest point to](references/workspace-classify.md) | `variance ask classify --query 'retry in src/billing/invoice.ts and PaymentRetry'` |
| Nothing yet | [the map: packages, areas, layers](references/orient.md#orient) | `variance ask orient` |
| A file | [its place on that map, and what it declares on which lines](references/orient.md#orient) | `variance ask orient --files src/billing/invoice.ts` |
| A folder whose files you need sorted | [each file's role: production, test, support or loose end, its roots, and the address a Next.js, React Router or TanStack Router page serves](references/orient.md#orient---roles-folder) | `variance ask orient --roles packages/billing` |
| A file and line you need to understand | [the enclosing declaration, condition constants and recorded neighbors within the default budget](references/orient.md#orient) | `variance ask orient --files <file>:<line>` |
| Files you plan to change, before editing | [the other worktrees and remote branches active in the last two hours that already change them, and where lines meet](references/orient.md#concurrent) | `variance ask concurrent --files <file>:<first>-<last>` |
| What a thing does | [the names that do it: candidates, not every matching line](references/workspace-search.md) | `variance ask search --query "retry payment" --from src/billing/` |
| A name, or several | [where each is declared: `--name <name>[,...]`](references/workspace-symbol.md) | `variance ask symbol --name PaymentRetry,RetryPolicy` |
| A name | [every file that imports it; `--from` sorts them, it does not narrow](references/workspace-uses.md) | `variance ask uses --name PaymentRetry` |
| A member: a method or a property | [where it is declared and the lines that use it](references/workspace-uses.md), in JavaScript, TypeScript and Java; a member of a Python, Rust, Kotlin or Swift file, or of a Java local or anonymous class, takes `rg` or that language's server at once | `variance ask uses --name Tree.has` |
| A name and one importing file | [the source lines that use its binding](references/workspace-uses.md) | `variance ask uses --name PaymentRetry --consumer src/billing/invoice.ts` |
| A name and an area | [the files there that import it](references/workspace-discover.md) | `variance ask discover --imports src/billing/retry.ts#PaymentRetry --path '^src/checkout/'` |
| A file | [what it reaches through its imports, nearest first; `--declares <regex>` keeps the ones declaring a name](references/workspace-discover.md) | `variance ask discover --from src/billing/invoice.ts --declares Retry` |
| A file | [what reaches it through imports, and the Next.js routes it is loaded for](references/workspace-discover.md) | `variance ask discover --to src/billing/invoice.ts` |
| A file, or lines of it | [the recorded tests that ran it](references/covering.md) | `variance covering --file src/billing/invoice.ts --line 10-20` |
| Two files | [the files on import paths between them](references/code-orientation.md) | `variance ask discover --from src/PriceCard.tsx --to src/pricing/price.ts` |
| Two questions | [the files both answer](references/workspace-intersection.md) | `variance ask intersection 'symbol --name PaymentRetry' 'discover --from src/checkout/'` |
| A file or directory and text to find only there | [the matching lines](references/workspace-discover.md) | `variance ask discover --path '^src/billing/' --text retryCount` |
| A string or a pattern | [the source lines that hold it](references/workspace-grep.md) | `variance ask grep --query 'retryCount' --from src/billing/` |
| A CLI command or CI invocation | [its package script, binary and registration](references/workspace-entrypoint.md#trace-an-executable-command) | `rg -n --fixed-strings 'billing:sync' package.json .github/` |
| Text nothing in the source imports: YAML, JSON, Markdown, shell, workflows, logs | not `variance`: `rg` or `git grep` | `rg 'retryCount' .github/` |

## Run the installed binary

Run it as `npm exec -- variance`, `yarn variance` or `pnpm exec variance`, from the
folder whose `package.json` lists `@variance-authority/cli`, most often the
repository root. If the package is missing, add it as a devDependency with the
project's package manager. When the command is not found or never starts, read
[how to run it](references/commands.md#run-it).

Bare `variance ask` lists every question with what it takes and answers. It
reads no config and no run, so it is the whole install check.

## Before the first command of a kind

The source needs `variance index` and no config; tests need a recording; a
finished run needs `variance.config.json` and its report. Exit `2` is an
operator error, and `1` is a verdict, not a crash.

## When an answer refuses or stops short

A refusal or a short answer names what is missing, not that nothing is there.
Take its next step before you read it as an answer:

| The answer says | Next |
|---|---|
| `Gap (<reason>) on <scope>`, `Not loaded by`, or that a base cannot be compared | the bounded run or fetch [recording gaps](references/recording-gaps.md) gives for it |
| `no readable workspace snapshot`, or a source index `written in format version <n>, and this release reads version <m>` | run `variance index`, then ask again; when the task forbids writing to the checkout, use `rg` or `git grep` instead |
| `stopped itself holding <n> MiB of memory`, or `holds <n> MiB of memory, past half its limit` | a defect in variance: report the command with its output. Raising `VARIANCE_AUTHORITY_MEMORY_LIMIT` (in MiB, 20 GiB by default) does not fix it |
| `proves`: `<n> more break(s) not tried` | ask again: [variance-testing](../variance-testing/SKILL.md#see-which-regions-a-test-would-not-notice-broken) says how |

## Open the reference for the question

Read only the row your question is in, and its second file only when the
condition holds.

| Question | Read | Then, only if |
|---|---|---|
| An outcome that takes several questions | [its workflow](references/workflows.md) | |
| What does a command read, what does its exit code mean, and where is the cache? | [what each command needs](references/commands.md) | |
| What does the page `variance view` writes show? | [the view page](https://variance-authority.dev/docs/view) | |
| What did the last run find, and what changed? Where are its before, after and diff pictures? What did review decide on a subject? | [ask a run](references/ask-a-run.md) | you have a description, not a subject id: [locate](references/locate.md) |
| I changed UI code. Did the edit land, what else moved, and which declaration moved it? | [check an edit](references/check-an-edit.md) | |
| What is a suite that has not finished doing? | [live run](references/live-run.md) | nothing arrives: [producers](references/producers.md) |
| A reading, a field or a domain is unavailable | [producers](references/producers.md) | |
| Which sections occupy a record's bytes? | [record storage](references/record-storage.md) | |
| What did my change do to the cases? | [covering](references/covering.md) | |
| Before a change: which own tests to read, and what in the area no test of its package runs? | [covering](references/covering.md#before-a-change-what-to-read-and-what-is-unguarded) | |
| Does the test I wrote close the region `grow` named? | [covering](references/covering.md#does-the-test-close-the-region) | |
| What does the run a `Gap` names cost? Which reading answers this question at all? | [Fast, Smart, Deep](references/fsd.md) | the gap names Deep: [story](references/story.md) |
| Which of them ran it with discounted prices mocked or a flag on? What state did a test run under? | [case preconditions](references/case-preconditions.md) | |
| Where does this one test, or the few I am looking into, go, and in what order? What was each function handed, and where did this object come from? | [story](references/story.md) | |
| How do I make this code faster, and show that it is? | [from a repeat to a faster program](references/make-it-faster.md) | you need the counts first: [story](references/story.md) |
| Does this work grow faster than its input, in JavaScript or Rust? Is a story's `--growth` or `--amplifiers` mark real? What must a change never add at scale? | [work that outgrows its input](references/superlinear.md) | |
| Which tests does this edit need, and which first? What does a distance or a `bearing` mean? | [test selection](references/test-selection.md) | you are writing a suite's `before` or `relations`, the selection came back whole, missed a config file, or a recorded run times out: [selection wiring](references/selection-wiring.md); you need distances, the `because` trail or a diff that is not a ref: [selection API](references/selection-api.md) |
| What can this test be reduced to? How much of what each test file loads does it use, as percentiles across a suite? | [distill](references/distill.md) | an input file is missing: [producers](references/producers.md) |
| Where should a coding task start? | [code orientation](references/code-orientation.md) | |
| Which binary asks a source question? How literally does an answer read? | [workspace API](references/workspace-api.md) | you need why a name exists or what it connects to: [what is written about a name](references/written-about-a-name.md) |
| What runs here, what can this file import, and which tests are slowest? | [orient](references/orient.md) | |
| A file I read came back as a skeleton, or a search came with a note. How do I get the text, how is that turned on, and what does its log say? | [hook](references/hook.md) | |
| The client holds an MCP connection, or you are writing its config | [MCP](references/mcp.md) | then the row for the question itself |
| How do I set up visual review in CI, or give a red check a way to accept? | [set up CI](references/set-up-ci.md) | the person picks the review service: [deploy a tribunal](references/deploy-a-tribunal.md) |
| A Cloudflare tribunal needs setup, a token or Access values; CI says the ingest token is not set | [deploy a tribunal](references/deploy-a-tribunal.md) | |

## Rules every answer shares

**Absent is not empty.** A missing field or domain is unknown: the producer did
not expose it. An empty list means it measured and found nothing. A distance
that could not be measured is absent, never `0`. Every answer's header names
what it read. Do not reconstruct runtime evidence from repository files.

**Matching is lexical, and you expand the query.** `locate` and `search` match
the characters you typed, with no synonyms and no model, so `auth` does not find
a sign-in screen whose component is `CredentialGate`. Ask each likely spelling —
`login`, `session`, `credential`, `token` — as its own short query, and use the
vocabulary of the first hit for every question after it.

**Say where you are standing.** On a large repository a common word matches
everywhere the product uses its own name. On `search` and `grep`,
`--from <path>` narrows to what that path imports, at any depth; `--to <path>`
to what imports it. Give both and the two areas are combined. `discover`
intersects its operands instead. A path has three widths and no others:
`src/a/File.ts` is that file, `src/a/*` is that folder's own files, `src/a/` is
everything under it at any depth. Write the parent with the file name —
`Provider.tsx` alone is not unique. A path is a fact about the source tree, so
ask from a checkout at the revision you are asking about.

**Name the code before you open it**, with the row of
[the table](#questions-about-the-code) that fits what you hold, or
`discover --path <regex> --declares <regex>` for declarations in an area. The
rows are choices, not a sequence to complete first. Once an answer names a
plausible feature owner, read its named lines and imports, and cross what you
know with `discover` and `intersection` to find the next one;
`discover --imports` follows re-exports too. Take import names from the source
you read. A historical symptom may be gone: establish the current feature's
owners before searching for the old predicate.
A file explicitly named by the task can be read directly. Any other file no
answer named takes `orient --files <path>` before the read.

**The uses of a name you change are part of the change.** Before you change
what a name takes, returns or means, or rename it, list the files that import
it: `uses --name <name> --file <declaring file>`, widened with `--limit` until
no row is left unshown. Each one is in the diff, or the change names it as left
alone and says why. Read each importer's lines with `--consumer <path>`. A call
and a callback passed on by name can rely on different parts of the contract. For an inferred
receiver or a value passed further, use the language service’s find-references.
Run the project’s type checker for signature compatibility and use
`covering --file <importer>` to find tests that exercised the consumer when its
behavior matters.

**A distance is a hop count.** Every `--at-distance` and every distance range
is a count of imports: `2`, `0-2` (no more than two), `3-` (three and beyond).
Zero is a test whose own source changed.
