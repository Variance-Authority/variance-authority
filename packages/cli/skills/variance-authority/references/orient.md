# Where you are, and what runs here

Run `variance ask` from the checkout you are asking about. With no question
it lists the arguments for each one. Source questions use the index
published by `variance index`. To ask what a test ran, you also need a
recording with the relevant case data. `containment` reads Git history and
`concurrent` checks worktrees and, when a CLI here owns the mainline's host, open
pull or merge requests.
The questions read existing evidence without starting a test run.

| You have | Ask |
|---|---|
| nothing yet, in a repository you do not know | `orient`, then `orient --area <id>` |
| files from a stack trace, a ticket, your editor or a search | `orient --files <path>[:<line>][,...]` |
| one file, and the words of a task | `journey-map --file <path> --query <words>` |
| one test, and the question of what only it runs | `test-composition --file <test> --name <words>` |
| a test file or a folder, and the question of which tests run the same code | `test-composition --file <path>` |
| one test, and the question of whether it does what its name says | `test-claims --file <test> --name <words>` |
| one test, and a text it may have run, such as an error message | `grep --query <pattern> --test <file> --name <words>` |
| a history, and the question of how far its commits reached | `containment`, with `--after` and a date or a span such as `1w` for another window than the last two weeks |
| files you plan to change, or a change in progress, and the question of which other unmerged work touches them | `concurrent` |
| an area you are about to change, and the question of what landed on it lately | `landed --files <path>[:<a>-<b>]`, with `--after` and a date or a span such as `1w` for another window than the last two weeks |
| a place, and the question of what it may import | `stack --from <path>` |
| a suite that is slow, or cases near their limit | `slowest-tests`, scoped with `--from` or `--to`, `--over 3s` for cases that ran at least 3s |
| a suite whose runner retries, and the question of which passes failed first | `retried-tests` |
| tests that declare checks, and the question of which passes skipped theirs | `not-run` |

## `orient`

With no files it prints the code map: every package in a few areas, each row
with its size, its dependency layers, the packages the rest of the repository
imports most from it, and the areas it imports from. The number at the start of
a row is the id `--area` takes.

A package is a directory whose `package.json` has a `name`, or whose Maven
`pom.xml` states an `artifactId` of its own, not its parent's, so each module of
a multi-module Maven build is a package. A `pom.xml` of `pom` packaging, an
aggregator or a parent, builds no code and names none, and neither does an
`artifactId` a property fills in, such as `${name}`: its files belong to the
package above. Where both sit in one directory, the named `package.json` names it.

A root package is on the map beside the packages nested in it when its manifest
has a `name`, it holds source, and it declares no workspaces: no entry in
`workspaces` and none under `packages:` in a `pnpm-workspace.yaml`. A root that
declares workspaces only holds them.

```
$ variance ask orient
# my-app: 71 packages in 8 dependency layers (1 takes nothing), 1.3k source files, 8 areas
1 around playwright-test, case-playwright-additive · 19 pkg, 31 files · layers 1–5 (median 1) · front: playwright-test 100% · uses 3 36%, 5 33%
…
$ variance ask orient --area 1
```

When there is no map, or the index changed after the map was built, the answer
prints that and names `variance index`.

With `--files` it finds nothing itself; use `search`,
`symbol` or `grep` in the [workspace API](workspace-api.md) to find the files.
When every path includes `:<line>`, the answer contains source text within
2,000 tokens by default, as described below. File-only and mixed requests
return the structural map; `--declarations` explicitly requests that map with
every external dependency declaration. Each file is answered in the order you
gave. In a structural map, a `:<line>` after a path is
answered from the source index for every file it parsed, whether or not a case
ran the line. The recording adds the cases: the call journeys narrow to the
function the line is in. The answer prints its own definitions. What you decide
from it:

