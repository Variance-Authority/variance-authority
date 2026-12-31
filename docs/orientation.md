# Orient before you change code

Orientation turns a question about an unfamiliar codebase into an address you
can inspect: a source name, a file, an import neighbourhood, or a captured UI
subject. It comes before diagnosis and editing. Its answer is where to read
next, not a claim that the code is correct.

You are in a library and asked to find the first spell Harry Potter used at
home. You know who, you know where, and you remember the story. You do not know
where to look, and the library is big. Searching every book for the word
"spell" finds all of them; a book's own index helps only once you hold the right
book. What you need first is the shelf, then the book, then the chapter. An
unfamiliar codebase is that library, and orientation is how you get to the
chapter.

Variance has two orientation routes:

- **Source orientation** starts from the current checkout. It finds exported
  names and narrows them through resolved module relations.
- **Subject orientation** starts from a completed run. It finds a captured UI
  state from the names, roles, text, components, files and tokens observed on
  that state.

Both routes separate producing an index from asking a question. A producer can
read the repository or run once; an agent, editor or CI step can then ask the
record without repeating that work.

## Three questions share the word search

`rg Button` finds where the bytes `Button` occur. It answers from declarations,
imports, JSX, tests, stories, comments, Markdown, fixtures and snapshots alike.
It hides almost nothing, and it leaves every decision about which hit matters
to you.

Most questions are narrower than that. When you type `Button` you usually want
the component: where it is declared, what it accepts, which package owns it. An
import of `Button`, a `<Button>` in JSX, a test that asserts the string
`"Button"` and a paragraph about buttons are all hits for `rg`, and none of them
is the declaration.

**Symbol search** is still lexical matching over a different corpus. Before the
query starts, everything that is not a declared program entity — a function, a
class, a type, a variable, an export, a module — has already been removed. If
you work in a JetBrains IDE you rely on this every day: Go to Symbol is precise
because it searches a smaller, better-chosen set, not because it analyses your
program on each keystroke. Find in Files over the same repository returns what
`rg` returns.

**Semantic search** makes a different promise: you do not need to know what the
repository calls the thing. Ask where repeated requests stop after a failure,
and the code may name it `retry`, `backoff`, `cooldown` or `failureWindow`.
Similarity can cross that vocabulary gap. It also makes two things a matter of
policy at once — which pieces of the repository were embedded, and how
similarity ranks them — so a test that describes retries, or a comment that
explains why something must not retry, can score above the code that retries.

The three are not three generations of one tool. Each one removes a different
unknown:

```mermaid
flowchart LR
  accTitle: Choose the search from what you already know
  R["your request"] -->|"you know what you need"| S["symbol"]
  R -->|"you know how it looks"| L["lexical"]
  R -->|"you know how it sounds"| M["semantic"]
```

> **The more you know, the smaller the surface you search.**

Looking for a declaration, search declarations. Holding the name, search names.
Holding a file or a package, scope the search to it. Holding only the concept,
translate it into the words the repository is likely to use. Holding only a
string in code, run `variance ask grep` from the folder you are working in, a
top folder at the widest. A string in a YAML, JSON, Markdown or shell file no
code imports — prose, configuration, workflows and logs — is `rg`'s. When you
cannot tell which kind of file holds it, run both at once: each reads files the
other does not. An `ask grep` that comes back empty is either a true answer
about the files it searched or a sign that something you assumed is wrong. Asked
with one start point and no `limit` or `offset`, it answers from the nearest
folder around that path with a match. Where it finds one, the string was
outside what you assumed held it.

## What Variance searches

`variance ask search` is symbol search. It reads the names the source declares,
the documentation written above them, each file's name and opening doc, and the
names and descriptions of installed packages, so a question about `createStore`
does not list every file that imports or mentions it. It adds one step an IDE
does not take by default: the module graph keeps the candidates connected to a
path you already have. A few words of what the code does reach it too: when no
name holds them as written, the names and files holding most of them, matched by
stem and with rarer words counting for more, come back before any installed
package that says the same words.

```bash
variance ask search --query createStore --from src/checkout/
```

