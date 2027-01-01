# Source scan reference

The **source scan** records where a file's imports lead without executing the
checkout. If a package maps `#dep` to `runtime/impl.js` and TypeScript maps
it to `types/boundary.d.ts`, `import '#dep'` reaches the implementation and
`import type { T } from '#dep'` reaches the declaration. When a package lookup misses, a [root path
mapping](#resolution) can supply the implementation. A package in the same
repository is found through its [workspace member list](#workspace-packages).

Use the [file records](#file-records) to inspect a missing dependency or
component. [Test selection](selecting.md) uses these records alongside
[coverage data](execution-record.md) showing which code each test ran.

## Install and call

```bash
npm install --save-dev @variance-authority/sense @variance-authority/core
```

`updateSourceIndex` brings the checkout's [source index](source-index.md) up to
date, `readPublishedSources` returns its records, and `sourcesWithin` keeps what
your directories hold and reach. `relationsOfFiles` and `affectedBy` from
`@variance-authority/core` turn them into an answer about one change.

```ts
import { affectedBy, relationsOfFiles } from '@variance-authority/core/relate';
import {
  readPublishedSources,
  sourcesWithin,
  updateSourceIndex,
} from '@variance-authority/sense/published';

const root = process.cwd();
const update = await updateSourceIndex(root);
if (update.refused !== undefined) throw new Error(update.refused);
const records = sourcesWithin((await readPublishedSources(update.path)).records, root, ['src']);
// records[0] ->
// {
//   file: 'src/components/Button.tsx',
//   digest: 'git:9f2c…',
//   edges: [{ to: 'src/tokens.css', kind: 'asset' }, …],
//   declares: ['Button'],
// }

const affected = affectedBy(relationsOfFiles(records), ['src/tokens.css']);

affected.files;      // files the change can reach, the changed file included
affected.components; // component names declared in any of them
affected.missing;    // changed paths the graph does not hold
```

`readPublishedSources(path)` returns the published sources; their `records` are `readonly FileRecord[]`.
`readModule(file, contents)` is exported from `@variance-authority/sense/read`
when you already have a module's source text: it reads requests and names
without resolving anything or opening the checkout.

## Lookup map

| Need | Contract |
|---|---|
| Read a checkout | [`updateSourceIndex`](#scan-inputs) |
| Check whether a file extension is read | [Extensions](#extensions) |
| Reach a workspace package's source instead of its `dist` | [Workspace packages](#workspace-packages) |
| Resolve a `@/…` alias | [Resolution](#resolution) |
| Read source text an editor, VFS or build already has | [`readModule`](#install-and-call) |
| Interpret one returned file | [`FileRecord`](#file-records) |
| Distinguish a missing package from an incomplete edge list | [Unresolved and unknown](#unresolved-and-unknown) |
| Ask which edge kinds a runtime walk follows | [Graph handoff](#graph-handoff) |
| Reuse work safely across scans | [Content and resolution reuse](#content-and-resolution-reuse) |
| Inspect the persisted columns | [Source index format](source-index.md) |
| Inspect keys, lookups and asymptotic costs | [Source index structures](source-structures.md) |

## Scan inputs

`updateSourceIndex(root, options)` reads the checkout into the index; its
options say what is read and where it is stored:

| Option | Default | Contract |
|---|---|---|
| `root` | required argument | Repository root. Every path in the index is relative to its real path. |
| `dirs` | the whole checkout | Directories from which traversal starts. They are seeds, not a traversal boundary. |
| `index` | `sourceIndexPath(root)` | Where the index is stored. |
| `packs` | `true` | `false` reads each file's bytes from the working tree; Git still lists the tree. |
| `progress` | absent | Told each step as it starts and ends. |

By default, runtime imports follow files and package manifests first. The
checkout's root `tsconfig.json` can supply a missing package target through
an explicit [path mapping](#resolution). A file larger than one mebibyte is not parsed.

`sourcesWithin(records, root, dirs)` narrows a whole-checkout read to what
`dirs` hold and reach, the same walk an index seeded from `dirs` makes, so one
index answers every scope.

The scan needs a readable checkout and the native addon. In a Git checkout it
needs no install: a bare import of a package in the same repository reaches
that package through the workspace's member list, as
[Workspace packages](#workspace-packages) says.

### Extensions

The scan opens three sets of extensions and no others. Everything else on disk is
a file it can point at but never reads:

| Set | Extensions | Read for its own requests |
|---|---|---|
| Module dialects | `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs` | Yes |
| Stylesheets | `.css`, `.scss`, `.sass`, `.less` | Yes |
| Single-file components | `.vue`, `.svelte` | Yes, in their script and style blocks |
| Everything else | `.astro`, `.mdx`, `.json`, `.md`, `.html`, images, fonts | No |

A file under `dirs` with one of the first three sets gets a record. A file with
any other extension gets none, so a walk starts from it only when a file with a
record names it.

In a `.vue` or `.svelte` file the scan reads every `<script>` block as the
language its `lang` names, and every `<style>` block as a stylesheet. In a
`.vue` file, either block may take its text from another file with `src`, which
records an edge to that file. Lines are counted in the whole file, not in the
block. The markup is not read, nor is the `src` of a `<template>`. So a component
used without an import in a script, as an auto-import plugin allows, records no
edge, and neither does an `import()` written in the markup: a change to either
does not reach the file that uses it.

The `default` export a compiler gives a Svelte component, or a Vue one with
`<script setup>`, is written in no script, so `variance ask uses --name Card`
does not find `Card.svelte`. Look for the imports of the file instead:
`variance ask grep --query Card.svelte --from src`.

Such a file can still be an edge target. The edge kind follows the target, not
the syntax that imports it, so `import './Page.astro'`, `import './icon.svg'` and
`import data from './data.json'` each record an `asset` edge to a repository
path. Editing that path marks its importers; nothing continues from the far
side, because there is no record there to continue from.

An Angular component's own template and stylesheets are edge targets too. In a
class decorated with the `Component` imported by name from `@angular/core`, or
under an alias, each string in `templateUrl`, `styleUrl` and `styleUrls` is a request from the
component's file, whether or not it opens with `./`, and records the edge an
`import` of that path would. An edit to the template or the stylesheet reaches
the component and the tests that import it. A URL is not a file here. A value
that is not a string, a computed key, and options passed as a variable or a
spread are counted in the file's `unknown`
sentence and not guessed. What the template itself
uses is not read. A name the build produces from another file, such as a
`button.css` compiled from `button.scss`, is no file here. It goes to
[`unresolved`](#unresolved-and-unknown) and, as any relative path does, into the
`unknown` sentence.

`.json` is also tried during extensionless resolution, after every module and
stylesheet extension: `./config` finds `src/config.json` when nothing else
answers, and records the same `asset` edge.

Declaration files can answer a type-only request. TypeScript recognizes
`.d.ts`, `.d.mts`, `.d.cts` and declarations for arbitrary extensions such as
`button.d.css.ts`. If `context.d.ts` is the only target,
`import type { Context } from './context'` records a `type` edge to it.
`import './context'` has no runtime
file edge. Every request written inside a declaration file is itself type-only,
including a re-export written without the `type` keyword.

## Requests, bindings and published names

A **request** gives the specifier as written and the kind of dependency to
resolve. A **binding** gives one name the file imports or re-exports, its alias
and whether it is type-only. One statement can ask for two different files.

```ts
import { Card, type Props } from './ui';
```

The `imports` request binds `Card` at the runtime target of `./ui`. A `type`
request for `./ui` binds `Props` at the target the importing file's TypeScript
project selects. Re-exports group names the same way, so a barrel that
re-exports fifty values from one module makes one runtime request.

With only inline type names, an import or re-export can still load the module
under `verbatimModuleSyntax`. Its runtime request binds no names. A statement
written `import type` or `export type` makes only the `type` request.

Module reading covers static imports, re-exports, literal dynamic imports and
literal `require()` calls. It also keeps published names. `export * from './ui'`
has a known file request but an open-ended export set, so its export row has no
exported name; absent is not interpreted as an empty set.

The module record supplies these facts without making the full syntax tree part
of the retained result. Stylesheets use a conservative text reading instead:
`@import`, `@use`, `@forward`, `url()` and CSS Modules `composes … from`
become whole-file asset requests. A request found inside a CSS comment may
over-include. That costs work; missing a real request could skip work, so the
reading errs towards over-including.

The request set is explicitly incomplete when the parser reports an error, a
dynamic import is not a literal, or a `require()` target cannot be read as a
literal. The returned reading names the reason rather than presenting a
partial list as complete.

## Resolution

Reading answers *what was requested*. Resolution answers *which repository file
could satisfy it*. Keeping those questions separate makes the first answer
portable and keeps resolution settings from changing what counts as an import.

Three resolution modes keep unlike requests apart:

| Mode | Contract |
|---|---|
| Module | JavaScript and TypeScript modules, including `.js` to TypeScript rewriting for `nodenext` source. |
| Style | Stylesheet extensions only, so a stylesheet request cannot resolve to a module. |
| Exact | No extension rewriting, used when accepting a rewritten target would hide a mismatch. |

Sass partials are tried as a second spelling. With `typescript.tsconfig` set
to `"auto"`, the default, a runtime import keeps the file or installed package
it resolves to. If a package request has no target, the scan retries with the
`customConditions` from the checkout's root `tsconfig.json`, including those
inherited through `extends`. If the package still has no target, the scan tries
a matching `paths` entry from that same root project and records the mapped
file as its inferred runtime target. A package that explicitly blocks the
subpath keeps it blocked. Type imports and requests inside declarations use
the project that owns the importing file.

For example, this root `tsconfig.json` maps `@/` to `src/`.

```json
{ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } } }
```

When the package lookup misses, `import { Button } from '@/components/Button'`
reaches `src/components/Button.tsx`. Automatic lookup requires a matching
`paths` entry. If your harness gives another project's mappings priority, set
`typescript.tsconfig` to that project, such as `tsconfig.app.json`. The named
project and its references supply `paths`, `baseUrl` and `customConditions`.
Setting `typescript.tsconfig` to `false` disables project mappings and custom
conditions for both kinds of import.

An alias declared only in a bundler's configuration, such as webpack's or
Vite's `resolve.alias`, is not read. Its specifier — `~/lib/api`,
`helpers/format` — is spelled like a package name, so it stays under
`unresolved` as a package request and the importing file is not marked unknown:
an edit to the aliased file does not reach that importer, and nothing says so.

Every accepted target is canonicalized to the spelling on disk. A case-only
match is rejected on a case-insensitive filesystem, preventing a graph that
names a path no case-sensitive checkout contains.

### Traversal and repository boundaries

`source.dirs` identifies where the scan starts. It does not fence the graph. A
file under `src/` that imports `../design/button.css` brings that stylesheet into
the result, and the stylesheet's own requests continue the walk. Directories the
scan declines are fixed: `node_modules`, `dist`, `tsDist`, `build`, `coverage`,
`storybook-static`, `.git`, `.next`, and `.turbo`. Git can overrule the name
`build` and no other: a file Git lists under a `build/` directory is source, so
the scan reads it and your imports of it become edges. A `build/` your
`.gitignore` covers stays declined, and the rest stay declined whatever Git
tracks.

Traversal stops at the repository edge. Builtins, installed dependencies, and
paths above `root` cannot be named by a diff in this repository, so they do not
become file edges.

### Workspace packages

A bare request for a package in the same repository resolves to the directory
the workspace's member list names for it — `workspaces` in the root
`package.json`, or `pnpm-workspace.yaml` — whether or not an install linked it
into `node_modules`, and the package's own manifest decides which file it lands
on. In a Git checkout the scan consults workspace member lists from nearest
to farthest, including a workspace that is itself a member of another. Outside
a Git checkout, the request resolves through the link an install leaves.
When that file is built output, the
package's `tsconfig` decides which source file it is. A target under `outDir` is
read as the file under `rootDir` that TypeScript emits it from:

```json
{ "name": "@scope/ui", "exports": { ".": { "default": "./dist/index.js" } } }
```

```json
{ "compilerOptions": { "rootDir": "./src", "outDir": "./dist" } }
```

`import { Button } from '@scope/ui'` records `imports → packages/ui/src/index.ts`,
and the walk continues through that package's files like any other. The answer
is the same whether `dist/` exists or not, so you do not build before a scan. A
file a build left behind after its source was deleted is not a target, and its
specifier stays under `unresolved`. For type lookup, an emitted declaration
such as `dist/index.d.ts` can also point back to `src/index.ts`. A runtime
import needs an implementation target even when that source file exists.

The scan reads this from every `tsconfig*.json` in a package directory, with the
values `tsc` would use: `extends` is followed, in a Git checkout only to a config Git lists or a path outside ASCII, which the disk answers, a relative path is relative to the
config that writes it, and `${configDir}` is expanded. `tsconfig.json` is read
first and the rest in name order. When several configs write into one
`outDir`, each `rootDir` is tried in that order and the first that holds the
source answers, so a `tsconfig.json` that sets `rootDir: "."` for the editor
and a `tsconfig.build.json` that narrows it to `src` read together.

The scan needs both `outDir` and `rootDir`. Without `rootDir`, TypeScript 5 and
TypeScript 6 compute different source trees for the same `outDir`, so the scan
does not choose one. A config that sets `noEmit` writes nothing, so it is
skipped: a package that type-checks with `tsconfig.json` and builds with
`tsconfig.build.json` is read through the second. A config that sets
`emitDeclarationOnly` writes declarations and no code, so its `.d.ts` files map
for type lookup. The scan reads any code a bundler wrote beside them as it is.
It takes the tree's layout from Git, so a config Git ignores is not read. A
package under `node_modules` is never read this way, because its source is not
in your repository.

The excluded directories apply to resolved targets as well as to traversal, and
to the files an `import.meta.glob` is given, so
built output the scan cannot map to a source produces no edge when it sits under
one of them, such as `dist/`, or a `build/` Git does not track. That covers a
package whose bundler writes the code while its `tsconfig` sets `noEmit` or
`emitDeclarationOnly`, a `tsconfig` with no `rootDir`, and a file under `outDir`
that TypeScript does not emit, such as a stylesheet a build step copies. The
importing record keeps the specifier under `unresolved` and has no `unknown`
reason, because a bare specifier normally names a dependency rather than
repository source. An edit to that package's own `src/Button.tsx` then reaches
nothing in the consuming package. Output the scan cannot map under a directory
it does not exclude, such as `lib/`, or under a `build/` Git tracks, is a target
like any other file: the edge lands on the build, and the walk continues through
it rather than through the source.

Four arrangements give that edge back, and one is enough.

**A `tsconfig` that names both directories**, as above, in a config that emits
code. It needs nothing from the package manifest.

**A `source` export condition.** The default conditions include `source`,
`import`, `require` and `default`. The manifest can put `source` first:

```json
{
  "name": "@scope/ui",
  "exports": { ".": { "source": "./src/index.ts", "default": "./dist/index.js" } }
}
```

The same request now records `imports → packages/ui/src/index.ts`, and the walk
continues through that package's files like any other.

**A top-level `source` field**, for a package with no `exports`. The main fields
are read as `source`, `module`, `main`.

**A project with a `paths` mapping** can give source priority over a package's
`dist` target. If your harness uses this mapping, name the project in
[`typescript.tsconfig`](#resolution), including when it is the root `tsconfig.json`.
For example, a workspace can map its package names to source directories.

```json
{ "compilerOptions": { "baseUrl": ".", "paths": { "@scope/*": ["packages/*/src"] } } }
```

In automatic mode the same mapping in the checkout's root `tsconfig.json` can
supply the source file when the package lookup itself misses.

When none of the four is available—a vendored package, or a manifest you do not
own—the relationship stays outside the scan, and a workspace tool supplies it at
project granularity. `source.changes` in the CLI configuration queries `nx` or
`turbo` which projects a diff affects and treats every file under each named
project as changed input:

```json
{ "source": { "changes": { "tool": "turbo", "task": "build" } } }
```

That widens by whole package rather than by file, and it is the only one that
leaves the package and the aliases as they are.
[`selecting.md`](selecting.md#what-nx-and-turbo-compute-that-a-scan-cannot) owns
how those seeds affect a run.

## File records

Records are sorted by repository-relative path in code-unit order, so one tree
produces byte-stable graph input across machines.

| Field | Meaning |
|---|---|
| `file` | Repository-relative path and record key. |
| `digest` | Content digest when one is available. |
| `edges` | Resolved outgoing targets with their edge kinds, deduplicated and sorted. |
| `declares` | [Component names](#component-declarations) declared by this file. Test, spec, story and declaration files are not component declarations. |
| `unresolved` | Specifiers that produced no repository file, preserved as written, except that a path an Angular component or a `/// <depends>` names without `./` is given one. |
| `unknown` | Sentence explaining why outgoing edges could not be enumerated completely. |

An unreadable file still receives a record, with the edges that could be read
and an `unknown` sentence naming what could not. The walk uses the edges; the
edge behind the sentence is the [execution record](execution-record.md)'s to
answer, since a module that loads under a test is recorded however it was
named. A file above the one-mebibyte cap behaves the same way and prints
both its size and the cap.

### Component declarations

**The scan recognises React components only.** It reads no other framework's
component model, so on a Vue, Svelte, Angular or Solid codebase `declares` is
empty, no `declared-in` edge exists, and `affected.components` comes back empty.
File-level reach is unaffected: you still get which files a change can reach.

A component is one the source spells as a `function`, `const`, `let` or `class`
declaration whose name begins with an uppercase letter, exported or not. Those
names are what `declares` lists, and what a `declared-in` edge points from.
Recognition reads the declaration line, not the value behind it, so these are
all named:

```tsx
export const Row = memo(Inner);
export const Card = forwardRef(Inner);
export const Panel = styled.div`color: red`;
export const Field = withTheme(Inner);
```

What is missed is a component that never gets a capitalised name at its
declaration:

```tsx
export default memo(function Row() {});     // no name on the line
export default forwardRef(Inner);           // no name on the line
export { Inner as Row } from './inner';     // renamed by a re-export
Widget.Row = Inner;                         // assigned after the fact
```

A missed component leaves a report naming the component without a file, which
is what the report showed before the index existed. The error runs the other way
too: any capitalised `const` counts, including one whose value is a hook, a
schema or a constant, and including one declared inside another function. A
false positive can only surface for an identifier something else already named.

### Unresolved and unknown

An unresolved request is not always a hole in the same boundary:

| Request | Record | Consequence |
|---|---|---|
| Relative, such as `./button` | Added to `unresolved` and to the `unknown` reason | It names repository source that could not be identified, so the edge list is incomplete. |
| Bare, such as `react` or `@scope/ui` | Added to `unresolved` only | It normally names a dependency outside this repository; the file's repository edge list remains usable. |
| Builtin, `data:` URL, or an external URL | No repository edge | No repository file can answer it. |

A relative request names repository source, so the file's reason records that an
edge is missing, and which one. A bare request normally names a dependency, and
recording it as a missing repository edge would put every uninstalled optional
dependency in that list.

## Graph handoff

`relationsOfFiles` turns file records into a bidirectional graph. The
edge convention is always `A → B` means **A depends on B**. A component
points to the file declaring it, and one walk against the arrows from a changed
file reaches importers and components together.

| Edge kind | Relationship |
|---|---|
| `imports` | Value import. |
| `reexports` | Import that also republishes. |
| `dynamic` | Literal `import()`, or an `import.meta.glob` written relative to its module, to each file below the directory its pattern names whose name ends as the pattern does. With `eager: true` those edges are `imports`. |
| `type` | Type-only request, erased before runtime. |
| `asset` | Stylesheet request, font, image, JSON, or another target the scan does not open. |
| `declared-in` | Component to the file declaring it. |
| `depends-on` | Package to a package its install resolved beneath it. |
| `depends` | Module to a file it names in `/// <depends path="…" />`: a file it reads without importing it. |

A reach walks every edge kind, `type` included, unless you pass `through`: a
type-only import is still a dependency, and a changed type can break the file
that imports it. Test selection asks what a run loads, so it passes
`RUNTIME_EDGES`, every kind except `type`: a type-only dependency runs no test
and paints no pixel. A closure digest uses `CLOSURE_EDGES`, which also leaves
out `depends-on`, because a package node is a name, not content that a hash
could show changing. Any other set you pass is walked exactly.
`relationsOfFiles`, `affectedBy`,
`RUNTIME_EDGES` and `EDGE_KINDS` are all exported from
`@variance-authority/core/relate`.

Files with `unknown` edges are retained as nodes with the edges that were read,
and `affectedBy` walks them like any other. It seeds the changed files and
nothing else. The result distinguishes files and components the change
affects, changed paths missing from the graph, and the breadth-first trail
explaining each arrival. Selection uses these relationships and the execution
record to decide which tests or subjects to run. A subject is a named UI state
you can request again, such as `cart/empty`.

## Content and resolution reuse

Repeated scans avoid work in layers, each keyed by the facts that can safely
answer it.

### Content digests

Git can name tracked and unignored untracked contents without the scan opening
every file. Git's index supplies tracked paths and blob ids; local changes are
compared against the same loaded index to identify paths that need hashing from
disk. Git handles monitors, untracked caches and sparse checkouts, and expands
sparse indexes with `ls-files`. A file edited back to its indexed contents
returns to the indexed digest.

A sparse checkout leaves tracked files out of the working tree, and the commit
still holds them. Such a file is read from the blob Git's index names for it,
or, under a sparse index, from the tree of the directory a sparse index lists
as one entry. The source scan reads it the same way, and its record is the
same whatever number of files a run reads. The package manifests that say which
package owns a file, the resolver, the use lines of `ask uses --consumer`,
`ask grep` and `ask orient`, with the case body it packs, and the journeys
`variance index` walks from a recording read it the same way too. So does the
workspace's member list: a member the cone leaves out is listed from Git's
index, its manifest, the `tsconfig.json` that maps a built entry back to
source, and the source its entrypoints open are read from their blobs, a
wildcard subpath such as `"./*": "./src/*.ts"` opens the files Git's index
lists for it, and `ask packages`, `ask symbol`, `ask uses` and `ask search`
name it as a full checkout of the same commit does.

Checkout writes some blobs other than as committed: through a smudge filter,
a `working-tree-encoding`, `ident`, or a CRLF line ending that `eol`,
`core.autocrlf` or `core.eol` asks for (`core.eol` unset or `native` means
CRLF on Windows), as `git check-attr` reports it from any attributes file Git
applies, committed or untracked. Such a file the cone leaves out is not read, and its record and `ask grep` and `ask orient` say why, since its blob is
not the file a full checkout holds. The same answer decides which files `ask grep`
may read out of Git's objects in place of the disk: a file whose checkout a
filter, an encoding or `ident` rewrites is read from the disk, and every other
file still from its blob. Git is asked once for all the files a question
reads, and not at all in a full checkout where no filter or CRLF line ending
is configured and no attributes file over those files names
`working-tree-encoding`, `ident` or `eol=crlf`.

A symbolic link the cone leaves out is not read either: its blob holds the
path it points to, not a file's text. A git-LFS pointer it leaves out is not
read, and its record, `ask grep` and `ask orient` say it is a pointer. One whose blob is
over the size the scan opens is not read out of Git's objects either, by the
scan, `ask grep` or `ask orient`, and each says so in the scan's words.

A partial clone made with `--filter=blob:none` may hold no blob for a file
outside its cone, and nothing is fetched. The file's record says it is not
held, in its `unknown` and as `notHeld`; `ask grep` and `ask orient` say so of it; and when `ask symbol` or
`ask uses` finds nothing, it names the files that are not held. The journeys
walk goes on without such a file, as without a file the commit never held, and
`variance index` counts the files it did not read and says why the first is not.
A walk that skipped such a file is not kept: the next `variance index` walks
again, so a blob fetched since, or a checkout that now writes the file, places
its callers.

Git object ids start with `git:` and scan-computed digests with `v1:`. They are
different schemes and never compare as though they were interchangeable.
Outside a Git checkout, or when Git cannot answer, the scan reads and hashes
files itself.

### Parse reuse

A parse is keyed by content digest plus the parse settings the filename selects
for those bytes: its extensions select a source dialect or stylesheet reader,
and names such as `.test.ts` change whether declarations count as components.
Resolution is absent from this key. Two files with the same key contain the same
requests, bindings, exports and declarations wherever they sit.

### Record reuse

A resolved record depends on four things:

| Input | Named by |
|---|---|
| File bytes | Content digest. |
| File position | Repository-relative path. |
| Resolution configuration | Digest of the resolver options the caller chose: the requested `tsconfig`, condition names and the size limit. No file's contents. |
| Paths that could have answered this file's requests | The directories a request looked in, answered or not. |

The fourth input counts directories a request looked in even when nothing
answered. A request for `./button` counts the importing directory and a possible
`button` directory while both are empty, because adding a file there turns that
absence into an edge without changing the importing file's bytes.

So: a `tsconfig`, a manifest or a lockfile is a file, and its edit rebuilds its
own record. The code a configuration edit redirects is edited with it — a new
`paths` entry arrives with the files refactored to use it — and those files are
rebuilt as edits. Add or remove a file and only the records that looked in that
directory are rebuilt. A configuration that cannot be read rebuilds nothing
beyond its own record either.

The configured seed directories are not part of either reuse key. They decide
which records a scan requests, not what any one record means, so a narrow scan
can reuse records from a wider one.

Parse and record layers persist together in the source index. The
versioned binary generation, immutable segments and publication rules are
defined in [`source-index.md`](source-index.md). With warm state, edits rebuild
their changed records and path additions rebuild records watching the affected
directories; the scan still visits the graph it returns. Current measured cold,
warm and changed-tree costs are kept in [`performance.md`](performance.md).

## Limits

**The scan is not a build.** It follows syntax and configured resolution. You can layer declared taints over the returned records, but a bundler
plugin that invents or rewrites requests can still create an edge the scan does
not see. A missing relative target is named in the file's `unknown` sentence and
left to the execution record to answer; a missing bare target remains an
unresolved package request. Supply the relationship through supported
configuration, a project-graph seed, or a taint rather than treating a quiet
record as build equivalence.

**A file Git does not list is not a target.** In a Git checkout the scan
resolves against the files Git lists, tracked and untracked, and a path it does
not list is not there, whatever the disk holds. The disk answers only what Git
could not: a file it could not hash, a path through a symbolic link it lists,
and a path outside ASCII. An import of a generated file your `.gitignore`
covers, of a build Git does not list and no `tsconfig` maps, or of a file inside
a submodule yields no edge, whether or not the file was generated. Track the
file outside the directories the scan declines, or map the build to its source.

**Package edges are conditional.** Built output that the package's `tsconfig`
maps to a source file, a `source` export condition, a `source` main field or a
matching root path mapping can keep a workspace edge inside the repository.
Built output that none of them maps does not, and the workspace tool's affected-project answer
supplies that boundary at project granularity. Unmapped output under an
excluded directory, or that Git does not list, produces no edge; a build Git
tracks under a directory the scan does not exclude, such as `lib/`, is where the
edge lands. See [Workspace packages](#workspace-packages).

**Large files become unknown.** The one-mebibyte cap prevents generated
barrels and bundles from consuming a scan's memory budget.

**Templates and bundler-only aliases are not read.**
The markup of a `.vue` or `.svelte` file is skipped, a file in another framework
format such as `.astro` or `.mdx` gets no record, and an
alias only a bundler's configuration declares does not resolve. Each leaves an
edge out of the graph without marking any file unknown, so `variance reach`
leaves out a test that reaches a changed file only through that edge;
[Extensions](#extensions) and [Resolution](#resolution) say what each one costs.

**Components are React's, and only where the source names them.** On another
framework `declares` is empty; on React, a component that never has a
capitalised name at its declaration is missed. See
[Component declarations](#component-declarations).

**Static reach is possibility, not execution.** The graph includes both sides
of a branch. Execution recording supplies which regions a particular test or
subject covered, and [`selecting.md`](selecting.md) defines how the two grounds
combine.

---

**Further:** [`source-index.md`](source-index.md) for the persisted binary
format · [`source-structures.md`](source-structures.md) for keys, lookups and
complexity · [`selecting.md`](selecting.md) for selection behavior ·
[`execution-record.md`](execution-record.md) for observed execution ·
[`packages/sense`](../packages/sense) for the public API.