- **`Lines asked about`** names, for each `:<line>`, the declarations whose
  first and last lines enclose it, outermost first, such as
  `in class Basket > method total (lines 12–14)`; the lines are the innermost
  declaration's. Declarations that share the line are side by side, such as
  `in function a, function b (line 2)`: one is within another only as the parse
  records it, a member on its container and a function in the function it is
  written in. A member counts from the line of its name. `at the top level of
  the module` means no declaration the index records encloses the line, such as
  a blank line between two functions; a function written inside a top-level
  block, such as an `if`, is not recorded. Members are read from JavaScript,
  TypeScript and Java top-level and member types only, so in another language a line in a class or a
  type, or in no declaration, may be in a member, a line in a Java type may be in a member of
  a local or an anonymous class, and the answer says so. `the index holds no
  parse of its declarations` means the line may be in any declaration. A file
  changed since `variance index` parsed it is not answered from that parse, as
  its lines may have moved; `variance index` updates it.
- **`Declared at the top level`** lists each file's own declarations from the
  source index, by line: the kind, the name, and `exported` when an export
  binds it. A class's, an interface's or a type's members follow it, one row
  per line that declares them; members are read from JavaScript and TypeScript files and Java top-level and member types only, and a file in
  another language says what it leaves out. A file shows at most 40 declaration and member
  rows, and one line counts the declarations and member lines it left out; ask
  `symbol --name <name>` for one of those. A name the file only binds, such as
  `const { A } = require('./a')`, takes no row unless an export is known to bind it:
  a `Not listed:` line counts them. `the index kept no exports of it` means an
  export may bind any of the file's names. `the index holds no parse of its
  declarations` means the file may declare anything, not that it declares
  nothing.
- **External dependency declarations** show the first three entries per
  listed dependency, followed by the count of the rest. Run the printed
  `orient --files … --declarations` command for every entry, including
  development declarations. Import sites and request counts are unchanged.
- **`not recorded`** means the recording has no row for the file. It is no
  evidence about whether a test runs it. **`recorded, and no case ran it`** is a
  measurement.
- **`N cases ran it, M of them by importing it`.** The M cases are counted
  because their test file imports the module, which ran while it was
  evaluated. They may never call a function in the file. To get the cases that
  ran one line, ask `variance covering --file <path> --line <n>`
  ([covering](covering.md)).
- **`Journeys`** lists, for each file, the functions that call into it and the
  ones it calls, from the recorded cases walked over the static call graph. Each
  call is labelled with how it is known, and only `observed` means the call site
  ran. `not prepared` means `variance index` must prepare them again from the
  latest recording.
- **`Narrower questions`** are commands. Run them as printed.

With every file given as `<path>:<line>`, and no `--declarations`, the answer
contains the text to read before an edit at each line. The default budget is
2,000 tokens for the whole answer. `--budget <tokens>` overrides that limit;
`--budget=none` removes the output limit and the per-neighbour cap. The same
source is selected in all three cases. In order, it
packs the declaration holding the line, its same-file condition constants,
its `observed` callers and callees, most cases first, and the case whose recorded
journey through the line's function is the smallest. Each comes as
`==> <path>:<start>-<end>` and its lines from the
checkout. A token is estimated as four characters, and the whole answer counts:
headings, notes and names included. A declaration larger than the budget is cut
around the asked line; one whose asked line alone is larger than the budget is
named with what that line costs, to read apart. With a numeric budget, a neighbour takes at most a tenth of the budget, or the
declaration's size when that is larger, and one larger is cut to it. A cut
heading names the lines left out, so a caller cut short may leave out its call
site. `Not packed` names each item that did not fit, with its lines and the
tokens it would cost, and each one given no text, with the reason. A file
changed since `variance index` parsed it gets no text, and neither does a
neighbour's or the case's file changed since the recording, as their lines may
have moved.
Callers and callees past the journeys' own lists are counted in a note, as
the map counts them. Names that find no room are counted on a last line. Several
lines share one budget. Their declarations are packed first, then condition
definitions and recorded neighbours. A range already packed is named as
`packed above` when its packed lines hold a later asked line.

For JavaScript and TypeScript, condition constants are bound by lexical scope,
so parameters and local names shadow module declarations. Constant aliases,
destructuring defaults and computed keys carry their own dependencies. These
are source initializers; runtime values, object mutations and initializer
effects need separate evidence. Imports and other values without a readable
same-file constant remain named as unresolved. After 64 distinct bindings,
the answer counts the stopped bindings and leaves their descendants unknown.
Definitions use the budget remaining after the asked declaration, before the
recorded neighbours' per-item limit applies. Cuts and omissions are named by
the same packing rules. An unavailable condition reader leaves the declaration
available and qualifies the missing continuation. `--budget=none` preserves
these qualifications and the 64-binding traversal bound; it removes output
cuts, not the scope of the source query.

### `orient --roles <folder>`

Each counted file under the folder (`.` for all) has one role. **Production**
is what a root reaches. **Test** is a test by its path. A file a pattern in
`entrypoints` matches is production, even in a folder called `e2e` or `test`,
unless its own name says test (`page.test.tsx`, `playwright-auth.ts`) or a
folder test tools own by name holds it (`__tests__`, `__mocks__`,
`__fixtures__`, `__jest__`, `__stories__`, `.storybook`). **Support** is what tests reach
and no root does. A **loose end** is what neither reaches. A root is declared,
never guessed from a framework: a package manifest's entries (`manifest`), a
pattern in the root config's `entrypoints` (`config`), or, in a package whose
manifest offers nothing, the files its own code never imports outside the
directories `entrypoints` names (`graph`). A root from a manifest or the graph
is called by its package, and a package whose `package.json` gives no name by
its folder, `./apps/web`, or `.` at the checkout's root. A root with no name
that lists workspaces is no package, so files outside its members are not counted. The answer counts the roles, names
the roots that reach the folder, and lists up to 30 loose ends, each with its
folder and the files that import it. Settle a loose end by declaring its root
in `entrypoints`, such as `"site": ["app/**/page.tsx"]` for an application's
pages, or by deleting it. Declaring a directory also stops its computed roots,
so a dead file under it then shows as a loose end; a pattern that starts at no
file, matching none or only tests, is named among the roots. With `--files`, each file's role and roots follow the
counts. Roles are kept only for a checkout git lists.

In a package whose own manifest depends on `next` or `vinext`, the answer also
names each route read from the Next.js file convention, App Router and Pages
Router: its address with dynamic segments as the folders spell them
(`/search/[collection]`), whether it is a page or a handler, the parallel slot
it fills, whether it intercepts, and the layouts that wrap it, outermost first.
Up to 30 are listed and the rest counted. With `--files`, a page or a handler
names its own route and a layout names the pages under it. A page or handler
whose path does not follow the convention is listed as not read. A page in a
folder called `test` or `e2e` is named, and a file whose own name says it is a
test (`page.test.tsx`) is not. Where
`entrypoints` covers a page, only one it makes production is a route. A page the
package's manifest does not start from, as beside a `"main": "server.js"`, can
be a loose end and a route at once: the answer marks it `loaded for a route` and
asks for it in `entrypoints` before anything is deleted.

The address is what the folders say, so a rewrite or middleware that changes it
is not seen. `pageExtensions` is not read: under it a page may be missing, or a
helper in `pages/` named as a page. Files such as `sitemap.ts` or an icon are not
read. `"conventions": { "next": false }` in the root
`variance.config.json` turns the convention off.

A route declared in code is read from the code, in a package whose own manifest
depends on the router, and is said with the `file:line` that declares it.

- **React Router** (`react-router`, `react-router-dom`): the list given to
  `createBrowserRouter`, `createHashRouter` or `createMemoryRouter`, written
  there or in a `const` of the same file. A child's path joins its parents', so
  `users/:id` under `/app` is `/app/users/:id`, and an index has its parent's
  address. The page is the component that `Component` or `element` renders, or
  that `lazy` takes from the module it imports. `lazy(() => import('./page'))`
  in the same file is followed too.
- **TanStack Router** (`@tanstack/react-router`): each
  `createFileRoute('/_signed/posts/$id')` given a `component`, whose file is the
  page at `/posts/$id`. A `_layout` or `(group)` segment is not in the address.

A path may be a string or a constant, such as `paths.user.path`, declared in the
same file or in the one file it is imported from. A component is followed
through the files that pass it on to the one that declares it.

A file is named as a page only where the code is in one of these shapes:

- the component is a function or a class, or a call around one that draws in the
  same file, such as `export default memo(Page)`;
- an element renders one component of yours, alone or inside components of
  installed packages, as in `<Suspense><Page /></Suspense>`. Every prop in it but
  `fallback` is a string, a number, a boolean, or a list or an object of those;
- a `createFileRoute` is given a `component`. Its own file is named, also where
  the component is imported.

Everything else is listed under `Not read from a route table` with its line and
the reason. These are the common ones:

- a path built by a call, a spread, `useRoutes`, a TanStack `createRoute`, and
  each child of a path that did not read;
- a guard of your own around a page, a prop such as `component={Page}` or
  `store={store}`, and text or plain elements beside or inside a component;
- a component that loads another file, such as `loadable(() => import('./page'))`,
  or that only renames or wraps an imported one;
- a use of the router that declares routes another way: `<Route>` elements, a
  `createBrowserRouter` passed to another function, or one called through
  `import * as`. Each way has one row for the module, at its first line.

React Router's framework mode, which declares routes in `app/routes.ts`, is not
read, and no row says so.

Where the reason is that an import such as `@/paths` resolved to no file, name
the `tsconfig` that maps it in `typescript.tsconfig` of the root config, then run
`variance index`.

An address is the table's own, without the router's `basename`. `"conventions": {
"react-router": false, "tanstack-router": false }` turns them off.

## `journey-map`

The code around one file, from what the recorded tests ran: how many tests ran
it, which of them your task words keep, the paths through each of its
functions, and the code outside it that most kept tests ran. Pass the words of
the task as `--query`. A test is kept when its file or its name contains one of
them. Without `--query`, every test that ran the file is kept.

## `test-composition`

One test read as the smaller tests inside it. Its footprint is the regions it
entered, less structure: regions more than half the suite entered. A piece is a
smaller test with nine tenths of its footprint inside this one's, a whole a
larger test holding nine tenths of this one's. What no piece entered is listed
region by region: `own` is a module no piece entered, `reached` is a path
through a piece's module that only this test takes. A test with neither runs
nothing a nearer test does not run. Every piece and whole is a candidate,
inferred from what each test ran: a piece runs the same code, which does not
establish that it checks the same thing, so a test with neither may still check
something its pieces do not. It reads execution: a mocked module is entered by
nobody, so a test that mocks its pieces lists none.

With no `--name`, a file of several tests is answered as groups: the tests of
one group ran exactly the same regions. What more than half of the file's tests
ran, those that ran no recorded code aside, is told once, as the shared part, and each group by what it runs beyond it
and what of it the group does not run. A group shares code. Its tests may
differ in input or in what they assert, and the answer compares neither, so
read them before you make a group one parameterised test, and never delete a
test because it is in one. A folder is answered by file, the file with the
largest group first, with the next question to ask when a file has a group of
several. A title the file repeats is numbered, `adds#1`. Long lists are cut and
what is left out is counted; `--name` reads one test of the file.