`--from` walks the imports of the named path at any depth. `--to` walks the
other direction and finds files that depend on it. Each step shrinks what you
read:

```mermaid
xychart-beta horizontal
  accTitle: Results to read for createStore in a large monorepo
  x-axis ["rg", "git grep", "ask search", "ask search --from"]
  y-axis "files, or exported-name groups" 0 --> 1800
  bar [0, 0, 33, 12]
  bar [1743, 1748, 0, 0]
  bar [0, 0, 0, 0]
  bar [0, 0, 0, 0]
```

The two text searches return every file that contains the string. Symbol search
returns candidate names, not every match, and `--from` keeps the ones reachable
from one entry file. The chart is one warm reading of a large frontend monorepo;
[the workspace guide](agent-workspace-api.md#search-finds-the-name-the-graph-finds-the-area)
has what each answer cost in time and what producing the index costs.

Variance does not do semantic search. Nothing is embedded, and the index does
not invent synonyms. When an agent asks, the model on the other end is the
semantic step: it already knows that sign-in may be written `login`, `session`
or `credential`, and it supplies those words. The index matches them the same
way every time and keeps the answer inside the area the graph connects. If the
repository calls sign-in `CredentialGate`, that name comes back when a word you
supplied is part of it, and you can always say why a hit is a hit.

Use `rg` when the text is outside the source — a YAML, JSON, Markdown or shell
file no code imports — and `git grep` when the committed tree is the answer.
Both need no Variance index. In code, `ask grep` matches a regular expression
in the files a path names and reaches along the imports, a Markdown or JSON file
that code imports among them, nearest first, and a top folder is the widest path
it takes.

A name you hold in another notation or a letter off, such as `load_user` for
`loadUser` or `savedObjectsClinet`, goes to `ask grep` too: where no line holds
it as written, it reads every line again with case and punctuation set aside, so
it finds the name inside any identifier, call or comment. `ask search` takes the
same input as words, and reaches only a declared name with a whole term equal to
one of them, starting with it, or one letter off it, where a swap of neighbours
counts as two letters.

## Choose the entrance from what you have

| What you have | Ask | What you get |
| --- | --- | --- |
| Nothing yet, in a repository you do not know | `variance ask orient` | The code map: the repository's packages in areas, each with its size, its dependency layers and the packages the rest of the repository imports most from it; `--area <id>` opens one area |
| Text outside the source: YAML, JSON, Markdown, shell, workflows, logs | `rg -n <text> .` | Current files containing that text |
| A string or a regular expression in code | `variance ask grep --query <pattern> --from <path>`, from the file or folder you are working in, or a top folder at the widest | The lines that match in the files that path reaches, nearest first, or, past 20 of them and with no `limit` or `offset` said, every line of the files that path names where those are 20 or fewer, and never fewer than the first 10, then the folders and files they are all in with how many lines each holds, or, where one path not found or reaching no match is all that was asked from, those of the nearest folder around it with one; the query is a ripgrep regular expression: to match a literal, escape each metacharacter with a backslash, as `'a\(b'` matches `a(b` |
| A name you half remember, in another notation or a letter off | `variance ask grep --query <name> --from <path>` | Any line, not only a declaration, that holds the name with case and punctuation aside, or one letter off in a word of five letters or more, under a first line that says so; a plain name (letters, digits, `_`, `-`, spaces) is read so only [where no line holds it as written](agent-workspace-api.md#a-name-you-half-remember), and a pattern always as written |
| An exact string in a committed tree | `git grep -n <text> <tree>` | Committed files containing that text |
| Files from a stack trace, a ticket or a search | `variance ask orient --files <path>[:<line>][,...]` | What each file declares at its top level, with lines and a class's members, each file's package, the names crossing its package boundary, external packages requested along its local imports, the recorded tests that ran each file, the functions in other files that call into it and those it calls, and the package flows those tests take through it; a line names the declarations it is in, whether or not a test ran it, and narrows the calls to the function it is in |
| Words for a declared name you do not hold | `variance ask search --query <words>` | Candidate declared names, each word matched by a whole term of the name, its start, or the term one letter off; where no name writes the words as asked, the names and files holding most of them lead; installed packages whose names hold the words or that describe them; not every match |
| Words plus a file or directory | Add `--from <path>` or `--to <path>` | Matching names inside the related module area |
| An exact exported name, or several | `variance ask symbol --name <name>[,...]` | Its declaration, signature, documentation, the members of an interface, type alias or class, and consumers; for a name only a member declares, each container and its `file:line`, pointing to `uses` |
| A name whose examples you need | `variance ask uses --name <name> --from <path>` | Which props or arguments its callers write, and how many files write each; then exact import sites, inside the declaring package and from other packages apart, ordered near the path, each with the lines that use it, the lines of the declaring file that use it, then the interface or class members by that name, the lines that use each through a value whose type they write, the classes that implement each, and the declaration to ask its language's find-references and go-to-implementation about for the rest |
| Several facts about the file you want | `variance ask discover --from <path> --imports <module#name> --declares <regex>` | The files every fact holds for, each fact checked against every file rather than its nearest fifty, with the line behind each fact |
| Two questions you could ask alone, and want where they agree | `variance ask intersection '<question>' '<question>'` | The files every question answers, each question read whole rather than its first fifty, with the lines that put each file in each |
| A description of a captured UI state | `variance ask locate --query <words>` | Subject ids and the observed fields that matched |

A **package flow** is the ordered list of packages a recorded test passes
through: the package its test file sits in, then each package its calls reach,
in the order they reach it. Tests that pass through the same packages in the
same order share one flow, so the few most taken flows through a file's package
show how that package is reached under test.

[Inspect the workspace public API](agent-workspace-api.md) is the source
orientation how-to and contract. [Find the subject you mean](locate.md) is the
subject orientation how-to. [How search finds a subject](lexicon.md) explains
the observed vocabulary behind that answer.

## Start from the map

When you hold no file and no word yet, ask for the map:

```bash
variance ask orient
variance ask orient --area 2
```

The first page puts every package into a few areas: each `package.json`,
called by its folder where it gives no `name`, and each Maven `pom.xml` that states an
`artifactId` of its own and builds code, so not an aggregator's or a parent's. It
leaves out a manifest under a directory the [source index](source-index.md) skips, such
as `node_modules` or `dist`, a nested `package.json` with no name, scripts,
dependencies or workspaces, and a root package that holds no source, declares
workspaces, or has no package nested in it. A package joins the packages that sit in the same
directory, share words in their names, and import each other. An area of more
than twelve packages is split again, into at most twelve areas of at least
three packages, none starting larger than a third of it. A package no area
takes joins the area holding a third or more of its connections, or is listed
after the rows, so every package on the map is on some page. An area page lists smaller
areas until an area is a short list of packages. Each row gives:

- how many packages and source files the area has;
- its [dependency layers](boundaries.md), where layer 1 imports no other
  package and each layer above imports only from the layers below it;
- its front, the packages in it that the rest of the repository imports most,
  with their share of those imports;
- the other areas it imports from, with their share of its imports.

`variance index` builds the map when it publishes the
[source index](source-index.md) and keeps
it beside the index, so asking for a page reads one file. When the index
changes and the map was built from an earlier one, the page prints that. With no
map, the answer names `variance index`, or prints why `variance index` built
none, instead of printing an empty map.

With a file in hand, `orient --files` also walks its indexed local imports and
names the external packages those files request. Each package has importing
files and lines. A manifest declaration is shown beside the imports, not
counted as one: a root manifest may declare packages for many parts of a
monorepo, while only the imports along this path say which ones this code uses.
Names declared locally without import evidence along the path are listed
separately. An unread file or a changed index is named, so an incomplete path
does not read as a path with no dependencies.

`variance index` also refreshes a separate catalogue of installed third-party
APIs. It reads every direct dependency available to a workspace, including a
package that workspace has not imported. The source index adds observed
external requests; the manifest alone cannot prove use. The resolver selects
the installed runtime and declaration provider for each public entrypoint.
The catalogue keeps names, signatures and JSDoc in `dependency-lexicon.bin`
beside the source index, and the import requests each source file writes in
`dependency-lexicon.sites.bin`. An edit adds the requests of the files it changed
to the second file. The catalogue is made again only when a workspace's name or
declared dependencies, an installed package or a specifier no source file
imported before changes, and then it keeps the declaration readings whose files
are unchanged. A manifest edit that changes neither, such as a description, a
version or a dependency's range, resolves nothing again, unless the resolver or
an entry read that manifest: an installed package's own manifest, or one any
failed resolution looked in, a dependency's, one of its subpaths' or an imported
specifier's, is read again when it is edited, since a `tsconfig` path can map
any of them into a workspace. `ask search`
uses this catalogue alongside local names and the test cases the last run
recorded; `--from` and `--to` constrain which
workspace's available packages it shows. `orient --files` keeps the dependency
graph concise. Ask for a name when its third-party API detail matters.
[Use the packages your project already installed](tech-stack.md) covers the
questions about third-party packages: what a file can use, which package does
a job, and the agent skills a package ships.

## Ask the record, or produce a new one

A source question answers from the workspace generation `variance index` last
published, at any age. It reads no Git status, scans nothing and writes no
index, so after you edit, run `variance index`, then ask:

```bash
variance index
variance ask search --query createStore --from src/checkout/
```

Every answer prints when its workspace generation was produced and that it
may miss later changes. If no generation exists, the question
refuses in one line that names `variance index`. [The source index](source-index.md)
explains production, incremental reuse and CI caching.

Subject orientation reads the report a completed run already produced. Its
[lexicon](lexicon.md) records the words observed per subject and builds its
inverted index when first asked. It does not scan the checkout to answer the
question.

## Other work on orienting an agent

Each of these answers the question an agent asks first, *where do I read*, and
each gives a different part of that answer to a model:

| Work | What the agent gets | What decides it |
| --- | --- | --- |
| [Aider's repository map](https://aider.chat/docs/repomap.html) | Definitions and signatures from across the repository, ranked on a graph of which files reference which, cut to a token budget and sent with every request | A parser and a graph ranking |
| [SWE-grep](https://cognition.com/blog/swe-grep), Cognition's Fast Context | Files and line ranges | A small model trained to run `grep`, `glob` and file reads in parallel |
| [Windsurf Codemaps](https://cognition.com/blog/codemaps) | A tree of files and functions for one question, with an explanation of how they connect | An agent that explores the repository and writes the map; each map is a snapshot |

Cognition measured its agents spending more than 60% of their first turn on
retrieving context. For SWE-grep it chose files and line ranges over a summary,
because a summary from the fast model can be wrong and mislead the model that
does the work.

`ask` gives the same kind of output as SWE-grep: declarations, import sites and
paths, never an explanation. What decides them is the parser and the module
graph, not a model, so the same question gets the same answer until the code
changes. The model that asks supplies the words. None of the three reads which
tests ran which code; that is the [execution record](execution-record.md).

## Know where the answer stops

The source graph records module imports, re-exports, literal dynamic imports,
type imports and asset edges. It is not a function-call graph. `uses` reports
where a name is imported, or read off a namespace or an `import()`, not where
code called it at runtime. A member of an interface, a type literal or a class
is never imported. `symbol` names each container that declares the name as a
member, with the member's `file:line`, after any other declaration of it, and
`Tree.has` asks for the member `has` of `Tree` alone. `uses` names its declarations after any imports, the lines
that use each one through a value whose type they write, and the declaration
to ask its language's find-references about for the uses a type checker has
to infer. Members are read from JavaScript and TypeScript files and Java
top-level and member types, and the lines that use them from JavaScript, TypeScript and
Java files. When the workspace holds files of another language, or Java
files, whose local and anonymous classes are not read, both answers end by naming them, and
their language server finds those members.

No graph database service is required. The workspace generation stores a
compact graph with dependencies and dependents both materialized. The useful
property is the relation and the bounded traversal; the storage engine is an
implementation choice.

Orientation narrows what to open. Read the named files before changing them,
and use runtime, test or review evidence for claims about behaviour.
