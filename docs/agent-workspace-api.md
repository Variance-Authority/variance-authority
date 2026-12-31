# Find code through the workspace index

`rg` tells you where text is written. The workspace index tells you, or your
coding agent, which name matches your words in the part of the import graph you
are working in — an exported name first, then one a file keeps to itself — then
gives you its declaration, signature and documentation, and for an exported name
its import line and existing import sites. `variance index` reads your source
into it, outside your tracked files. Your code is not built or run, and no
generated API site or `variance.config.json` is involved.

## Connect your agent

You need a git repository and Node 22.15 or newer on a [supported scanner platform](native-code.md#platforms-and-architectures), or a local scanner-addon build. You do not need a
`variance.config.json` or a run.

Install the [CLI](cli-reference.md#install), publish the
[source index](source-index.md#publishing-it), then ask about a name your
code exports. Replace `price` with that name.

```bash
npm install --save-dev @variance-authority/cli
npm exec -- variance index --wait
npm exec -- variance ask symbol --name price
```

The index lives in the [checkout cache](cache.md#where-it-is).
Look for the declaration's file and line. For a name another package
imports, you can also see the import and which package uses it.

```text
price [const]
import { price } from '@shop/price';
declared at packages/price/src/index.ts:1
used by 1 package: @shop/cart — 1 import by published path
```

To see how the packages fit together, run:

```bash
npm exec -- variance ask orient
```

Here is the map for a repository with two packages.

```text
# shop: 2 packages in 2 dependency layers (1 takes nothing), 2 source files, 0 areas
  packages: cart, price
```

If the root is the only package, the index has no package
map. You can still ask about a name or pass a path to `ask orient --files`.

```text
The source index at …/source-index.bin was folded into no code map, because the root is the only package. With files in hand, `files` reads the graph around them.
```

Check the `Snapshot` time on a source answer. After an edit, run
`npm exec -- variance index --wait` again. Until then, the CLI can miss new
names or give you an earlier line number. If no index exists, the source
question names the command that publishes it.

An agent with shell access can now ask about your source. You can
[add project instructions](#point-an-agent-at-it) or connect an MCP client.

### Add the MCP server

Install the workspace MCP server in the same project.

```bash
npm install --save-dev @variance-authority/help
```

Add this entry to the file your client keeps its servers in. Claude Code uses
`.mcp.json` at the repository root.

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

A client launches `command` from its own `PATH`, where a local install puts
nothing, so the entry goes through `npx`, which finds the binary in
`node_modules/.bin` without asking the registry. Change `npx` to however your
package manager runs a local binary. Both `npx` and `.` read the directory the
client starts in. A client that starts outside the repository takes its absolute
path twice: `"args": ["--prefix", "/path/to/repo", "variance-authority-help",
"/path/to/repo"]`.

If you have `variance.config.json` and a readable report, `variance serve`
offers these workspace tools alongside the report tools. At startup it reads
the configured report or a [shared report](sharing.md#a-checkout-with-no-run-of-its-own).
If your config names nothing to render, even when it names a `report`, `variance serve` offers the
workspace tools alone, as it does with no `variance.config.json`. If your config
renders and there is no report to read, `variance serve` does not start.

`variance serve` also runs [the daemon that keeps the source index
current](source-index.md#running-it-with-your-agent), unless `variance.config.json` sets
`"daemon": false`. The workspace server above does not. To have the daemon,
connect `variance serve` in its place. It needs `@variance-authority/cli` installed:

```json
{
  "mcpServers": {
    "variance": { "command": "npx", "args": ["variance", "serve"] }
  }
}
```

Check the entry before you open the client. This launches it from the same
file and asks for the tools. It starts the server in the directory you run it
from, so run it where your client starts, naming that client's file after
`--config` and the entry after `--server`: `workspace-api` or `variance`:

```bash
npx @modelcontextprotocol/inspector@1 --cli --config .mcp.json --server workspace-api --method tools/list
```

Version 2 of the Inspector needs Node 22.19, so this line stays on version 1, which
runs on every Node these packages do. It prints a notice that version 1 is
deprecated, then the answer, which lists these twenty-one:

```text
docs_packages docs_classify docs_entrypoint docs_symbol docs_uses docs_search docs_grep
docs_discover docs_intersection docs_orient docs_slowest_tests docs_retried_tests docs_not_run
docs_journey_map docs_test_composition docs_test_claims docs_containment docs_concurrent
docs_landed docs_stack docs_gaps
```

Start the client, approve the server if prompted and ask the agent to call
`docs_symbol` with the same `name` you used for `ask symbol`. Check the
declaration's file and line.

### Point an agent at it

If your agent reads `AGENTS.md`, add guidance there to make the source
questions easy to find. Adapt the command prefix to your package manager.

```markdown
## Finding your way in the code

After an edit, run `npm exec -- variance index --wait`. Use
`npm exec -- variance ask uses --name <name>` for importers,
`npm exec -- variance ask symbol --name <name>` for declarations, and
`npm exec -- variance ask search --query <words>` to find a name by what it does.
Use `npm exec -- variance ask classify --query '<the task text>'` to find names
and files on a package map. Use `rg` for YAML, JSON, Markdown and shell files too. An empty
source result says nothing about a file the index did not read. The
`variance-authority` skill lists the file types the index reads.
```

The skill is `variance-authority`. It ships in `@variance-authority/cli` at
`node_modules/@variance-authority/cli/skills/variance-authority` and covers the
rest of the CLI too. Claude Code reads skills from `.claude/skills`; most other
agents read `.agents/skills`. Link the skill into both rather than copying it,
so it follows every update, then list what the links reach:

```bash
mkdir -p .agents/skills && ln -s ../../node_modules/@variance-authority/cli/skills/variance-authority .agents/skills/variance-authority
mkdir -p .claude/skills && ln -s ../../.agents/skills/variance-authority .claude/skills/variance-authority
ls .agents/skills/variance-authority/SKILL.md .claude/skills/variance-authority/SKILL.md
```

Both paths print when the links reach the skill; a broken one prints `No such
file or directory`. To see the step work, start a new session and ask who imports
a name: the answer should come from `ask uses`, not a text search.

## Choose the cheapest entrance

This is the source how-to and contract for
[orientation](orientation.md). Start there when you need to choose between text
search, indexed source search and observed-subject search.

| You need | Start with |
| --- | --- |
| Text outside the source: YAML, JSON, Markdown, shell, workflows, logs | `rg` or `git grep`, beside `variance` rather than after it; it needs no index, and an empty `variance` answer says nothing about a file `variance` did not search. |
| A string or a regular expression in code | `ask grep --query <pattern> --from <path>`, or `docs_grep` over MCP; the query is a ripgrep regular expression: to match a literal, escape each metacharacter with a backslash, as `'a\(b'` matches `a(b`; a name may be [read again loosely](#a-name-you-half-remember); it matches only the files that path names and reaches along the imports, a Markdown or JSON file that code imports among them, nearest first, and a top folder is the widest path it takes. Past 20 matching lines, with no `limit` or `offset` said, it answers with every line of the files that path names where those are 20 or fewer, and never fewer than the first 10, then the folders and files they are all in, at most 10 rows, the line count of each, a row for what is left of a folder past its own rows, and, where one start point was given and `ask discover` reads it and the pattern as `grep` does, the question that lists the files of the first row that is not such a rest. One start point that is not found or reaches no match, with no `limit` or `offset` said, is answered from the nearest folder around it that has one. |
| An exact string in committed source | `git grep <tree>`; a named tree searches Git objects and deliberately leaves working-tree edits out. |
| A name you can only describe, its exact signature, or the code that imports it | The workspace index; those answers depend on declarations, exports, resolved imports, and the area named by `from` or `to`. |
| Nothing in hand, and the repository unknown | `ask orient`, or `docs_orient` over MCP; it prints the code map, the repository's packages in areas, and `--area`, `area` over MCP, opens one area. |
| Files in hand, and the code around them unknown | `ask orient --files <path>`, or `docs_orient` with `files`; it lists what each file declares at its top level, with lines, and names each file's package, names crossing its package boundary, external packages requested along its local imports, the separately refreshed installed API of those imports when present, the recorded tests that ran it, and the calls those tests took into and out of it. It finds no file itself. |

### A name you half remember

`ask grep` reads a name you spelled in another notation, or a letter off, when
no line holds it as written:

- **When.** The query is a name — ASCII letters and digits, `_`, `-` and
  spaces, nothing else — and no line holds it as written in the files the
  start points reach, nor in any folder around each of them. That walk climbs
  to the start point's top folder, such as `src/`, and never to the
  repository root. A start point with a `.` or `..` part, or a `*` anywhere
  but a final `/*`, has no folder around it. A `limit`, an `offset` or a second start point keeps the
  folders' lines out of the answer, not out of that check: where only a
  folder around holds the name as written, the answer is that nothing in the
  files asked matches, and nothing is read loosely.
- **Folded.** Case and punctuation are set aside, and a match is any stretch
  of a line read that way, not a whole identifier: `loaduser` matches
  `load_user_by_id(id)` and `reloadUser()`, and not a `load` that ends one
  line and a `user` that starts the next. A space splits the name into words
  that stand on one line in that order, with anything between them. A
  character past ASCII breaks a word, so `abécd` is not `abcd`.
- **One letter off.** A word of five letters or more also matches a stretch
  with one letter changed, dropped or added, or two neighbours swapped, each
  counted as one. A shorter word matches only folded.
- **In order.** The name is read as written in the start point, then in every
  folder around it, nearest first; only then is it read loosely, in the same
  order. A line written exactly anywhere on that walk is the answer, however
  near a loose one stands.

The loose lines are the answer, and its first line says how they were read:

```text
$ variance ask grep --query loaduser --from src/body.ts
3 lines in 1 file match `loaduser` folded, 1 of them one letter off; none matches as written. Nearest first:
0 imports away:
src/body.ts
  2: LoadUser(id);
  3: const loadUsr = id;
  4: load_user_by_id(id);
```

A pattern, or a name some line holds as written, is answered as written alone.

## Search finds the name; the graph finds the area

An index matters when a checkout is too large to open again for every
question. A [source index](source-index.md) parses and resolves a file once,
stores its exported names and outgoing edges, and reuses that record while the
file and its resolution inputs stay the same. A question with `from` or `to`
then filters names through those stored edges instead of searching every file
for another string.

Each run of `variance index` publishes a dated generation of the index, and a
generation combines two different answers. Names and documentation find a
candidate such as `createStore`. Resolved import edges decide whether that
candidate belongs to the code in question.

Carry a path into the first search whenever you have one:

```bash
npm exec -- variance ask search --query createStore --from src/fulfilment/
```

`--from` walks along imports and keeps names used inside that closure. Use
`--to` when the known thing is a dependency or helper and the question is what
depends on it. Both walks have no depth limit. This turns a common word that
matches hundreds of files into a relation question over the area the path
actually connects to.

Once the search returns the name, ask `symbol` for its contract and `uses` for
its exact import sites. `uses --from` only orders those sites by path proximity;
it does not perform another graph traversal or remove any result.

`variance index` publishes a separate catalogue of installed third-party APIs.
`ask search` shows installed names and packages that describe your words in a
separate section after repository results. When repository results include a
match, those package results stay compact: up to five names by default or up to
`--limit <n>`. If more names remain, the answer offers a larger limit to show
them; the results stay compact. When only package results match, the answer
includes their detailed rows. A `--from` or `--to` path limits them to packages
available to the workspaces in that graph closure; the answer labels imports
separately from availability. Ask `symbol --name <name>
--package <package>` for the installed signature and full documentation. The
declaration provider is named when it differs from the runtime package. A
package the workspace resolves but that ships no declarations has no names to
match, so `symbol` reports that, gives the path and line count of the
`README.md` beside its manifest, and quotes the README passage that names the
symbol, labelled as that file's. Naming `--package` reports the README even when
it does not mention the symbol; a package with no README is reported as shipping
none.

The packages a file can already use, and the agent skills those packages ship,
are on [their own page](tech-stack.md).

This is a resolved module graph, not a function-call graph. It records file
imports, re-exports, literal dynamic imports, type imports, asset edges, and the
files a module names in `/// <depends path="…" />`. It can answer what a file
rests on, what rests on that file, and where an exported name is imported. A
member of an interface, a type literal or a class is never imported: `uses`
names where a member by that name is declared, after any imports, and under
each declaration the lines that call, read, write or destructure it through a
value whose type is written, on the line or on the value's declaration, joined to that declaration through the import that
binds the type's name, and the members of the classes that write `implements`
of that declaration. A line whose value's type a checker would infer, a JSX
attribute, or an object that implements the member with no type on its line,
such as one passed as `deps:`, is not in that list, and the answer ends by saying so and naming the
declaration's `file:line`, or with several declarations the one you
pick from its list, for
find-references and go-to-implementation in that language's tooling, TypeScript's language
service for JavaScript and TypeScript, which lists those uses and implementations. Members are read
from JavaScript and TypeScript files and Java top-level and member types only, so a Python
class's methods, a Rust struct's fields and `impl` methods and a Java local or
anonymous class's members are not, and the lines that use a member
are read from JavaScript, TypeScript and Java files; top-level declarations are read in
every language the index reads, Python, Rust, Java, Kotlin and Swift
included, and a function or an arrow function declared inside another
function's body is read in JavaScript and TypeScript and answered with the
function that holds it. `ask symbol` answers a top-level declaration of the
name first, in any of those languages, then each container that declares it as
a member, with the member's `file:line`, and points to `uses`. A dotted name,
`Tree.has`, asks for the member `has` of `Tree` alone.

Framework file formats and bundler-only aliases are not read yet: a Vue or
Svelte single-file component is not indexed, so nothing it declares or imports
is answered; the files an Angular component names in `templateUrl` and
`styleUrls` are not linked to it; and an import through an alias declared only
in a bundler's configuration resolves to no file.
[The source scan's limits](source.md#limits) say what each
leaves out.

`ask search` finds a
member by its name, by `Tree.has` or by the doc above it, and a function inside
a function by its name; a row that only holds the words stays out of a search
something else answered. It also reads the test cases the last run recorded, by
their full names, so a rule written only as a test is found by the words of its
title, however the test was registered. A title holds a word as a name does: a
word of it is that word, starts with it, or shares its stem. The list is each
suite's last run: a case added since is missing and one removed since is still
listed, until a run of that suite writes its record. When the workspace also holds Python, Rust, Kotlin or Swift
files, or Java files, whose local and anonymous classes are not read, `ask symbol` ends with a sentence that names those languages, whether or
not it found a member, and `ask search` says it when nothing answered, and each
sends you to their language server's workspace symbols. An import cannot establish
which calls ran. For that, check the [execution record](execution-record.md).
Where a recording lists the tests that ran a line,
`ask symbol --name <name> --line <file>:<line>` ranks the name's declarations
by how closely the tests that entered each match those tests. The ranking is
overlap of recorded tests: it does not establish which declaration the line
called.

No graph database service sits on the answer path. The producer publishes a
compact graph beside the names and materializes both directions, so walking
dependencies and dependents are the same bounded operation over the recorded
generation. The graph is the relationship data; its storage is not another
service an adopter has to operate.

Text search remains the shorter route when text is the answer. It has to scan
content again for the next word, and it does not resolve the imports it finds.
The workspace producer pays for parsing and resolution, then publishes an
answerable generation in [the cache](cache.md). By default it is inside the
checkout under `node_modules/.cache/variance-authority`; a clean install or
ignored-file cleanup can remove it. The question path reads that value without
scanning the repository again. Producing and answering are separate operations:
a CI step can publish once, then every agent in that step can ask the same dated
facts.

This path is measured on two public repositories. The first is seven copies of
[Material UI](https://github.com/mui/material-ui) side by side in one checkout:
288,197 tracked paths. The second is [Kibana](https://github.com/elastic/kibana)
at `df0daaddcc`: 125,804 tracked paths in 1,488 packages, each declared in a
`kibana.jsonc`. Every figure is the median of seven runs, each run a separate
process looking for `button`, on an Apple M4 Max with 64 GB, macOS 27.0, Node
v26.7.0, ripgrep 15.2.0 and a warm filesystem cache. The first chart is seven
Material UIs and the second is Kibana, on the same scale:

```mermaid
xychart-beta horizontal
  accTitle: Milliseconds to answer button over seven Material UIs, 288,197 paths
  x-axis ["git grep", "rg", "produce the generation, once", "ask search --to", "ask search --from", "ask search"]
  y-axis "milliseconds" 0 --> 10000
  bar [9688, 7862, 6695, 263, 228, 101]
```

```mermaid
xychart-beta horizontal
  accTitle: Milliseconds to answer button over Kibana, 125,804 paths
  x-axis ["git grep", "rg", "produce the generation, once", "ask search --to", "ask search --from", "ask search"]
  y-axis "milliseconds" 0 --> 10000
  bar [4643, 4777, 8144, 250, 230, 122]
```

| One process | Seven Material UIs, ms | Kibana, ms |
| --- | --- | --- |
| `git grep -niF button` | 9,688 | 4,643 |
| `rg -niF button .` | 7,862 | 4,777 |
| produce the generation into an empty index, once | 6,695 | 8,144 |
| `variance ask search --query button --to` a shared button | 263 | 250 |
| `variance ask search --query button --from` an input with suggestions | 228 | 230 |
| `variance ask search --query button` | 101 | 122 |

Each start point is one file. `--to` names a shared button: `…/ButtonBase.js`
in Material UI, and
`src/platform/packages/shared/shared-ux/button_toolbar/src/buttons/toolbar_button/toolbar_button.tsx`
in Kibana. `--from` names an input that offers suggestions as you type:
`…/Autocomplete.js`, and Kibana's KQL query input,
`src/platform/plugins/shared/kql/public/components/query_string_input/query_string_input.tsx`.

The text searches pay their whole cost again for the next word, and they return
every file that contains the string: on Kibana, `git grep` prints 115,305 lines
from 12,577 files. The producer pays once, and every question after it reads the
published generation. On seven Material UIs, producing costs less than one text
search. On Kibana, with less than half the paths, the text searches take
4,643 ms and 4,777 ms, against 9,688 and 7,862, and producing takes 8,144 ms,
against 6,695. That is less than two text searches, so from the second question
on, producing once and asking costs less than searching the text for each one.
The producer on Kibana peaks at 2,702 MiB of resident memory, against 2,402 MiB
on seven Material UIs.

A question without a path costs about 100 ms at 2,500 paths, at 41,000 and at
288,000: it opens the binary store the producer publishes beside the generation,
whose search is read in place and whose value is decoded a field at a time, when
a question first reads that field. A search that shows a published name decodes
one field whole, the packages with every entry and its uses, to count who
imports the names it shows. Nearly all of that 100 ms is Node starting.
In the session that measured Kibana, `variance ask` with no question, which
reads no index, takes 108 ms, so the search itself costs about 14 ms.

`--from` and `--to` also load the import graph and walk it. The walks from
Kibana's start points cover more files than those from Material UI's, and take
about the same time: 36,108 files import Kibana's shared button, directly or
through other files, against 25,271 for `…/ButtonBase.js`, and its KQL input
imports 4,927 files the same way, against 788 for `…/Autocomplete.js`.
`--from` is reachability at any depth, not a maximum hop count; the answer
prints import distances where it has them.

`git grep` and `rg` read the text in different ways: `git grep` can read packed
objects, and `rg` opens each file in parallel.
[Then stop opening the file](performance.md#then-stop-opening-the-file) measures
that difference, and [after the first read](performance.md#after-the-first-read-you-do-not-read-it-again)
measures what a scan costs on a public checkout with no index, unchanged, and
with a few files edited. The index adds the facts
that neither read supplies — declarations and resolved relations — and keeps
them for the next question.

By default the source questions in `variance ask` read the last published
generation at any age. `grep` and `discover --text` match the current file
contents. `uses --consumer` checks the file against the index before quoting
its lines. These reads leave the index unchanged.
An indexed answer gives the generation time and warns that it may miss later
changes. In JSON, `search` gives `compared: false` beside `generatedAt`.
Run `variance index` after adding a function or installing a package.
When a declaration's file has changed, the indexed name and members may
still be available even when the CLI cannot quote the declaration's text.
Without a published generation, the refusal names `variance index`.

A server holds a generation across calls, so it keeps an expiry of its own. It
reuses a generation for one hour, then refreshes it, and reads the one
`variance index` published on its next call, on the same connection: each call
reads the head of the published generation to see whether it is newer than the
one held. A found `symbol` or `uses`, a `grep`, and a `docs_search`, is asked
again of a generation made from the checkout as it is when a file it rests on
changed or went away after the generation: the rows `docs_search` prints with
the entry and each barrel that publish them, for `grep` every file of the area
it was asked about, and for the other two the files that declare the name or pass it
on and the entry that publishes it, with each row `uses` lists. The folder a `grep`
answers from where that area holds no match is not among them. An edit anywhere
else waits for the hour. The look is a stat of each file. When the checkout
cannot be read again, or the new read cannot be saved, or a file the answer
rests on is saved during the read that answers it, the answer or the refusal
names the generation time, says it may miss later changes, and says why. Start
the server with `--just-answer` when the caller owns freshness: it then answers
from the last published generation and nothing else, as `variance ask` does.

When an editor, watcher, or orchestrator produces a generation and already has
the changed paths, write their scan-root-relative paths to a newline-delimited
file and pass that file through `--changed-file`. An empty file declares that
nothing changed. The list asks for a new generation now and cannot be combined
with `--just-answer`. It does not narrow the read: the source index finds what
moved from Git and reads those files again, listed or not. With no generation
to refresh, the read is whole.
[Naming what changed](source-index.md#naming-what-changed) gives the file
contract.

## Ask from the shell

A workspace with `@variance-authority/cli` installed asks these questions on
`variance ask`, beside the questions about a run, reading the generation
`variance index` published for the checkout under the working directory:

```bash
npm exec -- variance ask search --query viewport
npm exec -- variance ask symbol --name Viewport
npm exec -- variance ask search --query viewport --from packages/app/
```

The flags are the tool arguments, spelled `--name`, `--package`, `--subpath`,
`--query`, `--from`, `--to` and `--limit`. An answer names a flag or a next question the same way —
`--from`, `variance ask symbol` — where the tool over MCP says `from` and
`docs_symbol`. [Ask about the code and its runs from the
command line](agent-cli.md#find-a-name-in-the-source) shows each one.

If the target checkout already has a published index, you can run the same
search without installing `@variance-authority/help` in that project.

```bash
npx @variance-authority/help search viewport --root .
```

Pass the package name to `npx`, not the binary name: `variance-authority-help`
is not a package name and the registry will report it missing. `--root` is the
workspace to read; omit it when you are standing in that workspace.

The rest of this page is the contract of those tools, whichever route asks them.

## Read from entrypoint to symbol

Call `docs_packages` first. It counts and lists no import site. A row in its
first block is a specifier, what one import line names, with the names it
opens. An indented row is a package other packages import files of: by path,
when the package declares no entry, or past the entry it declares, a deep
import. A package whose declared entry the reading could not follow to a source
file, such as a build output the checkout does not hold, opens no names, and
the imports that name that entry are counted apart from the deep ones. Either
row goes to `docs_entrypoint` as `package`, exactly as printed. Each block
shows 20 rows; `limit` and `offset` page every block alike, and a block cut
short ends with how many rows it left and the `offset` of the next page.

Holding a request in words, whether or not it spells code names and paths, call
`docs_classify` with it as `query` instead. It says which of its words are,
whole, a package, an entrypoint or an exported name, and then which
identifier-shaped words left — `ModuleLoader`, `child_process` — are a name
`docs_symbol` finds declared or a file's name before its first dot in the
published source index, and which paths and file names written with an
extension — `lib/loader.js`, `run_main.js` — are a file in it; a path that names
nothing is read as the words in it. Each is listed with its
area and layer on the code map, and then the question each one takes next,
written as the `variance ask` command whatever the caller: `symbol`
(`docs_symbol`) for an exported or declared name, none for a file, which is
already the answer, `entrypoint` (`docs_entrypoint`) for a published package or
entrypoint, and `orient --area` (`docs_orient`) for a package that publishes
nothing, or no question when the map placed it in no area. When words remain unrecognized or
`from` or `to` is supplied, it also ranks the areas of the tree the request's
words point to, best first — a directory of at
most 500 indexed files, scored by the words its path, its files' names and the
top-level names its files declare, exported or not, hold, a rare word counting for more
and an area's length counting every declared name once per file whatever its
export visibility, each with the package it sits in and that package's place on the code map — and asks
`search` (`docs_search`) from the best one. A request that names nothing still
gets its areas. Given `from` or `to`, it ranks only the files that start point
reaches along the imports, so a product's folder ranks that product and the
shared code it imports. It ends with the source files the request
names, each with up to eight functions and classes it declares,
exported first, under a line saying they are the answer. It reads the published
snapshot without consulting Git or updating the index; run `variance index`
explicitly to publish a new snapshot.

Called with a specifier, `docs_entrypoint` lists the names it opens, ranked by
how many workspace packages import them. Called with a package's name, it lists
the names its main entry opens and then counts the imports past that entry, one
row per file, the file the most files import first; for a package that declares
no entry it counts the imports of its files by path the same way. Each row is a
specifier, and called with it, `docs_entrypoint` counts the imports written as
that specifier per name, each with how many files import it; `docs_uses` with
the name and the specifier lists their files and lines. Then call `docs_symbol`
for the import line, declaration, signature, source documentation, and
importing packages of the name you are investigating.

Call `docs_uses` when the question is how the name is written here rather than
what it is. For a component or a function it first counts how many of the source
files that import it write each prop or argument, and names the literal values
and object keys two or more of them share. Then it returns the file and line of
every import, with the stories and the tests — the files written to show the
name in use — listed apart from the source that depends on it. Pass `from` with
the file you are editing and the sites arrive ordered by how many leading path
segments they share with it.
Each kind of site, and each list after the imports, shows twelve and counts the
rest; pass `limit` to show more.

`docs_uses` lists the imports within the name's own package too, counted and
listed apart from the ones from other packages: every import
that resolved to the file declaring it, or to a file that passes it on with
`export … from`. Each import that binds a name ends with the lines its file uses it on. That file is followed under the name it exports and is not
listed itself, in another package as well, so an import through a barrel is
counted once. A file that does `import a from 'm'; export default a` passes `a`
on too, and is listed itself as well, since it imports it. Where a recorded suite exists, a use line in source that no case
ran is named at the end of its row, `no case ran line 7`, or `line 7 is a hole`
where a case that could have reached it stopped first. The answer closes with why
a line was not looked up, or a recording was not read. A site that knows the name by another one is marked with it,
`(as salute)`: an import that renames it with `as`, or an import of a re-export
that renamed it.

A renamed import is followed in both directions by the binding the parser read,
never by how the two names are spelled. `docs_symbol` for the original names
every file and line that imports it under another name. `docs_symbol` for the
local name, `hail` in `import { greet as hail } from './greet.js'`, answers
with that import and then with `greet`: its declaration and import line when an
entry publishes it, the file and line that export it when none does, or the
installed declaration when the specifier names a dependency. An original the
file only passes on with `export … from` is followed to the declaration it
reaches, and an interface, a type alias or a class lists its members, as when
you ask for the original by its own name.

A name a file exports and no entry publishes, such as a helper exported for the
file beside it, is answered too. `docs_symbol` gives the file and line that
export it and how many imports reach that file, directly or through a file that
passes it on; `docs_uses` lists those imports, from its own package as well as
from others. When that file only passes on another file's declaration with
`export … from`, renamed, type-only or through `export *`, both name the
declaration it reaches, through every file between, and `docs_symbol` shows its
line as well. A name a file passes on inside `export * as ns`, or inside
`export { ns }` after `import * as ns`, is counted where you read it off `ns`, `ns.name` or `const { name } = ns`, through a namespace
inside a namespace, `lib.ns.name`, `const { ns } = lib` and then `ns.name`, or
`const { ns: { name } } = lib`, and through a namespace passed on as
`default`. An entry that publishes the name only inside such a namespace
publishes it as `ns.name`, and the first line says so: `published as
\`shout.greet\` by @acme/lib`. A namespace imported by name that goes
somewhere whole and, outside Rust, a call through a qualified path are not
counted.

`docs_symbol` on an interface, a type alias or a class lists its members after
the signature, one line each as the checkout holds it, so you see what a value
of it holds without opening the file.

A name a file declares and does not export, such as a helper only its own file
calls, is answered from the source index. Not exported means no export of a
JavaScript or TypeScript file names it, a Rust item at the top of the file is
not `pub` or is `pub(self)`, a Rust item inside an inline module is not `pub`
or sits in a module that is not, a Swift declaration is `private` or
`fileprivate`, a Kotlin one is `private`, a top-level Java type has no
`public`, or a Python name has a leading
underscore or is left out of `__all__`. `docs_symbol` gives its kind, the
file and line that declare it, its signature, what is written above it, and who
can reach it under the file's language, after any export of the same name in
another file. A name a file does not export and only binds, by destructuring
it out of a value or with `const x = require('m')`, is not declared there:
`docs_symbol` lists the file after every declaration as one that binds it, and
when nothing else answers the name, says first that no file declares it. `docs_uses` lists it as a use, not as
another declaration. A name
in a JavaScript or TypeScript module, a Swift `private` or `fileprivate` one
and a Kotlin `private` one are that file's alone: no other file can import
them. A Java type without `public` is named only by the files of its
package. Another Python module can still import the name by spelling it. A Rust
item is named only by its module and the modules inside it. A Rust item inside
an inline module, such as a helper in `mod tests`, is declared on its module
path inside the file, `tests::helper`, and answers to that path or to its own
name. A `macro_rules!` inside one keeps its own name, because a macro has no
module path. If it is not `pub`, the same rule names who can reach it: `tests` and the
modules inside it. If it and every inline module around it are `pub` or
`pub(crate)`, the answer says it is exported, and another file can import it on
that path. The outermost of those modules may be `pub(super)` or `pub(in …)`
too. If the item is `pub` inside a module that is not, or is itself
`pub(super)`, the modules around it decide how far it is seen, so the answer
says who can reach it is not recorded. CommonJS is read on
a best-effort basis: the static keys of an object literal that `export =` or
`module.exports =` assigns at the top level are the file's exports, and naming
a declaration there passes it on, which is no use of it. An object with a
spread or a computed key with no literal name exports nothing, because its
names cannot be spelled. A named function or class handed out once that way is
declared, and is the module's default export bound to that name.
A script or CommonJS file, a module that hands out any other value with
`export =` and a `macro_rules!` hand a name out in ways their readers cannot tell, so the
answer says who can reach it is not recorded. `docs_uses`
answers with the same kind, file, line and rule in one sentence, before any member
declared by that name, and after the imports of an export of that name elsewhere.
The kind tells apart two declarations that share a spelling: a Rust `mod walk;`
is answered as a `[module]`, and the imports listed above it belong to the
`fn walk` the module exports.
It lists the imports the source index resolved to the declaring file: for a
Rust item the modules inside its own that name it, and any other file that can
import one exported on its module path, by a `use` or by a path
written in a type or an expression, such as `super::flag()`, and for a Python
name the modules that import it, with the `ask grep` that finds the ones
spelling it some other way. Each answer names the files whose
declarations were not read, such as one over the size a read opens, since the
name may be declared there. `docs_search` lists the name after the exported ones, under a heading that
says it is outside the file's exports, when the name or its documentation holds the query, and
only when its file is in the area `from` or `to` names.

The file that declares a name uses it without importing it, so `docs_uses` lists
those lines too, after the imports, under `Used in <file> — <package>, which
declares it`, one heading for each file that declares it, each line under it
by its number alone:
a call, a read, a type, a Rust `self::name` path or a test module's
`use super::*`, in a TypeScript, JavaScript or Rust file, for a name it exports
and for one it keeps. The lines follow the language's scope, so a parameter, a
local or an inner item of the same name is another name and is not listed, and
neither is the declaration. For a Rust item inside `mod … { }` that its module
exports, the answer says instead which uses are not read: those in that file,
by a glob import, and, two or more modules deep, by a path outside a `use` line. A
Python, Swift, Java or Kotlin file is answered by its imports alone.

Each file that declares a name declares another thing, so `docs_uses` answers
for every one of them, each kept apart: under the line naming each file that
exports the name without publishing it come that declaration's own imports, as
the uses of a kept one come under its own heading. The lines under the
headline name every other declaration by file and line, so the count the
headline gives is read as one declaration's. Pass `file`, the file one of
them is declared in, to answer for that declaration alone: `variance ask uses
--name greet --file packages/lib/src/greet.ts`. A `file` that only passes the
name on with `export … from` answers for the declaration it reaches, and a
`file` that declares nothing by the name is answered with the files that do.

A name your code reads off a namespace or default import, written with
`import type` or without, or off `import()`, is a site too, and the site names the line that loads the module. In a
type, `typeof ns.x` and `ns.T` read `x` and `T` off whatever holds the module. An `import()` loads it when that call
runs, not when the file loads, so the file can run without the module ever
loading. An `import()` written in a type, `import('./x').T` or
`typeof import('./x')`, loads nothing: TypeScript resolves it as it resolves
`import type`, so its site is marked type only. `typeof import('./x')` names
the module's type and reads no name of it. A value that type is written on — a
cast, or an annotated variable or parameter, directly or through a top-level
alias — holds the module, and a name read off that value is a type-only site,
as `M['x']` off the module type `M` is. What a call returns is TypeScript's
answer, and the reader does not work it out: a name read off the value
`await importOriginal<typeof import('./x')>()` returns is not listed, because
the reader cannot tell which module the value came from, not because the line
reads no name. A name read off the module's
`default` is marked "through `default`": `default` holds the name only when the
module is CommonJS, so the line may read it and is counted apart from the
imports. A module your code hands to a function the same file declares, as
`count(lib)` with `function count(held)`, is followed into that function, and
what it reads off the parameter is what the line reads, not a type-only read,
whatever the parameter's type says. A parameter the function writes to is not
followed. A variable the file writes again holds, where a name is read off it,
each module a write that may reach that line put there: after
`let m = await import('./a')` and `if (offline) m = await import('./b')`,
`m.foo()` reads `foo` off both, and after `m = stub()` it reads off neither. A
write inside a loop, a `switch`, a label or a `try` only adds its module, since
a jump or a throw may leave from above a later write. A write inside a function
may run at any time, so its module stays held from that write on, and a read
inside a function or a type query reads each module the variable was given
above it. A module that goes on
whole anywhere else — to a call the file does not declare, a property or a
return — may read any name it exports, because what the receiver reads is out
of the file's sight. It is listed as a site that may
read the name, marked "passed on whole", and counted apart too. Neither is an
import of the name, so neither makes a name look used, and a name with only
these is unknown rather than unused: the catalogue says where it may be read.

`docs_uses` answers who depends on a declaration of this workspace, from the
imports the source index resolved. An import it resolved to no file, such as
`./gone.js` after the file was moved, points at nothing, so a use behind it is
not listed; a name no file here declares, such as `parseSync` from
`oxc-parser`, has no uses to list.

`consumer` is optional. Pass an importing file's workspace path to `docs_uses`,
or use `--consumer` with `variance ask uses`, to read its numbered use lines.
For a name kept to its package or file, pass a file that can name it, including
the declaring file. The answer quotes only when that exact file matches the
indexed version. After
you edit it, run `variance index --wait` before asking for a quote; the server
reads the refreshed generation on its next call. Open the file yourself to read
its surrounding code.

Use `docs_search` only when the name is unknown: it performs a
case-insensitive substring match over names and documentation, not semantic
ranking. Several words also match a name written in those words, in any order,
so `kept reading` finds `keptReading` in that answer, and so does a doc that
writes them as a phrase: in order by stem, each as many words after the last as
in your question, a possessive or punctuation between them counting for none.
So `page sink` finds the doc "installs the page's sink" and not "a page and its
sink". Where your words land on a
name only loosely — a word typed wrong, or two words its documentation writes
but not beside each other — those names follow under a heading of their own,
after that answer and never inside it. So do the names holding most of your
words, matched by stem, a rare word counting for more than a common one, the
ones holding the most first, each labelled with the words it holds, under a
heading that calls them near matches, not exact ones. When a question of two
words or more is matched as written, at most five of them still follow the
answer, so you learn the repository's own wording for it. Both sections come
before any installed package.

An answer from `docs_search` names candidates, so a row missing from it does not
prove that no such name exists; `git grep -i <word>` prints every tracked line
that writes the word.

## Bound a search to where you are working

A substring matches everywhere a large repository writes a common word. Pass a
start point and `docs_search` answers only from one part of the checkout:

```text
docs_search  query: order  from: src/fulfilment/
```

`from` answers from the files that path reaches along the imports, at any
depth. `to` answers from the files that reach it — use it when you start from a
helper and want the screens or other dependents behind it. Pass both and you get both
areas together; they are combined, not intersected, because two entry points of
one application usually share no file.

A start point is a path in the source tree, said at one of three widths —
`src/a/File.ts`, `src/a/*`, `src/a/` — and a path the checkout does not contain
is refused by name; you never receive an unscoped answer under a scoped
heading. [Say where to look](locate.md#say-where-to-look) is the rule in full,
and it is the same rule here: one path vocabulary, read by one resolver,
whichever question names a path.

Scoping removes names rather than ranking them down. An empty answer with a
start point is a fact about that area, and the answer reports how many files it
searched. Ask again without `from` and `to` to search the whole workspace.

The same start points are available from the shell, under whichever binary you
have:

```bash
npm exec -- variance ask search --query order --from src/fulfilment/
variance-authority-help search order --from src/fulfilment/
```

## What the answer shows, and what it does not

The server reads manifests and source, not `dist`. It parses JavaScript and
TypeScript with `oxc-parser` and resolves with `oxc-resolver`; no TypeScript
language service runs behind it. Rust, Python, Swift, Java and Kotlin files are
read with tree-sitter grammars, for their imports and their top-level
declarations, and Rust files also for the declarations inside inline modules. A types target under an output directory is mapped back to that
package's source. An importing consumer is a workspace package whose source
imports the symbol. A `consumer` question can also name a file that can see a
package-local or file-local declaration. Neither is a claim about runtime
execution or external adoption. For a
JavaScript or TypeScript top-level name, a site in another file is an import
of the name or a read from an imported module. Java can also list a type named
by its full package path without an import. Neither establishes that code ran.
`docs_uses` lists lines that use a named import, including a local alias. Use
your editor's language server for references that depend on an inferred type.
A member has no import, so its sites are the typed lines described
[above](#search-finds-the-name-the-graph-finds-the-area).

Missing documentation remains missing, and a search with no exact substring
match reports that before it offers anything near it. Those absences are source
facts, not prompts for the server to infer an answer: a looser reading of your
own words can add names below the answer, and nothing can promote one into it.
`ask grep`'s loose lines are never beside an exact one: they are the answer,
under a first line that says so, and [when it reads loosely](#a-name-you-half-remember)
is its own rule.

Where nothing is written above a declaration, the server may quote the nearest
`README.md` that names the symbol, labelled with the file and line it came from.
Read it as prose written about a package, not as a description of the signature
above it: the name still counts as undocumented by `docs_gaps`, the
call that lists names other packages import with nothing written above the
declaration.

`from` means two different things across the two tools, so read each one for
what it does:

- **On `docs_uses`, it orders and never removes.** Every site of the name still
  comes back, and proximity there is shared path segments, a fact about the
  filesystem.
- **On `docs_search`, it is a start point.** The import graph is walked and
  names outside the closure are removed.

Neither is a distance. How many hops separate two modules, and what selecting on
that distance costs, is [`@variance-authority/sense`](distance.md).

The full tool and source-reading contract is in the
[`@variance-authority/help` package
reference](https://variance-authority.dev/reference/packages/help). When the
answer raises an ownership or entrypoint question, continue with [package
boundaries and public contracts](architecture.md#packages).