## `test-claims`

One test beside what its name says, in four parts read from one recording.
`--name` chooses the test as `test-composition` does, and a checkout with
several suites answers once per suite that recorded it.

- `Claims`: its name, then each step and assertion its Eyes journal recorded,
  from its last attempt, with `not.` kept on a negated assertion. A run with
  no Eyes journal is named as not recorded, never as a test with no assertion.
  A journal the page closed on before the test finished says why it stops.
- `Ran`: the functions it entered, a row per file, each by the name the
  record gives it, or by its lines where the record gives none. Functions more than half the suite entered are structure, counted on
  one line.
- `Adds`: the tests that entered the same regions, structure aside, its pieces
  and wholes as `test-composition` defines them, and every region no other test
  entered.
- `Passed by`: each region it did not take inside a function it entered — a
  branch, a case, a loop body, a handler — with the number of other tests that
  take it and the smallest of them, or `no test takes it`.

Each part lists twelve rows and counts the rest; the steps list forty. Every
part is execution: a test that takes a branch runs it, which does not establish
that it checks what the branch does.

## `grep --test`

ripgrep over the files one recorded test entered, in place of a start point
along the imports. A matching line is charged to recorded regions as `covering
--line` charges it, and listed under `Ran` when one of them was entered, or when
none holds it, since it ran as the module loaded. The rest are under `Not
taken`, each with the outermost region holding it that the test did not enter:
the branch or function where it went elsewhere. A file edited since the
recording is read through git's diff against the recorded commit, and a line
written since is listed apart, since no test in the recording ran it. A file the
test entered nothing of is not searched, nor a file no recording instruments, so
a line missing from the answer may still have run there.

## `containment`

How far the commits of a window reached across package boundaries, counted from
`git log` over the first parents of `HEAD`. The window is `--after`, read as
`landed` reads it: a date, or `1d`, `1w`, `1m` back from today, two weeks when
not said. Each line is a count over its own
denominator: the commits that touched one package, the commits that edited a
test in another package, the same among commits that did and did not edit their
own tests, and the commits that edited a test in a test-only tree. A commit with
no parent, from a bot, or with no source in a package is left out, and counted
by reason.
`--format json` holds the same figures, with no field that merges them.

The figures say what commits touched together, not what caused it, and nothing
selects on them. Packages are the ones the workspace lists now that hold source
now, another package is one the commit changed no source in, and a test-only
tree is a package or a top folder holding tests and no source. With none listed
there are no figures.

## `concurrent`

Which other unmerged work touches the files you plan to change, or what the
checkout's change touches: every other git worktree of the repository, committed and uncommitted, and every open
pull request or merge request on the forge of the mainline's remote. Each change is its diff from its merge base with the
mainline `covering --since` measures from — the share's, else the remote's head
branch, the same for the `docs_concurrent` tool `variance serve` mounts — with
untracked files read as additions. Where none is selected it refuses and says how
to name one. A
change that is both a worktree and a pull request is matched by branch for a
pull request from this repository, else by head commit, and each place is read
on its own: the worktree with its uncommitted edits, the pull request on its own
commit. Places that share the same are listed once together; where they differ,
each is listed with what it shares, so work the worktree has undone still counts
for the pull request. For each it names the lines both changed or changed next to each
other, as git's merge conflicts on, in the numbers of this change's merge base;
and apart from them the files both changed. The changes that share nothing are
counted, not listed.

Ask before you edit with `--files <path>[:<first>-<last>],...` — git paths
from the top level, lines as the checkout holds them, `:<line>` for one line.
The named places replace the checkout's diff as the change compared, and each
named line is carried back to the merge base through the checkout's own edits.
A file named without lines is compared by file alone. With nothing named and
nothing changed there is nothing to compare: the answer says so and how to name
files, and reads no other change.

```bash
variance ask concurrent --files <path>:<first>-<last>,<path>
```

Sharing a line is where two changes meet, not a conflict, and sharing nothing
is a finding within what was read. A pull request whose head this clone does not
hold, or a merge request GitLab gives no head for, is compared by its files
only, and says so; such a comparison also says when the files may be cut —
`gh` lists at most 100 for one pull request, and GitLab may list fewer paths
than a merge request changes — or were listed against another branch than the
mainline. Without a merge base, or with an index git cannot read, a worktree is
named as not read.

The forge is read through its own CLI, which holds the login; variance stores
no token and adds no setting. Only the proposals of the remote the mainline
tracks are read: the remote the share names, else `origin`, which
`docs_concurrent` always uses. Its host is that of its fetch URL, or of its push
URL when it fetches from this machine, without case and with an HTTPS port kept.
`gh` is asked first. It owns the host when it stores a token for it, or when
the host is its own (`GH_HOST` when set, else github.com) and it holds a token
there, as `GH_TOKEN` gives one; it lists up to 200 open pull requests, and
`GH_REPO` does not change the repository read. Otherwise `glab` owns the host
when it names it as its own (`GITLAB_HOST` when set, as a host or a URL, else
its configured host, else gitlab.com) or stores a token for that host itself —
its config's root token never counts. It lists up to 100 open merge requests,
named `!<n>`, in one GraphQL query that asks only for each one's number,
branches, head and paths. `glab` reads the host it names as its own without a
login, so a public project there is read anonymously.

The credential sent follows which host it is. On the CLI's own host it lists
with its environment, so a token there — `GH_TOKEN`, or `GITLAB_TOKEN` for the
host `GITLAB_HOST` names — is sent even when it also stores a login, as the CLI
itself prefers. On any other host, owned by a token it stores for that host, it
lists with its token variables left out, so it sends that token and never one
the environment holds for another host — `GH_ENTERPRISE_TOKEN` or
`GITLAB_TOKEN` included.

When the CLI that owns the host fails, the worktrees still answer and its
proposals are named as not read, with its exit and the first line it wrote to
stderr, or that it timed out after 30 s. When no CLI here reads the host — each
is not installed or stores no login for it — the answer names the host and says
its open proposals are not read, with each CLI's reason; nothing failed. When
the mainline's remote fetches from and pushes to a repository on this machine —
a path, a Windows drive path or a `file://` URL — no CLI is asked: there are no
open proposals to read. When this clone has no remote by that name, or no host
can be read from its URL, as with a remote helper's `<transport>::<address>`,
no CLI is asked either, and the open proposals are named as not read.
Nothing is written: no index is refreshed, and no pull request's title or body
is read.

## `landed`

What landed on an area over a window: some files or folders — a package is its
folder — or the lines of one file (`--files <path>:<a>-<b>`).
The window is `--after`, a date or `1d`, `1w`, `1m` back from today, two weeks
when not said. It reads the mainline `concurrent` reads by first parents, so a
merged pull request is one commit and its branch's own commits are not listed.

It names the window, the mainline and the commit it stood at, then the runs of
lines more than one commit of the window changed, with the commits, newest
first; the commits; and the exported names those lines declare, read from the
published source index. Lines are numbered as the checkout holds them: each
commit's lines are carried through what changed since, and a line deleted since
is not counted. A commit that only deleted lines wrote none: it is listed, and
gives no region. Asked about lines, it is listed when the lines it deleted stood
inside them or at their edge.

`variance ask landed` also joins the record `covering --since` reads, suite by
suite. It asks only about the lines the window's commits wrote, inside the
asked lines — not a branch's own commits, nor an edit not committed — and reads
each recorded region they fall in as `covering` reads its reach: reached by a
case, with how many and the first two by name; reached by no case; or not known to be reached, with why.
The record was written at one commit and the change spans many, so the join is
a projection and says so, and the regions written by commits the record's
commit does not hold are listed. That is ancestry alone: a run can record text
before it is committed, so it does not say no case ran them. A suite with no record
says why. The `docs_landed` tool reads no record, and says so.

The answer is `complete`, or `partial` with the reason: a file the window moved
in from another path, whose history before the move is not read; a checkout
that does not hold a commit of the window, whose lines it cannot number surely; a
later commit that rewrote lines beside a commit's own in one hunk, so which line
replaced which is not known; a file git reads as binary, as a commit wrote it
or as the checkout holds it, whose lines git does not place; lines a commit
deleted where a later commit changed the lines around them, so whether they stood inside the asked lines is not known,
and the commit is listed; or a shallow clone. It is evidence and no verdict: nothing is scored, and no test is asked
for. Open proposals on the area are `concurrent`'s.

## `variance layers`: dependencies of entry packages

Use `variance layers` for every repository package, or select exact package
names with repeatable `--package` flags:

```bash
variance layers --package @app/spa
variance layers --package @app/spa --package @app/ssr --package @app/dev-tools
```

The answer includes each selected package and all its transitive repository
dependencies, including shared code outside the entry packages' directories.
Shared dependencies and repeated roots appear once. An unknown or empty name
is refused. Installed packages are excluded.

The heading names the roots and counts packages and dependency layers. A package
with no dependencies is in layer 1; each dependent package is one layer above
its deepest dependency. Packages in a dependency cycle share a layer, and each
cycle is named after the list (`cycles` in JSON). These are dependency layers,
not the recursive areas `orient` groups packages into.
Selecting roots keeps each package's layer number.

The files that import each other in a cycle come last: the cycles that load
first, then those only `import()` closes, then those only type imports close, then
those of an unknown kind, the largest first in each. With `--package` they are the cycles that hold a file of a
listed package. Files in no package are not searched. Read them
before you split a package: files in one cycle cannot go to two packages without
those packages importing each other. A cycle said to be closed only by
`import()` or only by type imports needs one such import to close. A
cycle said to be closed by nothing in particular loads together. `import type`, `export type` and `import('…')` in a type are type
imports; `import { type X }` counts as one that loads. A smaller cycle inside a larger one that a weaker import closes
is named too. Text names 20 files of a cycle and JSON 1000, always with the
whole count, and at most 100 cycles are listed. In JSON they are `fileCycles`:
`total` and `cycles`, each with `closedBy` (`import`, `dynamic`, `type`, or
`unknown` where the index cannot tell),
`count` and `files`. In a checkout git does not list, the map
keeps no imports between files: text says so and JSON leaves `fileCycles` out. `--against` compares cycles
of packages, not of files.

`--root <path>` selects the checkout. `--format text|markdown|json` selects the
output; JSON adds `scope` with roots, package and layer counts, and the
`repository` boundary when roots are given. `--against <index>` compares the
whole repository with a saved base index and cannot be combined with `--package`.
It names first each cycle of packages the change closed or opened, with
the imports added or removed between its packages (`cycles.now` and `cycles.gone` in JSON).

`--without <importer>:<imported>` says what removing an import would do, with
nothing edited: the cycles of packages and files it would open, the layers and
tiers that would move, and how many files the importing package would stop
loading. Each end is a package name or a file's path from the root; a package as
the importer stands for all its files, tests included, and the first line counts
those that hold the import. Repeat the flag to leave out several imports in one
answer. Where the import was in a cycle and part of it would remain, each cycle
left is named with what closes it. An end the
code map does not hold, and an import that is not there, are refused. It takes
neither `--against` nor `--package`, and answers in text or JSON. JSON has the
keys of `--against` plus `without`, `closures`, `packageCyclesLeft`, `fileCycles`
(each cycle with `left`, the cycles its files would still form, and `leftTotal`) and `behaviourChecked`, which is always
`false`: only the imports were read, so run the tests once you make the cut.

`--move <path> --to <package>` says what moving a file to another package would
do, with nothing edited: the package imports that would appear and go, the
cycles of packages it would close or open, and the layers and tiers that would
move. A path is a source file or a folder, from the root; a folder stands for
every source file under it, and a package inside the folder goes along with it and
stays a package. The folder of a package itself moves that package's files and
leaves it empty. Repeat `--move` to move several to the one package.
The answer is the one `--against` gives once the files are moved and every import
of them is rewritten, with two limits. Whether a file is a test or a declared
entry is read from the folder it is in now, since the question names no new one.
And the manifests you will write are not known. The moved files their old package
offered count as offered by the new one, and so does any file that another package
would import after the move, unless only a generated file imports it. A package
that offers none of its files today still offers none. Only closures and tiers
read that.

A path or a package the code map does not hold is refused, and so is a move that
moves nothing. It takes none of `--against`, `--without` and `--package`, and
answers in text or JSON: the keys of `--against` plus `move`, `to`, `files` (how
many change package) and `behaviourChecked`, always `false`. It proposes no other
set of files.

## `stack`

Every third-party package the manifest that owns `--from` lets that place use,
with its role, its version, how the manifest declares it and how often the code
imports it. Ask it before you add a dependency. It reads the dependency lexicon
`variance index` publishes. To find a third-party name by what it does, ask
`search`: it searches the same lexicon.

Under a package that ships agent skills, each skill is a line: its name, the
`SKILL.md` to read, and the first sentence of its description, cut at 160
characters. Read that file
before you write code against the package; nothing is installed or copied for
you. Only `skills/<name>/SKILL.md` beside the package's `package.json` is read,
the layout [TanStack Intent](https://tanstack.com/intent/latest) set for npm. A
skill a package keeps elsewhere and installs with its own command, as
Playwright does for its CLI skills, is not listed. `search` does not list skills.

## `slowest-tests`

The answer opens with the record it read: whose it is, at which commit, and how
long ago its latest run landed. A figure is one reading, not an average, so weigh it by those.

Then the cases closest to their limit, ranked by how much of it they ran, so
4.9 s of 5 s stands above 40 s of 60 s. Each row states the run and the limit
and judges neither: the run spans hooks and every attempt, the limit one
attempt, so a passing case can read 5.3 s of 5 s. A case with no recorded
limit is counted, and a record older than the column says so and lists its cases
by time alone.

Then the test files and test cases that run spent longest in. A file's time is what running it cost: the larger of the duration its
runner reported and its phases summed, so the environment, setup files and
import before its first case count, as Vitest's own file duration does not.
Where the runs named their machines, the files are ranked once per class of
machine, each under the machine it names, and never compared across two.
Nothing is timed here. A file or case
with no reported duration is counted apart and never ranked as fast. `--from`
keeps the tests declared under the paths you give. `--to` keeps the tests that,
in the recording, ran code in those paths, the same reading `variance covering`
makes, not an import walk. A `--to` path the recording has no row for is named
as unrecorded. A path that is in neither the recording nor the checkout is
refused. `--over 3s` keeps the cases that ran at least that long, in both
rankings, leaves the files out and counts what ran faster; `500ms` and `1.5s`
read too.

A listed case whose slowest statement held a millisecond or more carries one
more line:
`slowest statement <file>:<line>, <time>, <share>% of the case`. The time is
that statement's on the real clock, summed over a loop's runs, and never a
hook's. Read that line of the test before the rest of the case. After it,
`; as it ended: load 16.25, RSS 300 MiB, 0 MiB free, 31 nodes added` says what
surrounded the statement as it ended: the machine's 1-minute load average, the
test process's resident memory, the machine's free memory and the nodes it added
to a jsdom or happy-dom page, each named only where it was read. Each is one
reading of a figure that moves on its own: it says whether the machine or the
page was under pressure on that run, not that the test is slow or flaky. Vitest, Jest
and Rstest time a case's statements unless `cadence: false`; a case without times lists on one
line, and says nothing about where its time went.

For the time each visual subject takes, ask `variance ask costs`, which needs
the config.

## `retried-tests`

A runner that retries a case reports its last attempt, so a case that failed and
then passed is a pass in the runner's report. The record keeps every attempt of
a retried case, and the answer lists the cases whose attempts ended differently
in the recorded run. It opens with the record it read: whose it is, at which
commit, and how long ago its latest run landed.

Each case comes with its limit and every attempt: how it ended as the runner
says it and, where the runner says them, how long it ran, the frame inside the
checkout and the message. Start from that frame. Jest and Rstest time no single
attempt, and a limit reads `timedOut` only under Playwright: elsewhere it is
`failed`, told from a failure by its message where the attempt has one. Jest
gives an earlier attempt a message only under `logErrorsBeforeRetry`. `ended unreported` is an attempt whose
worker died first. The retried cases whose attempts all ended the same way are
counted and not listed.

Under its attempts a case is listed with what told them apart, where the record
kept each attempt's reach: a region only the attempts that threw reached, one
only those that passed reached, or one charged to a different test line, then
the `variance story --compare outcome` command that lists them all. An end
with one run, earlier runs over the same code counted, is one run on a side,
and the answer says so: the region is the likely cause, not a proven one.
Runs no region or test-line charge separates say so and name
`VARIANCE_AUTHORITY_STORY=1`, which records the order a comparison needs.

After the attempts come the cases that passed in one run and threw in another
over the same code, from the earlier runs the record keeps of a case run again:
a test run again before any file it reads changed is one. Each names how many runs read each end and
the `variance story --compare outcome` command that compares those runs; run it
next. A case listed by its attempts is not listed again.

The attempts are about one run. Neither list says how often the case fails. A case
the record holds that the answer lacks was not reported as retried in that run;
a case the record does not hold, as every case of a file recorded as a whole,
is unknown. A record that kept no attempts says so: read that as unknown, not
as no retries. `--limit` lists more cases.

## `not-run`

A case that passed says only that nothing it ran failed. A Playwright test
declares the check it is there for with the annotation `variance:check` and runs
it as a step of the same title; the answer names each declared check an attempt
passed without executing, as `expected check <id> did not execute in case <name>`,
with the file and line declaring the case and its project. A case named here
passed without its check: read the branch or the early return
that skipped the step before trusting the pass.

It counts the checks entered and prints the scope the run covered — projects,
`grep`, shard — and a case outside it was not asked about. A step skipped with
`test.step.skip` did not execute. A run stopped before its runner ended it, or
killed outright, names no check, because the attempts it cut short could not
reach theirs. A record that kept no checks says so: read that as unknown, not as
every check executed.
