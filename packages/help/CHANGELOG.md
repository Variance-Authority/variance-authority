# @variance-authority/help

## 0.44.0

### Minor Changes

- b9d235f: `variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file to name instead: the first on the way that declares something, loads a module for itself or is named by its package's `sideEffects`, however many re-exports stand before it. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a listed barrel says when its package declares an entry that leads to no source file, when its package's `sideEffects` names it, and when it loads a module for itself. `--from` asks about one barrel or one folder. The answer changes no file.

### Patch Changes

- ec049b9: `variance select` keeps a Rust test that names a crate only in the body of its own `macro_rules!`, or only by a path with a leading `::`, as `::tiny::add::a(1)` does. An edit to that module left the test out. A leading `::` now starts at the crate even where the file has a module of the same name. Still not read in a macro: a path built from its variables or from `$crate`, and a `use` of a list, as `use tiny::{add::a};`. The source index moves to format version 75, so the next command builds the index again.
- 872c775: `variance ask` finds a `pub` or `pub(crate)` Rust item inside `pub mod … { }`, by its own name or by its module path, and says it is exported. `ask symbol` and `ask uses` said that no file declared it, and `ask search` left it out.

  The list `ask search` headed "without being exported" now holds such an item too, and is headed "outside the file's exports".
- e50cd0d: `variance select` keeps a Rust test that names a changed module or crate by a word of the language, as `tiny::r#gen::a(1)` does. `r#` was read as part of the name, so `mod r#gen;` found no `src/gen.rs`, and the tests that reach that file were left out. `r#gen` and `gen` are now one name in a `mod`, a `use`, an `extern crate`, a path and a macro's arguments, and `variance ask symbol`, `ask uses` and `ask search` take either spelling. A recording made by `variance cargo` names the function `r#gen` as `gen` too, the name `ask` prints, so `covering --function gen` finds it. The source index moves to format version 74, so the next command builds the index again.
- 2562109: The index reads Vue and Svelte single-file components. What a `.vue` or `.svelte` file imports in its script blocks, and what its style blocks import, is now in the graph, so `ask uses` lists the component at its own line, `reach` walks through it, and a change to a module it imports selects the tests that load it. The template is not read: a component used only in markup, without an import, is not listed.

## 0.43.0

### Minor Changes

- 823f92c: `variance coverage --bridges` names the files that recorded calls fan into and
  out of: two or more files call in, and the calls go on into two or more others.
  Files with code of their own are one list. Barrels are the other: a barrel runs
  nothing when a call goes through it, so it is found by following each recorded
  call's import to the function it names. Each file shows its callers, the files
  they reached, how many of the possible pairs were crossed, and the cases that
  crossed it. A file with code also shows how many values it exports: one with
  several can be split between them, and one with a single export holds everything
  behind it. A file in neither list was not seen crossed, which does not prove
  that nothing crosses it. The lists are read from the journeys `variance index`
  prepares, and a suite with none is named with why.

  Where nothing is recorded, `variance coverage` now also says how to make the
  first recording, with the flag or without.

  `@variance-authority/sense/coverage-count` exports `coverageBridges`, which
  gives the same lists to a program.

  `@variance-authority/help/tools` exports `notPrepared`, the sentence that says why
  a suite's journeys cannot answer and which command prepares them.
- a1ad93f: `variance serve` now runs the daemon while an agent is connected to it, and stops it with the connection. `"daemon": false` in the `variance.config.json` at the repository root turns that off. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI, with `--just-answer`, or outside a git checkout. With `false`, only a typed `variance daemon` runs one.

  A daemon no longer makes a deleted cache folder in the checkout again, so deleting a worktree with an agent connected no longer ends in "Directory not empty" while its index is at rest. After you delete the cache folder alone, run `variance index` once and the daemon goes on.

  `variance serve` now starts with no `variance.config.json`, or with one that renders nothing, and then serves the workspace tools alone. It refused both before. A file named with `--config` still has to exist.

  A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.

  A program that starts either server itself can now pass `mainline`, a function that says which branch a question such as `docs_landed` measures from. It is asked at each call, and what it throws is that call's error. `serveWorkspace` also reads a test run over uncommitted edits before it answers what ran, as `variance serve` does.
- 5adc1ff: `variance daemon` keeps the source index current while files change. While it runs, a question from `variance ask` or an MCP server waits until the index covers every change made before it, so an answer right after an edit or a branch switch is right without running `variance index`. It listens to Watchman where Watchman already watches the checkout, and to the operating system's file events otherwise. With no daemon running, questions answer as before.

  An update under a Watchman watch no longer slows down when thousands of files change at once.

  `variance index --wait` exits `2` when it could not write the questions, the dependency lexicon or the code map, which `variance ask` answers from. It printed the reason and exited `0` before. When a run without `--wait` could not write one of them, the next command that reads them now says why and exits `2`.

  `snapshotLine`, which words the line that dates an answer, is now exported by `@variance-authority/sense/source-index` and no longer by `@variance-authority/help`.
- ab2c8c4: `variance ask uses` and `docs_uses` say how a component or a function is called before they list where. For the source files that import it, the answer counts how many write each prop or each argument, and names the literal values and object keys that two or more of them share, so a new call can follow the ones already here. A file that spreads into the call is counted apart, as one where more may be set.

### Patch Changes

- 0eec190: `variance ask orient` for a line names the command that brings back missing neighbours and cases. When the journeys are not prepared, the answer now says that `variance index` prepares them from the latest recording, as the answer for a whole file already does.
- 65969ee: After an edit, `variance index` updates the questions `variance ask` answers from by reading only the files that changed since the source index was last written whole, and the packages that reach them or that they use. It read the whole repository before. On a generated monorepo of 4,000 packages, that step takes about 0.11 s after a one-file edit, where it took about 0.7 s. When it still reads everything, the `questions:` line says why. The first run after upgrading publishes the questions whole.

## 0.42.0

### Minor Changes

- 3923371: A Vitest, Rstest, Jest or `node:test` recording names the Node programs each test file started

  Each start keeps the program and the repository module that made it. A command that
  may run Node without saying on which file, such as `npm test`, is kept with no
  program named. A file that ran only in a page says its programs cannot be watched.
  No selection reads the starts yet.

  `wordsOf` moves from `@variance-authority/help` to `@variance-authority/core/words`,
  beside `lineWordsOf`, which reads a shell line that may hold several commands.

  The frame a failed attempt names is now found in a checkout reached through a link, and
  at a module's top level after an `await`, and leaves out the query a runner loaded the file by.
- 5d47584: `variance ask uses` and `docs_uses` name the use lines that no recorded case ran. A row ends with `no case ran line 7`, or with `line 7 is a hole` where a case that could have reached the line stopped first, as `variance covering --line` answers for the same line. So do the rows of a member's uses, such as `Port.send`, and of the JavaScript uses of a Rust export. A line that ran, in a case or as its file loaded, carries no mark. Where a line could not be looked up, the answer closes with the reason. A line written since its file was recorded could not be, nor could a line of a file no recording holds. There, and where it marks a line, it also names each recording that did not read.

### Patch Changes

- 20cb2c1: `variance ask uses` lists the files that import a name through a file which imports it and exports it as its default, `import capitalize from '@mui/utils/capitalize'; export default capitalize;`. Before, the answer ended at that file and did not say that the files importing it were missing. The source index records the statement as it records `export { capitalize as default }`, for a default, a named and a type-only import. `export default` of a namespace import, of a name in parentheses or with a cast, `export =` and `module.exports =` are still not followed. The source index format moves to 71, so the next command builds the index again.
- 972441d: `ask grep --test` and `ask symbol --line` place their files' lines at a recording's commit from one `git diff`, where they started one for each file. `ask orient --budget` asks once for the files around each line and once for its case. Placing lines in 800 files took 9.2 s and takes 0.09 s. Only a few hundred names fit on one command line, so more files take a few diffs. Lines between two edits no longer read as edited under git's `diff.interHunkContext` setting.

  `linesThen` from `@variance-authority/sense/journeys` takes a list of files with their lines, and returns one answer to a file in that order. It took one file.

## 0.41.0

### Minor Changes

- 6c3e2b1: `variance grow` names the parts of a string test that no recorded value needed. Where a function tests a parameter against a list, a pattern, a prefix, a suffix or a substring the module spells out, the Values section replays the test on every value the stories noted, without each part in turn. A list member, an optional piece of a pattern or a `.toUpperCase()` that changes no answer is named, with a computed input that would tell it apart. A prefix test whose every yes came from one value is named too.

  `@variance-authority/help/tools` exports `firstNames`, which spells the first names of a list and counts the rest.

  A string the record keeps only the start of now counts where that start settles the comparison: a noted `'aaaa…'` is not `'json'`, so Values lists `'json'` as a value no test handed. Before, one such string silenced that guard.

### Patch Changes

- 6708293: `covering`, `select`, `review`, `history`, `grow`, `story`, the coverage page, the import-rule check and the repeated-break run, among others, group what they read in time that grows with the group and not with its square. Each group was copied whole, or searched whole, for every item added to it. `append` in `@variance-authority/core/append` adds to a list in place, and `include` to a set.
- 41ed6bd: An import from `@variance-authority/sense` loads only what answers its question. The two entries that exported nearly the whole package, `@variance-authority/sense` and `@variance-authority/sense/test-selection`, are gone, and each name they held is exported by the entry for the question it answers: `updateSourceIndex` by `sense/published`, `selectTestFiles` by `sense/selection`, `testCoverageFile` by `sense/record-location`. The Entrypoints table of the package's README lists every entry with its question.

  To upgrade, change the path of each import from the two removed entries. Both exported a function named `recordedCases`, and they are two functions: the one from `@variance-authority/sense` is in `sense/orient`, the one from `sense/test-selection` in `sense/cases`. Two names are gone. `journeysApart(file, options)` is `journeyDivergences(await readTestCoverage(file), options)`, both from `sense/coverage`. `defaultInclude`, the rule for which files a run instruments when no `include` is given, is internal. No other function changed its name or its signature.

  Two entries that stay also gave names away. `saidAcross`, `preconditionText` and the types `CasePrecondition` and `Said` moved from `sense/journal` to `sense/case-said`, and the types `InstrumentMode` and `ModuleId` to `sense/instrument`. `parseStackFrames` and `isVendorPath` moved from `@variance-authority/core/attribute` to `@variance-authority/core/format`, beside the type they return.

## 0.40.2

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.40.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.40.0

### Minor Changes

- 2ac3e43: `variance ask orient --roles` names the routes an application declares in code

  In a package that depends on `react-router`, `react-router-dom` or
  `@tanstack/react-router`, each page is named with the address its route table
  gives and the line that declares it. Paths held in a constant are followed
  across one import. A file is named as a page only where the code says which
  component is the page; any other route of the table is listed with its line and
  the reason. `"conventions": { "react-router": false }` or
  `"tanstack-router": false` in the root `variance.config.json` turns one off.
- 9226cf5: `ask concurrent` and `view --concurrent` read active work, not every unmerged change: the worktrees git wrote to and the remote branches a fetch moved within a window, two hours unless `--since` says (`1h`, `4h`, `3d`). A remote branch is dated by the fetch that moved it, never its commit date: a ref no fetch has logged is counted and not read. `core/span` reads hours (`2h`), and `spanWindow` replaces `spanMilliseconds`: it takes the units its caller allows; `view --since` and `--after` refuse them. A worktree whose git files are older than the window is asked only about the files asked, or for `view --concurrent` this checkout's diff and its packages, and `view --concurrent` reads nothing when this checkout changes nothing. An unmerged branch nobody moved is no longer read, and when the window leaves any work out, the answer counts it and says when the clone last fetched. No forge is asked any more: `gh` and `glab` are not run, and a pull request from a fork is not seen.
- e9f2417: The Map of `variance view` colours by how often each package changes: the commits on the mainline that changed its source in the last two weeks, or in the window `--since` sets. A list under the picture, and each package's page, put those commits beside the packages that stand on it and the share of it its own tests entered. The page names the window, and says so where a shallow clone may cut it. `packageChanges` in `@variance-authority/help/tools` gives the counts.
- 1fded91: `variance view --concurrent` colours the Map by unmerged work: how many of the repository's worktrees and open pull requests edit each package. A package's page names them, and the files of it each edits. The page says when it read them and which it could not read. Without the flag no other worktree is read and no forge is asked. `unmergedOf` in `@variance-authority/help/tools` and `unmergedWork` in `@variance-authority/sense` give the same changes.
- 3b8091d: `variance ask orient --roles` names the routes of a Next.js application

  In a package that depends on `next` or `vinext`, each page and route handler is
  named with its address and the layouts that wrap it, and a layout with the
  pages under it. The addresses are read from the Next.js file convention, which
  `"conventions": { "next": false }` in the root `variance.config.json` turns off.
- 5b32c76: `variance ask discover --to <file>` ends with the Next.js routes the file reaches

  Each route is named with its page or handler, and with the layout when the file
  is loaded through a layout only. Where a recorded Playwright run kept the page
  paths its cases visited, each route names the cases with a path that fits it, or
  says that none has one; a path that fits a fixed and a dynamic route is given to
  the fixed one. A recording keeps no origin and no address the server redirects,
  and the answer says so. Without such a recording the answer says the visits are not known. A package
  without Next.js routes gets the answer it got before.

### Patch Changes

- df75ffd: `ask uses --name` and `ask symbol --name` on a Rust item that `#[napi]` or `#[wasm_bindgen]` exports to JavaScript now name the export as JavaScript reads it and say that its JavaScript callers are not counted, where they used to say that nothing in the workspace imports it. The source index records the export on each declaration, as `jsExport` in `SourceSymbol`, so the first `variance index` after the upgrade builds a new one.
- 4f58e6c: `ask grep`, past 20 matching lines and with no `--limit` or `--offset` said, lists every matching line of the files its start point names where those are 20 or fewer, and never fewer than the first 10, before the rows that say where all of them are. Its heading names how many it lists. An upgrader has nothing to do.
- fdd48be: `variance hook` gives a coding agent the skeleton of a large source file in place of its text: each declaration with its line range, its signature, what stands inside it and what it uses. The agent's host calls it after a tool call. The same read asked again is left alone, so the agent gets what its host gives: the text, or a note that the file is unchanged, when a range of every line gives it. It is off until you add it to your agent's settings, and it writes one line per call it can read to a log in the cache.

  `@variance-authority/package/outline` exports `outlineOf`, which reads one file into those parts. `@variance-authority/sense/cache-root` also exports `primaryCacheRoot` and `repositoryRoot`. `@variance-authority/sense/read` exports `dialectOf`, and `@variance-authority/package` now reads JSX in a `.js` file.
- 042bec3: An application whose `package.json` has no `name` is a package of the code map

  It is called by its folder, as `./apps/web`, or `.` at the checkout's root, so
  `variance ask orient --roles` sorts its files where it counted none. A root with
  no name that lists workspaces, npm's or pnpm's, is still no package. A nested
  manifest that gives no name and has no scripts, dependencies or workspaces, such
  as `{"type": "module"}`, still belongs to the package above it.

  Stored answers are published again once, so `ask uses` names those folders too.

  A `package.json` that writes a field twice, such as `dependencies`, is read as
  npm reads it, by the last one, where it was no package before. The dependency
  lexicon takes a workspace's name by the same rule, and the next `variance index`
  makes it again once. `ownership` is removed from `@variance-authority/package/help`:
  it was a second reading of which package a file belongs to, and nothing called it.

## 0.39.0

### Minor Changes

- 8e18bd7: The index reads the members of a Java class, interface, enum, record or annotation — its methods, constructors, fields, enum constants, record components and annotation elements — with their container, declared line and `/** */` doc. `ask symbol` finds them by name, `ask search` by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. `ask search --format json`'s `membersUnread` spells what was not read as its sentence does, such as `Rust files` or `Java local and anonymous classes`, rather than a language's name. An index written before this release is read again, as the stored records and the source index format both change.
- cee2046: The index reads a Java type nested in another — a static nested class, an inner class, an enum, a record or an interface inside a type — as a member of the type that holds it, and its own methods, constructors, fields and constants as members of it, named as Java writes it: `Limits.PagedReadLimits.MAX_PAGE`. `ask symbol` and `ask search` find them by name and by their docs, and `ask orient --files <file>:<line>` packs the method of a nested class holding the line rather than the class around it. The members of a local or an anonymous class are not read, and the answers that could miss one name them. An index written before this release is read again, as the stored records and the source index format both change.
- d22adf9: `variance ask retried-tests` also lists the cases that passed in one run and threw in another over the same code, such as a test run again before any file it reads changed, read from the earlier runs the record already keeps of a case run again. Each names how many runs read each end and the `variance story --compare outcome` command that compares them. A case listed by its attempts is not listed twice; a record that kept no case run both ways says none, and one written before runs were kept prints no such list. `recordedAttempts` carries them as `ranBothWays`.
- adf9f58: A case its runner retried keeps what each attempt reached as a reading of its own, under Jest and Playwright, so `variance story --compare outcome` compares the attempt that threw with the one that passed. The case index still holds the union of the attempts, and a case run once keeps nothing more.

  `variance ask retried-tests` lists under a case's attempts what told them apart, worded as `story --compare outcome` words it: the first region only the attempts that threw reached, only those that passed reached, or charged to a different test line, with the warning that one run on a side may differ by chance and the command that lists them all. Attempts that reached the same code say so and name `VARIANCE_AUTHORITY_STORY=1`. `RetriedCase` carries the comparison as `compared`, and `@variance-authority/sense/story` exports the comparison's wording: `regionText`, `movedText`, `movedHeading`, `MOVED`, `ONLY_PASSED`, `ONLY_THREW`, `unsteadyText`, `armWords`, `lines`, `SINGLE` and `NOTHING_SEPARATES`.

  Work a case left running after an attempt settled is written before the next attempt and never takes that attempt's settling, so a retry that passed while the attempt before it still worked is kept as passed.

  Under Vitest and Rstest, which say where a retry begins, an attempt the runner gave up on at its timeout is a stopped attempt of its own rather than part of its retry, and the abandoned body settling later settles nothing. Jest says no such edge, so there a timed-out attempt still joins its retry.
- be22fb9: `variance ask concurrent` and the `docs_concurrent` tool name every other worktree of the checkout and every open pull request `gh` lists whose change shares something with this checkout's: the lines both changed or changed next to each other, in the numbers of this change's merge base with the mainline the share selects (the remote's head branch without one, and always for the tool), and the other files both changed. A change that is both a worktree and a pull request is named once with both places when both share the same, and each with what it shares when they differ, the changes that share nothing are counted, and without `gh` the worktrees still answer. It writes nothing and reads no pull request's title or body.
- 3df9114: `variance ask grep` and the `docs_grep` tool match a name no line holds as written again folded: a line's ASCII letters and digits alone, case aside, so `loaduser` reaches `LoadUser`, `load_user_by_id` and `LOAD-USER`, and a word of five letters or more one letter off — a letter changed, dropped or added, or two neighbours swapped — so it reaches `loadUsr` too. The name is read as written in the start point and every folder around it before any of them is read folded, under a page or several start points too, so an answer with a line written exactly anywhere on that walk is unchanged. A loose answer says how many lines match folded, how many only one letter off, and that none matches as written; a pattern is answered as before. `variance index` keeps, beside its parses and pruned with them, a signature of the three-letter runs of each file it parses, by git blob, and over a few thousand files `ask grep` leaves unread each file git's index records unchanged whose signature cannot hold a name, asked as written or folded. On Unix, where a Watchman server already watches the checkout and has caught up, `variance index` also signs every file in the index that Watchman lists and prints a `grep index:` line, and a query skips a file the watch reports unchanged whose signature cannot hold the name. The source index's format version moves, so the first `variance index` after upgrading rebuilds it once, reading and signing every file it reaches; after that, a parse a cache keeps with no signature beside it is read again rather than taken, and signed when the checkout reads the blob's own bytes; a parse another checkout keeps unsigned, where this one's bytes differ from the blob's, is read again on each update until a checkout that reads the blob as it is signs it. A `docs_intersection` operand that is a `docs_grep` question holds the lines its answer prints from the area asked, folded ones too.
- aca814d: `variance ask landed` and the `docs_landed` tool say what landed on an area — some files or folders, or the lines of one file — over a window, two weeks unless `--after` names a date or `1d`, `1w`, `1m`: the mainline's first-parent commits that touched it, the runs of lines more than one of them changed, carried into the numbers the checkout holds them in, and the exported names those lines declare. The answer names the window, the mainline and the commit it stood at, and says complete, or partial when a file was moved in during the window, the checkout does not hold a commit of the window, the clone is shallow, or a later commit rewrote lines beside a commit's own in one hunk, which git does not pair line by line, so the commit keeps the rewritten lines whole, or git reads a file a commit wrote as binary, as the commit wrote it or as the checkout holds it, or lines a commit deleted stood where a later commit changed the lines around them. Asked about lines, a commit that only deleted lines is listed when they stood inside the asked lines or at their edge. `variance ask landed` also joins the record `covering --since` reads, suite by suite, as a projection: of the lines the window's commits wrote, the recorded regions some case reached, with the first cases by name, those none did and those not known to be reached, read as `covering` reads reach, and the regions written in commits the record's commit does not hold. `landedChanges` in `@variance-authority/sense` is the reading, its `unpaired` names the commits so credited and `removals` where each commit's deleted lines stood, `binary` the commits whose file git reads as binary, `unheldBy` names the window's commits a ref does not hold, `changeReadOf` reads a `-U0` diff into its lines and hunks, `writtenOf` keeps the part of such a change that wrote lines, and `firstParentChanges` now takes paths to limit the log to, and reads its date as a filter over the whole first-parent line, which takes git 2.37, so a commit dated before the window no longer hides an ancestor inside it; `ask containment` reads it the same way, and reads `--after` as `landed` does, a date or a span back from today such as `1w`, where it took a date alone. `--files` takes a path from the file system's root or through `..` as the file the checkout spells, and refuses one outside the checkout. The mainline is one selection for every surface: `variance ask landed` and `ask concurrent`, and the `docs_landed` and `docs_concurrent` tools `variance serve` mounts, measure from the line the share selects, else the remote's head branch, and refuse with the same sentence when none is selected. A tool reads it, the tracking ref and the remote it tracks, from the new `mainline` of `ToolInvocation` in `@variance-authority/mcp`; `@variance-authority/help` no longer defaults it, so its own server and binary refuse both questions and name `variance`, `concurrentOf` takes the mainline it measures from with no default, and `MAINLINE` is gone. `spanOf` in `@variance-authority/core/span` reads a span such as `14d`, `2w` or `1m`, once for `view --since` and `--after`.
- 680212a: `variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab through `glab`, as they read open pull requests on GitHub through `gh`. Only the remote the mainline tracks is read — `share.remote`, else `origin` — through the CLI that owns its host: `gh` when it stores a token for that host, or the host is its own and it holds a token there; else `glab` when it names the host as its own or stores a token for that host itself. A token is never sent to a host it was not meant for: on a CLI's own host its environment's token is sent, as the CLI prefers; on any other host the CLI sends the login it stores there, not a token the environment holds for another host. `GH_REPO` no longer changes the repository read. No token is stored and no setting is added; a merge request is read by its number, branches, head and paths, never its title or description.

  The answer says what it did not read, and why: a CLI that failed, with the first line it wrote, or that timed out; a host no CLI here reads, with each CLI's reason; a remote this clone does not have, or whose URL names no host. A mainline remote on this machine has no open proposals to read. A merge request GitLab gives no head for is compared by its files, and says so.

  `@variance-authority/help` exports `remoteOf`, the host and project path of a remote URL as git reads it; `variance review` links into a GitHub repository by it, so an `ssh://` remote that names port 22 is linked too.
- 71553ac: `variance ask concurrent --files <path>[:<first>-<last>],...` and the `files` input of `docs_concurrent` ask before an edit: the files and lines you plan to change replace this checkout's diff, and the answer names each other worktree and open pull request that changes them, with the lines where a named range meets its change, carried to the merge base through the checkout's own edits. With nothing named and nothing changed, the answer says there is no change to compare and how to name files, instead of saying nothing shares, and reads no other change.
- f761649: `variance ask orient --roles <folder>` says what each counted file under the folder is for: production, test, support or a loose end. The code map derives the roles from the import graph. Production is what a root reaches, and a root is a package manifest's entries, a pattern the root config's `entrypoints` declares under a directory, or, in a package whose manifest offers nothing, the files its own code never imports outside the directories `entrypoints` names. Test is a test by its path that no root reaches; support is what tests reach and no root does; a loose end is what neither reaches. The answer counts each role, names the roots by the files they reach, and lists the loose ends with what imports them. Declaring a loose end's root in `entrypoints` settles it; with `--files`, it names each file's role and roots. No framework is recognised by name. `codeRoles` in `@variance-authority/sense` reads the same answer. `scopeDirectory` spells a folder from the repository root, as `--roles` and `coverage --from` read it, and refuses one that climbs out. A test a pattern in `entrypoints` matches stays a test. The code map reads `entrypoints` for the first time: in a package whose manifest offers nothing, the runtime closure now also starts at what `entrypoints` declares in it, and under a declared directory only where its patterns say, as `coverage --from` reads it.
- 1507490: `variance ask test-composition --file <test file>` with no `--name` now groups the file's tests by the code they ran, where it used to ask you to name one of them. Tests that ran exactly the same regions are one group, told by where it parts from what most of the file's tests ran. Inputs and assertions are not compared, so a group is a candidate for one parameterised test. Given a folder, it lists each test file with its tests, its groups and its largest group. `testGroups(root, path)` in `@variance-authority/sense` returns the same answer.

### Patch Changes

- a31819c: `variance ask uses --name <name> --consumer <file>` reads the consumer's lines for a declaration kept to its package or its file — a Java type without `public`, named by a file of its package with no import, or a name its file declares and does not export, read in that file. Before, it refused: "A consumer selects uses of an exported binding". A consumer with no indexed line naming it is told so, with who can name the declaration. A member or a binding is still asked without a consumer.
- d0937c2: `variance`, `variance-authority-help` and `variance-authority-mcp` now each watch their own memory, so a defect that grows without bound fails one command and leaves the machine running. This covers the standalone binary, its index worker, the Node entry and each process the Node entry relaunches. Past 10 GiB a process prints one warning on stderr, naming the command and the memory it holds. At 20 GiB it stops itself with exit 2, and the error names the limit and the memory it reached. `VARIANCE_AUTHORITY_MEMORY_LIMIT`, in MiB, moves the limit, and the warning moves with it at half. On macOS the guard counts compressed memory, on Linux resident and swapped memory, and on Windows it measures nothing yet.
- 3a4d3e6: A Java or Kotlin class that nothing imports, such as a JSR-330 `@Singleton` bound to the interface it implements, is no longer a dead end. The source index records the types each class extends or implements, `ask uses --name` on the class names each such type and how many other files import it, and `ask discover --to` the class's file adds a `note:` that the files reaching the type may reach the class by dispatch. `dispatchNotes(root, file)` returns those notes from the native addon.
- 77a9b87: `@variance-authority/help/tools` exports `plural`, which writes a count with its noun, singular at one, as `1 file` and `3 files`.
- eb327a0: `variance index` does less work on a large checkout, and the index it writes holds the same bytes: a cold build decodes each committed blob once, keeps one copy of a line's text however many declarations share it, and hashes each segment as it writes it; the code map splits each part from its parent's connections alone; and the walk's parse runs, the map's notes and the package layouts are read across the cores. The workspace value reads who imports each published name, how often, and in what order an entry point lists them from the count every `ask` answer uses, rather than counting them a second time; `joinedQuestionsRows` in `@variance-authority/sense` returns those figures for one store segment.
- b5cba3f: The `offset` every paged help question takes is described once, by `OFFSET_SCHEMA` in `@variance-authority/mcp/tools`, and the `from` and `to` start points say their path forms in fewer words; the answer still names the next page. The help server's tool list is smaller by the bytes the repeated text took.
- b0baf61: `variance index` keeps the code map, the dependency lexicon and the questions when an update rewrote only the index's metadata, such as a compaction or a file touched without a change, and binds the code map and the questions to the new index. Each is still made again when a file it read outside the index changes, and a kept code map opens no segment of the index. The dependency lexicon now also asks git which manifests it tracks on every update, so a manifest git starts tracking is read without a change to the index.
- a8c788d: After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` answers over the two as it would over questions published whole, and merges nothing: every question, `symbol`, `uses`, `search`, `packages`, `entrypoint` and `gaps`, looks each row up in the layer, then in the questions under it. On that workspace each answers within about 5 ms of the time it takes with no layer. `variance ask gaps` is now answered by the `variance` binary, as the other questions are, and the `docs_gaps` tool gives the same answer through the addon, read from the published snapshot. Once the layer grows to a tenth of the questions under it, they are published whole again. A store written by an earlier version is written again once.
- 1e826a3: `variance index` keeps the questions it published without reading a package manifest when nothing they were read from moved: the manifests git lists, with their blob ids, stand for the members and their contents, and every other look the reading took at the disk — a tsconfig and its `extends` chain, a file an entry is probed at, a directory a wildcard export lists, where a member resolves — is asked again by its stamp. On a workspace of twelve thousand members the follow-up no longer holds the JavaScript thread for seconds before it decides to keep. Without a git listing, or with a manifest git gave no blob id, it reads the manifests as before.
- fea8ca4: `variance index` keeps the questions over an index written again with the same content by writing only the small record of which index they answer for: the questions themselves, every export of the repository, are no longer written again. The questions store beside the index is now a manifest naming two files, the questions and that record, so a store published by an earlier version is published again once.

  `openQuestionsStore` and `publishedHead` return promises: the store is opened by the index's own reader, which follows a manifest that writers keep moving as far as the index does, rather than giving up after three reads.
- c13ace6: The questions store no longer keeps who imports a published name, how often, or the order a package's entry point lists its names in: `ask symbol`, `ask uses`, `ask search` and `ask packages` count them off the import sites when they answer, and answer as before. Every row the store keeps now belongs to one file, and the store is about 3% smaller. A store written by an earlier version is written again once.
- 77eca0d: In a sparse checkout, the journeys `variance index` walks from a recording, and the case body `ask orient` packs, read a test or source file the cone leaves out of the working tree from the blob Git's index names for it, once the disk has not found it, so both answer as a full checkout of the same commit does. Where such a file is not read — a `blob:none` partial clone holds no blob for it, checkout would rewrite it, or it is a git-LFS pointer — the journeys walk goes on without it, and `variance index` counts the left-out files it did not read and says why the first is not. A walk that skipped such a file is walked again by the next `variance index`, since a blob arriving or a checkout that now writes the file moves neither the recording nor the index. `ask orient` says why the case body is not packed rather than that the file declares no `it` of that title, a test file checked out as a git-LFS pointer among them. `caseBody` returns `{ unread }` for such a file, so a caller that read its result as `{ line, end } | null` now checks for `unread` before it reads `line` and `end`. `ask grep` says a git-LFS pointer the cone leaves out is a pointer, as the scan does, rather than that the disk does not hold it.
- 76a4e03: In a sparse checkout, a tracked file the cone leaves out of the working tree is read from the blob Git's index names for it, or under a sparse index from its directory's tree, rather than recorded as unreadable. The source scan reads it the same way whatever number of files a run reads, and so do the package manifests that name a file's owner, the resolver, `ask uses --consumer`, `ask grep` and `ask orient`: a repository whose cone leaves out code another directory imports answers as a full checkout of the same commit does. A workspace member the cone leaves out is not listed as a package of its own. Where checkout would rewrite such a blob (a smudge filter, `working-tree-encoding`, `ident` or a CRLF line ending, including `core.eol`'s native default on Windows, as `git check-attr` reports it), the file is not read, and its record says why; so is a git-LFS pointer, which `ask orient` names as such rather than as a file the checkout lacks. A symbolic link the cone leaves out is not read from its blob, which holds the path it points to. In a `blob:none` partial clone that holds no blob for such a file, nothing is fetched: its record says it is not held, in its `unknown` and as `notHeld: true`, `ask grep` and `ask orient` say so, and `ask symbol` or `ask uses` that finds nothing names it. A file left out whose blob is over the size the scan opens is not inflated by `ask grep` or `readTexts` either, and both say so in the scan's words; `ask grep` reads the blobs it does take a batch at a time. On Windows, a path asked with its own separators reads the same file left out; elsewhere a `\` is part of a file's name. The source index's format version moves to 60, for the record's `notHeld`, so the first `variance index` after upgrading rebuilds it once. `ask grep` takes the same per-file answer for the files it reads out of Git's objects in place of the disk, so one attributes file that names a filter, an encoding or `ident` no longer sends every file of the question to the disk; the files it and `readTexts` find missing from the disk are asked of Git together, in one `git check-attr`. A full checkout whose configuration and attributes files name nothing that rewrites a checkout asks it nothing, so its search costs what it did. `readTexts` takes a checkout's root and reads files' texts as the checkout holds it.
- a6794c7: In a sparse checkout, a workspace member the cone leaves out of the working tree is listed from Git's index, and its manifest, its `tsconfig.json` and the source its entrypoints open are read from their blobs, and a wildcard subpath opens the files Git's index lists for it, so `ask packages`, `ask symbol`, `ask uses` and `ask search` name it and its published entrypoints as a full checkout of the same commit does, under a sparse index too. A member directory that is a symbolic link the cone leaves out is followed to the target its blob names, and a link the cone keeps to a target it leaves out is followed into the target, within the checkout, as a full checkout follows it; a link that loops, dangles or points out of the checkout lists no member. The member list has one implementation, in the addon: `variance index` and `@variance-authority/package` read the same list. `@variance-authority/sense` exports `openWorkspace(root)` and `physical(path)`, whose `members()`, `declares()`, `holds(path)`, `text(path)` and `files(dir, pattern)` read the checkout as Git holds it, and `text` says why it does not read a file it holds, such as a blob checkout would rewrite through a filter, which `ask packages` then names; `@variance-authority/package` no longer exports `members` or `declaresWorkspaces` (`openWorkspace(root).declares()` answers it), and reads its members, and the `tsconfig.json` that maps a `dist` entry back to source, through it, so its readings need the native addon. A member entry that is an extglob or holds an escape, or an absolute path, is refused with the file named rather than matched; `variance index` now expands a `{a,b}` entry it used to decline. `variance index` names a member's `tsconfig.json` that does not parse, or that the checkout holds and does not read, among the package's unreadable entries with the reason, as `ask packages` names it, rather than reading it as no config. `openWorkspace` reads a root given relative to the working directory as the same checkout as its absolute path.
- eb327a0: Add `variance proves --file <test file> -- <command>...`: it breaks each region the record says a test of the file entered, runs the command under each break, and says which tests noticed. `--name <name>` asks one test, `--source <path>` breaks one source file, and `--function <name>` one function, or the functions inside a scope as `covering --function` reads a name, giving it the whole cap of runs of their own; a name no region the test entered carries is refused, naming the functions it did. The three compose.

  A whole region is broken every way its kind allows: a function returns nothing, a branch is skipped and taken always, a continuation or handler is skipped. Each condition, operator and value of a function's own code is also broken on its own, a fine break: a condition negated, `&&` and `||` swapped or `??` made `&&`, a comparison at its edge, a number bumped, a call statement or an object's property or spread removed. A region whose source changed since the recording is left unbroken, with the reason, and a file whose every test is left out is refused, with each test's reason. A break keeps the file's line count, is served to the processes the command starts, and writes no file of the checkout; the command records to a scratch directory, so the record stays as it was.

  Each run is judged by the record it leaves of how each test ended, never by the command's exit code. A row per break counts its tests and says how each stopped, as `1/1 proven: 1 at test/total.test.ts:5`. A whole region's break counts the tests that `failed`, since almost any use of a function fails once it returns nothing; only a fine break reads `proven`, where the test's check threw in the asked test file, a helper the record does not probe or a library, or `noticed by code`, where the language or a probed file threw. `failed with no error named`, `survived`, `not reached`, `not judged`, `hung` and `not broken` name the rest, and `Tests left out of every break:` names the tests no break could judge.

  Under Vitest and Jest (with jest-circus, its default runner) the breaks of a file share a few runs: each test is repeated in place once per break it reached, with that break's switch on alone. A break those runs cannot judge gets a run of its own, fewest other tests first, up to 20 per ask, four at once. Under Rstest and Playwright every break gets a run of its own, fine breaks are not tried, and no row reads `proven`. A test is called hung at three times its own unbroken attempt, and at least 250 ms, in a shared run, and at five times the whole unbroken run, and at least 2 s, in a run of its own. Before those runs, one canary run throws first thing in every function a break is planned in, and says when a test did not stop under it.

  Verdicts are kept between asks under the record's cache root, keyed by what each run read, so an ask over unchanged files runs nothing, an edit runs again only the tests it touched, and the answer says how many breaks it reused. An ask is refused in a checkout whose configuration names a `cacheRoot`, and on Windows. `protectionOf` and its policy `EXTREME` are exported from `@variance-authority/sense/test-selection`.

## 0.38.0

### Minor Changes

- 9dafafb: `ask orient --files <path>:<line> --budget <tokens>` answers with the text around the line

  With `--budget`, `orient --files` packs the text to read before an edit at each
  line in place of the map: the declaration holding it, its observed callers and
  callees, most cases first, then the case with the smallest recorded journey
  through it, each as `<path>:<start>-<end>` and its lines, within the budget in
  tokens estimated as characters over four. What does not fit is named with its
  lines and the tokens it would cost; a declaration larger than the budget is cut
  around the asked line, or named when that line alone is larger, and a file
  changed since it was indexed or recorded, the case's test file included, gets
  no text.
  Sense's journeys give each call's last line, and `caseBody` reads the lines of
  the `it` declaring a case. The mcp tools' `countOf` reads a whole-number input
  under any name, as `limitOf` reads `limit`.
- 65343d0: Include scoped same-file condition constants in budgeted orientation answers.
  `variance ask orient --files <path>:<line>` returns source within 2,000 tokens
  by default, following constant aliases and destructuring dependencies before
  recorded neighbours. Use `--budget <tokens>` to override the limit or
  `--budget=none` for uncut output. Unresolved values, stale source and traversal
  limits stay qualified. File-only, mixed and explicit declaration requests
  retain their structural maps.
- 9378c8c: Read the lines that use an imported binding in one consumer with
  `variance ask uses --name <name> --consumer <path>` or the `consumer`
  argument to `docs_uses`. Add `--file` to select the declaring file when
  several declarations share a name.

## 0.37.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.36.0

### Minor Changes

- 151f428: `variance ask packages` and `docs_packages` take `--limit` and `--offset` (`limit` and `offset` over `serve` and MCP), and show 20 rows of each list when neither is said. A list cut short ends with how many rows it left and the offset of the next page, `1168 more not shown; --offset 20 shows the next 20.`; one offset skips the same number of rows at the top of every list. On a workspace of over a thousand packages the first answer was every row of every list. In every paged answer, `discover` and `covering` included, an offset past a list of one row says ``past the last of 1 row.``, not `1 rows`.
- e03b29b: `ask orient --files <path>:<line>` and `docs_orient` name the declarations the line is in, from the source index, whether or not a recorded case ran it. A new part, `Lines asked about`, comes after the files asked about, with one row per line: `src/cart.ts:13  in class Basket > method total (lines 12–14)`, outermost first, with the lines of the innermost declaration. Declarations that share the line are side by side, `in function a, function b (line 2)`, and one is within another only as the parse records it. A line in no declaration is `at the top level of the module`. In a language whose members the index does not read, such as Python or Rust, a line in a class, a type or no declaration says it may be in a member. A file the index holds no parse of says so, and a file changed since `variance index` parsed it is not answered from that parse. Before, only the recording answered a line, so a line in an interface, a type or a function no case ran was not named. The list of files asked about keeps the `:<line>` as asked, and the journeys head names the kind of the function it narrows to: `in function total (lines 4–9), which 3 cases ran`.

  `variance index` rebuilds the source index once: its format version is 54, which stores the last line of each top-level declaration, member and nested function, and the kind of each member: `property`, `method`, `getter`, `setter` or `accessor`. `MemberDeclaration`, `NestedDeclaration` and `SourceSymbol` carry `endLine`, and `MemberDeclaration` carries `kind`. `orientAround` takes the lines asked about and returns `lines`, each holder with its `depth` and each line with whether its file `changed`.
- 49657d3: Each timed statement records what surrounded it as it ended

  Beside a statement's time, a cut case under Vitest, Jest or Rstest now keeps
  the machine's 1-minute load average and free memory, the test process's
  resident memory, and the nodes the statement added to a jsdom or happy-dom
  page. A figure the realm cannot read is absent, never 0: Windows reports no
  load average, and a realm without a page adds no nodes. `variance story`
  prints them under each statement it explains from the record, and `variance
  ask slowest-tests` beside the slowest statement of each case, as `as it ended:
  load 16.25, RSS 300 MiB, 0 MiB free, 31 nodes added`. Each is one reading, and
  nothing selects, caches or judges a test by it.
- 2305369: Map search candidate files before opening names

  Use `variance ask search --query "retry payment" --map root` to group every
  candidate file by code-map area and dependency layer. Follow emitted group
  drills through areas and packages to files, retaining near-match qualifications
  and unread frontiers. `--format json` includes the map as `candidateMap`.
  The optional view leaves default detailed search unchanged.
- 19dd7f4: `variance ask test-claims` (`docs_test_claims`) holds one test against what it
  says. It lists its claims, which are its name and, when the run kept an Eyes
  journal, the steps and assertions it made in order. It then lists the
  functions it ran, with structure counted apart, and what it adds: the tests
  that ran the same regions, structure aside, its pieces and wholes, and the
  regions only it enters. Last come the regions of the functions it entered that
  it did not take — a branch, a case, a loop body, a handler — each with whether
  another test takes it. It runs nothing and reads no source.

  The `variance-testing` skill gains the step that uses it: judge each claim in a
  test's name against what it ran, then choose one of five actions, from `keep` to
  `delete`.

  `recordedSteps` from the new `@variance-authority/mcp/recorded-steps` entry
  reads one recorded case's steps and assertions from a record, by the case's id,
  in the same form `variance_test_attention` prints them. Each suite `testsRan`
  returns now names the `recording` it was read from. Each case a journey answer
  names carries its `id`, and each region `testsRan` returns says whether it is
  `structure` and whether the test entered the function it is written in
  (`functionEntered`). `@variance-authority/eyes/archive` exports
  `parseJournalRow`, which validates one journal a record keeps, named by its
  case and attempt.

### Patch Changes

- e40695e: Bare `variance ask` prints each question in two lines: what it takes, and the
  first sentence of what it answers. The listing is about half its former size.
  A question's whole description is the one its MCP tool carries at `tools/list`,
  which the listing's footer names.
- 6c262c1: A name a file only binds is no longer reported as declared there. `symbol` and `uses` said "declared, not exported" of a name a file destructures out of a value, such as `const { A } = require('./a')`, and of one set to a whole module, `const a = require('./a')`. They now say "bound, not declared", after the files that declare the name and without counting among them, and when nothing else answers the name, the answer says that no file declares it and lists the files that bind it. A file that both binds a name and declares it, such as a type beside a destructured value, is answered at the declaration. The file set `symbol` gives to `intersection` no longer holds a file that only binds the name. `classify` names no such file as the one that declares it, whether or not the file exports the name. `symbol` and `uses` answer an exported name as exported, as before; one set to a whole required module has kind `binding`, where it had `const`.

  `variance index` rebuilds the source index once: its format version is 51, in which a top-level name set to a `require` of a constant specifier has kind `binding`.
- e9b069b: `ask classify` and `docs_classify` look up the files a request spells: a path
  from the workspace's root, and a file's name with its extension, each listed
  with what the file declares. A path that names nothing is read as the words in
  it, as before.
- eccc809: Make `ask classify` read the published source snapshot for file-name matches,
  declarations and area ranking. Classification no longer lists live Git paths
  or rereads manifests for discarded metadata, and never refreshes the index.
  Run `variance index` explicitly when a new snapshot is needed.

  Mark identifiers whose snapshot lookup was unavailable as not looked up, rather
  than claiming they name nothing.
- 7823f2b: `testCompositions` names the tests alike instead of counting them: `alike` is
  now each other test that ran the same regions, structure aside, as a
  `JourneyCase`, in recording order; a test that ran only structure is alike
  every other test that ran only structure. `docs_test_composition` lists them under
  "Alike". Each region
  `testsRan` returns now says how many other tests entered it (`others`) and the
  smallest of those journeys (`smallest`). A region the test entered that no
  other test entered is its alone, and a region it passed by that no other test
  entered is one no test takes.
- 25aa00a: A `grep` start point that answers nothing is answered from the folder around it that does

  `variance ask grep` and `docs_grep` asked with one start point that is not
  found, or that reaches no match, say so in the first line and list the lines that
  match from the nearest folder around that path with one. The folder always holds
  the path and is never the root, and the exit code is as it was. An answer asked with several start points, with
  `limit` or with `offset`, around which no folder has a match, or whose path has
  a `.` or `..` folder in it or a `*` other than a last `/*`, is unchanged.
- 06e9880: A `grep` answer past 20 lines says where they are

  `variance ask grep` and `docs_grep` asked with a start point answer more than
  20 matching lines with the nearest 10 of them, then the folders and files that
  hold them all: at most 10 rows, most lines first, whose counts add up to the
  total. Where one folder holds most of the lines in more parts than there are
  rows, the widest parts have a row each and the others share one. The answer
  names the `limit` that lists every line and, with one start point, the
  `discover` question that lists the files of the first folder or file, where
  `discover` lists the same files. An answer of 20 lines or fewer, or one asked
  with `limit`, is unchanged. Asked with `offset` and no `limit`, or with `test`,
  it shows 20 lines in place of 200 and counts the rest.

  `Tree.scopedGrep` is required, takes `limit` and `offset` only where the caller
  said them, and takes the caller's `shell` in place of `offsetFlag`.

  Where an answer spells a question from its inputs, a flag is joined to a value
  that starts with `-` with `=`, so the printed command runs as it is. The
  commands `search`, `packages` and the dependency answers print are quoted as
  the others are: `,`, `%` and `#` stand plain, and an empty value, one that
  starts with `#` or `=`, or one that holds `^`, which zsh's `extendedglob`
  expands, is quoted.

  `@variance-authority/mcp/tools` exports `shellWord`, the quoting these commands
  share.
- d4f610e: The MCP tool definitions are shorter. Each says what the tool answers, what it takes and when to pick it over its neighbours; the layout of each answer is left to the answer and the skill references. `tools/list` on `variance-authority-help .` sends 19,929 bytes for its 19 `docs_*` tools, down from 34,766, and `variance serve` sends 32,577 bytes for its 34 tools, down from 48,186.
- cb233df: The `variance` executable answers `ask symbol --name` and `ask uses --name` itself for a name files export and no entry publishes, where it started Node before: one export or several, an export passed on from another file, a renamed import, a type-only export, the members of a class, an export nothing imports, and a file imported by path that exports more than the name asked. Over 600 questions asked of a large monorepo (300 names, each asked of `symbol` and `uses`), it answers all 600 itself, where it answered 322. `ask uses --name Button` there takes 0.12 s, where handing it to Node took 0.34 s.

  Its answer is the one Node gave, but for an import by path that reaches no one declaration: one whose file exports no declaration of the name, and one the source index resolved to no file, as in a checkout whose packages are not installed. Both are listed apart, credited to no declaration, where Node credited the first to the first declaration it read and the second to the declaration its package name led to. `ask uses --file` on a file whose export the source index binds to no declaration says so and exits 2.

  `docs_symbol` and `docs_uses`, asked through `variance ask` or over MCP, answer from the same Rust code as the executable. They read the source index of the checkout they are asked about: a host that names no checkout, holds no snapshot, or has no source index is refused, where it got an answer read from the TypeScript the host held; on such a host, start the MCP server with a root and run `variance index` there. An answer the index cannot give says why, in the same words through either entry, and the executable never hands `symbol` or `uses` to Node for it: a store published for another checkout or that does not read, `GIT_DIR` or `GIT_WORK_TREE` set, a configuration that does not parse, and a checkout path that is not UTF-8 are refused with exit 2.
- e0b8f25: `ask intersection` refuses an `intersection` inside another by saying so, and asks for its questions in the outer one, instead of claiming `intersection` answers no set of files.
- 97f6a31: A text answer that says which record or report it read no longer prints the
  absolute path of the cache file. That covers the `record of "<suite>":` line of
  `covering` and `select`, the `report:` line of `ask`, the `--since` heading of
  `covering` in `text` and `refs`, the empty whole-file `covering` answer, the
  `covering --cases last` line that says no run came before to compare, and
  what `ask orient --files` says of its recorded cases and the source index. The
  text names the record by its line, its commit and whose it is. The path stays
  in the structured answers: `from` under `covering --format json`, and
  `journal.at` under `select --format json`.
- 0bf3d1e: `ask orient --files` lists what a file declares, however many names it binds and does not export before them. A name a file only binds, such as `const { A } = require('./a')` or `const a = require('./a')`, took one of the 40 rows, so a file that opens with more than 40 of them showed none of its functions and classes. Such a name now takes no row unless the file exports it, and one line counts the names bound and not declared. A file that only binds names says that it declares nothing at the top level, with that count. `FileDeclarations` carries the count as `bound`, and `exportsKept` says whether the index kept the file's exports. `ask classify --query <path>` reads the same outline, so it lists more of the functions of a file with more than 400 top-level names.
- 9b1c890: Each landing in the runs record names the class of machine its run ran on: the CPU and architecture, the OS, the cores (with a Linux cgroup CPU quota beside them), the memory (with the cgroup limit), Node, the CI image where the environment names one, and the workers Vitest, Jest or Playwright ran in. Each field is absent where unknown, and none names a host. A fold of shards keeps each shard's machine, and `variance ask slowest-tests` ranks files once per class of machine rather than across them. Selection never reads it, and it enters no cache key. `recordExecution` takes `workers`.
- e183e4e: Reuse search matching for the file set and text within one synchronous question.
  Later questions read current recorded test cases. Files-only searches defer
  import counts and declaration-location lookups until text is requested.
- 4767959: Expose complete intersection file membership to callers composing questions, preserving evidence and unread notes alongside the existing text answer.
- ad0f05d: Preserve unread declaration and member coverage in canonical symbol and uses file sets, including batched symbol questions and intersections. A partial reading now keeps its qualification beside the files it found.
- fb3af6e: Keep the ranked area's directory and the caller's import scope in `ask classify`'s next lexical question. The printed intersection uses existing search and directory-membership questions, preserving every supplied start point.
- baa6fbf: `ask search` shows an exported name where it is declared and where it is published from. A name a barrel passes on was shown at the barrel with `(+2 more files)`, which hid the declaring file; on Kibana, `ChatCompleteAPIResponse` read `inference-common/index.ts:8 (+2 more files)`. The row now names the declaration's file and line, then `· exported from` the file other packages import it through, `export *` included.
- 38bed6e: When a package's candidate files overflow one page of `ask search --map`, the page groups them by the next directory and lists the files sitting directly in it. Before, it split them by one more character per drill. Files that all sit in one directory still split by name.

  With no `--limit`, a map page now holds as many groups as fit its text, up to 50. Before, a page of 50 long groups was refused as over the text budget.
- 6aab121: `ask search --map` now explains a missing, unfolded or stale code map the same way `ask orient` does: it names the source index and says that `variance index` folds the map.
- 921f70f: Preserve unread source coverage in canonical search file sets and composed answers. Skipped or unavailable declarations, unsupported members and unresolved import scope remain explicit beside known matches and empty results.
- c792538: `search`'s file set says when a suite's recorded cases could not be read. A suite whose record is there and does not read, and a root config that cannot name its suites, now put `No recorded case … was read: <why>.` in the file set's `unread`, beside any matches as well as beside none, and `intersection` carries it. A suite with no record, or a record that kept no cases, leaves the set complete, as before. The text prints that line where it did, under an answer that found nothing.

  A record whose header does not read is named unread with the reader's own reason, in `search` and in `orient`'s recorded cases, where it was reported as `no run kept its cases there`, the words for a suite that never recorded. A header reads when a record reader would open it, so one that parses but lays out sections the reader refuses does not. `keepsCases` now answers `undefined` for that file, and `false` where no record is there or its header lists no case index: a caller that stored its answer as a `boolean` takes `boolean | undefined`, and a caller that only branches on it takes the branch `false` took. `keepsEyes` and `withoutCoverage` answer `false` for that file, as the reader refuses it. Such a suite is marked `unreadable: true` in `recordedCaseNames` and `recordedCases`, and in `search --format json`'s `tests.unread`.
- 484e8c0: Read published declarations without decoding unrelated entries

  Exact-name symbol and uses questions select published entries from the store's
  existing rows. Signatures, documentation and import sites are decoded only for
  the declarations and import aliases the answer needs.
- c92692b: The last line of a `variance ask` or `docs_` answer that was read without looking at the files now says what that means for the answer. It was "Snapshot <time>, not compared with the checkout: run `variance index` if files changed since." and is "Snapshot <time> may miss later changes: run `variance index`.", with the reason in parentheses where the files were to be looked at and could not be.
- e456cf2: `uses` and `discover --imports` follow a variable the file writes again. `let m = await import('./a')`, then `m = createStub()`, then `m.foo()` listed `foo` as read off `./a`, though `m` no longer held it, and `if (offline) m = await import('./b')` before `m.foo()` listed `foo` off `./b` alone, though `m` may still hold `./a`. A read off such a variable is now listed for each module a write that may reach the read put there, and for none after a write of something else on every path. A write in a branch, on the right of `&&`, `||` or `??`, in a `??=` or on its right, in an optional call's arguments, or inside a loop, a `switch`, a label or a `try`, which a jump or a throw may leave from anywhere, adds its module beside the one held before; a write inside a function may run at any time, so its module stays held from that write on; and a read inside a function, or a type query, reads each module the variable was given above it. The same holds for a variable a `require` loads.

  `variance index` rebuilds the source index once: its format version is 53, in which a read off a variable the file writes again carries the modules the writes that may reach it put there.
- 5919be7: `uses` and `discover --imports` list a name read off a module that CommonJS code loads with `require`. `const { A } = require('./a')`, renamed or not, `require('./a').A`, and `const a = require('./a')` with `a.A` read after it were no use of `A`, at the top level or in a function, so `uses` said that nothing imports a name whose only readers are such files. Each is now listed on the line that reads the name, as a read off an awaited `import()` is. A `typeof import()` cast written on a `require` no longer decides which module it reads: the `require` does. A `require` whose module goes on whole, held or in place, as in `module.exports = require('./a')`, is listed as passing the module on whole. A `require` of a computed specifier, and another object's `require`, still record no name.

  `variance index` rebuilds the source index once: its format version is 52, in which a request made with `require` carries the names read off it.

## 0.35.0

### Minor Changes

- 0fcfe8f: `variance ask classify --query <words>`, and `docs_classify` over MCP, say which words of a request are, whole, a package on the code map, an entrypoint or an exported name the workspace publishes, each with its package's area and dependency layer. A private package that publishes nothing is still named. The words that name nothing are listed on one line. Without a code map the answer names `variance index` and classifies nothing; a map folded from an earlier source index says so.

  `packageLayers` gives each package's `area`: the innermost area of the code map whose page lists it.
- 99f3ac3: `variance ask classify`, and `docs_classify` over MCP, rank the areas of the tree a request's words point to after its entities, ten at most, best first: a directory of at most 500 tracked files, scored by the words its path, its files' names and the top-level names its files declare, exported or not, hold, a word held by fewer areas counting for more. Each area names the package on the code map nearest at or above it, with that package's area and layer on the code map. A request that names no declared name, as most do, still points somewhere, and `search` is asked next from the best area that declares a name, or from the start point the asker said. `--from` and `--to` rank only the files a start point reaches along the imports: in a monorepo of many products, a product's folder and the shared code it imports, in a nested workspace whose members reach beside its directory as in any other.

  `saysStartPoint(input)` says whether a call named `from` or `to`, the `wants` of every tool that takes a start point. `saturation(held, length, total, rows)` is the BM25 saturation of a term's count in thousandths, which `search`'s described rows and `classify`'s areas share.
- bc5b496: `variance ask discover`, `grep` and `intersection` take `--offset` (`offset` over `serve` and MCP). When an answer has more rows than its page, it ends with how many remain and the offset that shows the next page, ``2023 more not shown; `--offset` 50 shows the next 50.``, instead of pointing to a higher `--limit`, which showed the whole list again. A page that does not start at the first row says which rows it shows, `Rows 51–100 of 2073.`, and an offset past the last row says so. `ask grep --test` pages each suite's ran, not taken and written lines as one list. `ask stack` writes the same lines, so over `serve` and MCP it names `offset` rather than `--offset`. Questions whose answer holds several lists, such as `symbol`, `uses` and `search`, keep `--limit`.
- d8fc22e: `ask classify` ends with the source files the request names, each with up to eight functions and classes it declares, exported first, under a line saying they are the answer, or the answer to their own words when other words are left; an exported name is looked up for the files it names too; a word naming only tests or stories gives way to its declaring source file; under `--from` or `--to` only the files the start point reaches are named; a file with nothing to list gets a row saying why. The block reads the source index alone, so it holds in a checkout git cannot list. A word that names a file is no longer asked `orient --files`. `@variance-authority/sense` exports `declarationsOf`, what files declare read from the source index without a listing of the tree.
- 62c74b1: `variance ask classify` names a word shaped as an identifier — `ModuleLoader`, `child_process`, `utf8` — that is no package, entrypoint or published export by the lines `variance ask symbol --name` names as declaring it, as `declared lib/internal/modules/esm/loader.js:110`, and by the tracked file whose name before its first dot it is, as `file lib/child_process.js`. Ordinary source comes before tests, then the file more files import; three of each are shown and the rest counted, each in the package on the code map nearest above it, or in no package. A checkout with no manifest is no longer answered with the map alone. A plain lowercase word is never looked up so. The workspace tree gains `importers`, how many files import each of a list of paths, and `@variance-authority/sense` exports `filesNamed`, the tracked files named by a base name.
- 70ef974: `discover --imports`, `--declares` and their `--except-` sets are answered by one pass over the source index's parses, on every core, rather than by building every file's names for JavaScript to filter. A file is turned into a row only when it matches. A `--declares` pattern is now read in the syntax of Rust's `regex` crate, which has no lookaround or backreferences; a pattern it cannot read is refused with its reason.

  An MCP host that hands `discover` the tree and the checkout now gets its name sets answered, and so do `variance serve` and the help server, which hand it the published index their generation was read off through `serve`'s new `sourceIndex` option; before, they were refused because no names were read with the tree. A tree read under some directories answers its name sets from its own files only.

  `namesFilterOf` is added to `@variance-authority/sense`, and `readSourceParses` with `IndexedParse` is removed. `@variance-authority/mcp` no longer exports `readIndexedNames`, `namesOf`, `DeclaredName`, `FileNames`, `ImportedName` or `SourceNames`, and a tool invocation carries `sourceIndex` — the index the tree was read from — in place of `names`, and a `Tree` read by `readTree` names that index as `index`. `@variance-authority/help` replaces `readGenerationNames` with `generationSourceIndex`, and `readNamedTree` no longer takes the question's input.
- cafa7c9: `variance ask not-run` names each check a Playwright test declared and an attempt passed without executing: `expected check <id> did not execute in case <name>`, with the file and line of the case and its project, so a test that passed without its check is told apart from one that checked. A test declares a check with the annotation `variance:check` and runs it as a step of the same title. The reporter records the checks each attempt entered and the scope the run was asked for — projects, `grep`, shard — and a run stopped before Playwright ended it names no check missing.
- 6309f47: `variance ask orient --files <file>` lists what each file declares at its top level, from the source index: the line, the kind, the name, and `exported` when an export of the file binds it. A class's, an interface's or a type's members follow it, one row per line that declares them. Members are read from JavaScript and TypeScript only, and a file in another language says so. A file shows at most 40 declaration and member rows, and one line counts the declarations and member lines it left out. A file the index holds without its declarations says so, rather than reading as one that declares nothing. The MCP `orient` tool gives the same answer, and `orientAround` in `@variance-authority/sense` returns the declarations beside the packages and external dependencies.
- 6e4ecc9: `ask search` and `ask symbol` take `--limit`

  `--limit <n>` sets how many rows each list of the answer shows, so a cut list can be read whole. MCP clients pass it as `limit` to `docs_search` and `docs_symbol`. Without it, each list keeps its own cap. For `search`, that is 40 published names, 20 installed ones, 25 of each other kind, and 15 loose or described ones. For `symbol`, it is 5 declarations or members of each kind, and 100 installed declarations. `--format json` applies the same caps.

  Every line that counts the rows left out now says that a higher `--limit` shows them. In `symbol` it keeps what it counts: "2 more declarations of `keyOf` not shown." now reads "2 more declarations of `keyOf` not shown; a higher `--limit` shows them.". In `search`, whose lists are headed, "24 more matches not shown." now reads "24 more not shown; a higher `--limit` shows them.". Without `--limit`, the rows and the counts are unchanged. When `ask uses` finds no declaration of a member, its list of the containers that lack it takes `--limit` the same way.

  `@variance-authority/mcp/tools` exports `notShownPast` and the `Rows` a cut line names, and `notShown` takes `rows`.
- d892bd2: Answer source searches without a speculative candidate pass

  The CLI and help binary count published importers lazily during the requested
  search, using the workspace value already opened with its search index.

  `readSearchForAnswer` returns that value as `help`. Callers using the removed
  `SearchReading.value`, `ValueRead`, `countingShown` or `ShownCounting` API should
  use `reading.help` and `importingOf(reading.help, root)` from the tools export.
- fa7ed19: `variance ask symbol --name a,b,c` answers each name in the order given, the way it answers one name, with a blank line between the answers. A name nothing declares gets the answer it would get alone, in its place, and the other names still answer. A list in which no name is declared is refused the way one such name is refused. The MCP `docs_symbol` tool takes `name` as a list of names and answers it the same way; its schema also advertises one name as a string, so a client that checks calls against it still sends `{ "name": "PaymentRetry" }`.
- d0864cd: The questions are published by the native addon, with no name or use passing through JavaScript

  `variance index` publishes the questions in one native call, `HelpReading.publish`. It joins each opening's names with the uses that reach them, reads every README a mention needs once and in parallel, and encodes the store from what it already holds. Before, the addon handed every use and every declaration over to JavaScript to be joined, and JavaScript handed the result back to be encoded. `HelpReading.usage`, `names` and `encode` are gone, along with the `HelpEncode` type; `PublishedName` and `ReachedDeclaration` stay in `@variance-authority/sense` as the shapes the walk hands to the join. The published store is byte-identical. The `reading the signatures and comments of the exported names` step is now part of `publishing the questions`.

  The walk with no index, `readHelp`, moves from `@variance-authority/package/help` to `@variance-authority/help` and runs the same native join, so the rule is written once. The addon encodes the walk's whole store in that call, imports past an entry and export list included, and a search is opened only from a store, so no second encoder remains in JavaScript. `assembleHelp`, `reachedFrom`, `passedOn`, `readMention` and `readmes` leave `@variance-authority/package/help`; a README mention is read by `readmeMention` in `@variance-authority/sense`.

### Patch Changes

- ae732b1: `variance ask discover`, `intersection`, `grep`, `uses` and `symbol` answer in fewer lines and say each fact once. Each answer opens with the answer: `673 files in all of them, nearest first:`, `15 matching lines in 4 files, nearest first:`. `discover` gives one row per file, with its import counts before the path; the chain tail every row shares is printed once as `chains end: …`. `grep` lines and `symbol`'s `Members:` share one grouping: a file with one line is `path:line: text`, and a file with several is its path, then `  line: text` under it. A `uses` row under a heading that already names its package or its file leaves the package off. A `symbol` local name whose declaration the answer already gave says so in one line instead of answering it again. Notes come on trailing `note:` lines, before the paging line and the snapshot.
- 43a695d: `ask` brings the source index up to date and reads its records, rather than scanning the whole checkout before it answers. On a warm checkout, a question after a one-file edit reads that file again and nothing else. `--changed-file` still asks for a new generation now, and an empty list still keeps the one published, but a list no longer narrows the read: the index finds what moved from Git and reads those files again, listed or not.

  An MCP host's source tree is read the same way: the index is updated, then read, and a start point's names come from the parses it holds. Without `index` it now writes the checkout's own source index, and a tree whose index cannot be written is refused rather than answered from memory.

  `scanRelations` and its `ScanOptions` are removed from `@variance-authority/sense`, with the scan caches it took: `openSourceIndex`, `openParseCache`, `openRecordCache`, `memoryRecordCache` and their types. The update does not take the scanner's `tsconfig`, `conditionNames`, `largestFile`, `digests`, `parsed`, `indexed`, `stores` or `changed` options: it reads the tsconfig `variance.config.json` names, the default conditions and the files Git says moved. Read a checkout with `updateSourceIndex`, then `readPublishedSources`, and narrow its records to your directories with `sourcesWithin`. `readPublishedSources` now also returns `indexed`, each file's parse with the target of every request it makes.
- a193258: `variance ask search` answers in fewer lines. When the repository answers, the installed names and the packages that describe your words each use one line with up to five names; a larger `--limit` shows more names while keeping those lines compact, and the line saying no installed name matched is left out; a suite whose recorded cases were not read is reported on one line, and only when the repository answered with no row; the near-match and loose headings are one short line; and an answer holding a row of this repository ends with `Next:` and the question for its first declaration, or for its first recorded test case when no declaration answered, spelled as you ask: a command in the shell, a tool and its input over MCP. Each list shows at most 20 published rows and 10 of every other kind unless `--limit` says more.
- d073d10: `ask search` (and the `docs_search` MCP tool) no longer drops the repository's own wording when a question of two words or more is matched somewhere as written. At most five near matches now follow the direct answer: names and files that hold most of the question's words, the rarer words counting for more, each labelled with the words it holds and leaving out what the answer already shows. When nothing matches as written, the near matches lead, as before. Their heading now opens with `Near matches, not exact:`. A one-word question that is answered gets no near matches, and the loose section still appears only on an empty answer. For example, `code layers` on this repository used to print one weak export and two test titles, then installed packages that hold only `code`. It now also lists `PackageLayer`, `packageLayers` and `LayerMoves`.
- 008ce13: Keep exact-name classification focused on its direct questions

  `variance ask classify` skips lexical area ranking when every query word is
  recognized and no `--from` or `--to` is supplied. Package, entrypoint and export
  follow-ups remain available. Queries with unrecognized words and explicit start
  points retain area ranking.
- fcdde76: `ask classify` names the file that defines a declared word, not a file that only destructures it from another: `symbol` reports such a top-level name with kind `[binding]`, and classify's named-file block leaves those lines out. A word only bound, and defined nowhere, gets no declared file. A parse read back from a kept index no longer drops a JavaScript file that declares a top-level `let`, `var`, `using` or binding.
- 3f156b3: `ask classify` ranks its areas, and `ask containment` finds the trees holding source, in the addon: the files `HEAD` holds are listed and kept in Rust, and only the ten areas, or the trees, cross to JavaScript. `@variance-authority/sense` exports `classifiedAreas` and `pathKinds` in place of `trackedFiles`, which handed every tracked path to the caller: `pathKinds(packages, extensions)` reads a path's package, tree, and whether it is a test or source by one rule in the addon, `.of(files)` for a commit's files and `.sourceTrees(root)` for the trees `HEAD` holds source in. `packageOwner` and `isTestPath` read that same rule. When git cannot answer, the refusal names the command the addon ran and what git said, as `` `git ls-tree -r -z --name-only HEAD` said: fatal: … ``. `Tree` in `@variance-authority/mcp/tools` gains `walk`, the addon-held walk a question over every file it reached is handed.

  `rarity` and `saturation` are defined once, in the addon. The area ranking uses them there, and `@variance-authority/mcp`'s functions of those names call them through sense's new `rarityNative` and `saturationNative`.
- 7044b21: Print discovery paths once per evidence group

  `variance ask discover` prints each file as a heading, with line numbers and
  evidence text beneath it. Numbered evidence lines no longer repeat
  the heading's path. Matching, order, limits, counts and warnings stay the same.
- 71a1b02: `variance ask discover --imports <file>#<name>`, and an `intersection` crossing it, no longer read every file's names when each `imports` and `exceptImports` operand is a name out of a repository file: the source index answers those alone. On a generated 264,000-file monorepo the question took 0.5 s and 1.6 GB peak instead of 7.5 s and 4.9 GB.
- 9dd8bae: `ask classify` now includes words from nested directories when ranking areas, so feature names in a directory can identify its containing area even when its files have generic names.
- 0d30371: `ask orient --files` shows three declaration entries per external dependency
  and counts the rest. Its printed `--declarations` command expands every entry
  without changing import evidence or the index.
  The expansion is spelled for the calling CLI or MCP surface; standalone CLI
  boolean switches are read from the shared question schema.
- 03a11a1: A path question walks the published source tree in the addon, and no file list crosses into JavaScript

  `ask discover`, `ask grep` and `ask search` with `--from` or `--to`, and the MCP `locate` start point, read the published source tree through `SourceTree`, a native handle the addon opens over the segment it writes. The walk, its distances and chains, the files a start point names and the unresolved files are answered there; JavaScript receives only what was reached. `openSourceTree` and `sourceTreeOf` are new in `@variance-authority/sense`.

  In `@variance-authority/mcp/tools`, a `Tree` no longer holds `files` as a set: it answers `size`, `has`, `files()` and `entries`, and `unknownFiles()` names its unresolved files. `decodeSourceTree`, `treeAtWorkspace` and `treeFromRelations` are gone: `publishedTreeOf(bytes, root, workspace)` opens published bytes, and `treeOf(records, root, workspace)` takes the workspace itself. The half-hop cost, `hopsFrom`, `hopsTo` and the `hops` field of a scope, is removed; nothing read it. Answers are unchanged.
- 80c3fa8: Intersection answers now label near and loose search candidates for each operand. File-set producers can supply a qualification that composition displays with their evidence. Candidate membership and pagination are unchanged.
- 3f156b3: Count private top-level declaration names in `ask classify` vocabulary lengths,
  including names unrelated to the request, so changing export visibility alone
  does not favor an area with the same declaration names.
- 931d703: Lead search answers with exported matches when none is published

  `ask search` and `docs_search` open with the exported match count when no
  published name matches, with publication status stated beside the count.
- f524a0a: Keep the same search candidates inside an intersection

  `variance ask intersection` now retains the files found by every evaluated
  section of a search, including private declarations, members, nested functions,
  import aliases, recorded test names and described or loose candidates. Matches
  beyond display caps and other matching files of a grouped name remain eligible.
  The search's scope, matching rules and standalone output stay the same.
- 882b34e: Keep installed and describing-package names compact when repository matches are present, including when `--limit` is supplied.

## 0.34.0

### Minor Changes

- 2794c66: `variance ask` and `variance-authority-help` answer a source question from the generation `variance index` last published, at any age, and do nothing else: they no longer look at the files an answer rests on, refresh a generation over an hour old, or build one when none is published. After an edit, run `variance index`, then ask. With no generation, a question refuses in one line that names `variance index`. `ask discover` and a report question's start point read the file tree and its names from that generation too, instead of scanning the checkout. On Kibana, `ask symbol --name HttpServer` after a one-line edit to the file that declares it went from about 6.6 s to the unedited time. `--just-answer` leaves both commands, since it is what they now always do; `variance serve` and the help server keep it and their one-hour reuse. `--changed-file` and `--taint-file` still ask for a new generation by name.

  `refusalFooter` in `@variance-authority/help` takes `(at, unseen)`: its `caught` argument was always undefined once `ask` stopped looking again.

  `readGenerationNames(help, root, index?)` in `@variance-authority/help` reads every file's names off the source index a published value was read from, spelled as its tree spells them, including a workspace whose members sit beside its directory.

## 0.33.0

### Minor Changes

- 90114df: A case times its statements under Vitest, Jest and Rstest: every line of the
  test its body ran keeps its time in microseconds on the real clock, with a
  loop's runs summed and hooks left out. `variance ask slowest-tests` prints the
  slowest of them under each case it lists, with its share of the case.
  `cadence: false` turns it off, and a record written before it reads every case
  as untimed.
- ae9262c: `ask symbol --line <file>:<line>` ranks the declarations of a name by how closely the tests that entered each match the tests that ran the line. The ranking is overlap of recorded tests and does not establish which declaration the line called. Declarations entered by the same tests are marked tied. A line no recorded test ran, and a recording that cannot place the lines at the commit it ran at, say so and answer as without `--line`.
- 77bdb72: A name not found, and every other refusal of a source question, is answered from the generation the question read. It no longer rescans the checkout, rebuilds the dependency lexicon, or publishes a new snapshot first. Before this change, `variance ask symbol` or `ask uses` for an absent name took about ten seconds on a checkout of a hundred thousand files, and now takes about as long as a name it finds. When that generation was made before the question, the answer's last line says the checkout was not compared with it. A function written since then is reported missing until `variance index` runs or `--changed-file` names its file. A found answer whose files changed since its generation is still asked again of one made now, as before. This holds on `variance ask`, `variance serve`, `variance-authority-help` and its server. A server holding a generation, `variance serve` or `variance-authority-help`'s, reads the generation `variance index` published since on its next call, on the same connection and under `--just-answer` too, so the name is found without restarting it; seeing that one was published costs a read of the published value's head.

  `caughtUp` no longer takes a lexicon root, and its `again` reads a generation made now with no argument. `madeBefore` says whether a refusal's generation predates the question, and `readAgain` whether a server reads the workspace again before a call: when it holds nothing, a newer generation was published, or, without `justAnswer`, the one it holds has expired. In `@variance-authority/mcp`, `serve` hands `again` only an answer that `outlived` flags, never a refused call, and `answered` receives when the request started.
- 5493b83: `ask grep`, `docs_grep` and `discover --text` answer with no `rg` on PATH

  They ran the `rg` binary over the files a start point reaches, and a machine without it got an instruction to install ripgrep instead of an answer. The search now runs inside the native addon on ripgrep's own crates, so the pattern language, the BOM-sniffed encodings and the binary rules are ripgrep's as before. A ripgrep config file named by `RIPGREP_CONFIG_PATH` no longer applies, and a line that is not UTF-8 shows its text with replacement characters rather than `(not UTF-8)`.

  `ripgrepNative(root, pattern, files)` returns the matching lines of the files, as columns, in the order the files were given, and one complaint per file it could not read.
- b6f75d6: `ask grep --from` and `--to` walk the imports `variance index` resolved

  A scoped `ask grep` drew the import graph of the whole checkout at question time: every tsconfig and manifest read, every specifier resolved, every mock of every test resolved, to search the few thousand files a start point reaches. It now walks the source tree `variance index` publishes, and only ripgrep's search costs the area. On Kibana a search from one file whose area holds 14,686 files went from 10 s to 0.6 s.

  The published tree carries the modules a test loads for real beside its mocks (`vi.importActual`, `jest.requireActual`, a factory's `require`), resolved when the tree is published, so `ask uses`, `ask symbol` and `docs_search` with a start point reach them too, as `ask grep` did. Its format version moves to 2, and a tree published by an earlier version is read again.

  A `grep` answer now names the generation it was read from, and is asked again of the checkout as it is when a file of its area changed since; a file that just began importing into its area, or was written under a folder it starts from, waits for `variance index` or the hour.
- 734e044: `variance ask grep --test <file> [--name <words>]` searches only the files one recorded test entered, and marks each matching line as ran, or not taken with the branch or function the test did not enter. `testsRan` in `@variance-authority/sense` reads the same answer from the recording.
- 2e0e535: The questions `variance index` publishes are one binary store

  `variance index` and every question that publishes a generation now write one
  file beside the source index, `source-index.bin.help.bin`, in place of the JSON
  value `source-index.bin.help.json` and the search `source-index.bin.help-search.bin`
  beside it. `ask symbol`, `uses`, `search`, `packages`, `entrypoint`, `gaps`, the
  help server and `variance serve` open it in place and decode a name only when a
  question reads it. A generation published before this release is not read: the
  next question reads the checkout and publishes the store, and `--just-answer`
  refuses until `variance index` runs.

  A store that is there and does not open is named with the answer, as
  `The published value at … did not open (…); the checkout was read instead.`
  There is no longer a second file to fall back on, so the counts a search shows
  then are the checkout's, not the counts by published path.

  Breaking for code that reads the files itself. `@variance-authority/sense` drops
  `encodeSearch`, `exportedDigest`, `EncodedSearch`, `PublishedRows` and
  `SearchGeneration`, and exports `encodeHelpStore`, `restampHelpStore` and the
  `HelpStore`, `StoreMeta` and `EncodedStore` shapes. `HelpReading.publish` takes
  `packagesDigest`, and its usage no longer carries the imports by path, which
  the addon writes. `@variance-authority/help` exports `publishedHead`, the
  generation read off the store's head alone, and its `StoreHead`; an `Unopened`
  is always `published: 'value'`. A package's
  `Documented` in `@variance-authority/package/help` no longer carries `declared`:
  whether the manifests moved is compared by the digest the store keeps.

  `@variance-authority/core/segment` opens a segment's first bytes alone with
  `openSegment(…, { prefix: true })`: a header or column past them throws
  `SegmentCutShort` with the length that holds it. The store is a segment in that
  framing, so its head is read off its first bytes without reading the rest.
- a6b7aea: The record keeps how each attempt of a retried case ended. A runner that retries a failing case reports the last attempt, so a case that failed and then passed read as a pass. A recorded run under Vitest, Jest, Rstest or Playwright now writes one row per attempt of every case its runner reported more than one attempt of: how the attempt ended, in the runner's own word, and where the runner says them how long it ran and, for one that did not pass, the failure's message and its frame inside the checkout. Vitest 4.1 and Playwright say all of it; Jest and Rstest time no single attempt, and Jest names what an earlier attempt failed with only under `logErrorsBeforeRetry`. A case that ran once adds nothing, and its `stopped`, duration and limit are unchanged.

  `variance ask retried-tests` (`docs_retried_tests`) lists the cases whose attempts ended differently in the recorded run, each with its attempts and its limit, under the record's origin, commit and age. A record whose run kept no attempts says that they were not kept, not that no case was retried.

  A build older than this one refuses a record that holds the new `cases.attempts` section, as it refuses any section it does not know. No selection reads the section.
- c19d8a4: The documented surface is read off the index by one native producer

  Every publish of the questions — `variance index`, a first reading with nothing
  published, a reading with `--changed-file` or taints — now reads the names each
  entry hands out, the kinds they are declared as and the text of each
  declaration from the source index, in the native addon, beside the uses and
  the source tree. No parse row crosses into JavaScript, and the checkout is no
  longer scanned a second time when nothing was published before. An index that
  did not move still publishes nothing.

  A reading now always saves the index it scanned, because the value is read from
  it: `readWorkspace` drops its `save` and `saveIndex` options, and an index that
  cannot be saved is thrown as an `UnsavedRead` rather than answered from memory.
  `refreshWorkspace` reads the whole value again from the updated index instead
  of keeping the signatures and comments of the reading it was handed.
  `@variance-authority/sense` drops `sourceTreeOf` and `forwardsDigest`, and
  `readHelp` takes the entries to document and whether to draw the tree; the
  reading it returns hands over `names()` and encodes the store with `encode()`.
  The unreadable files are listed as the manifests' first, then the index's, each
  in path order.

  A scan of a directory git cannot list now keeps a record of each file it read in
  the index it is handed, under a shape no listed scan reuses, so the questions
  and the code map are read off its index as off any other; `digests: false`
  still keeps none.
- 68df956: `ask uses` answers from the imports the index resolved, and guesses nothing else

  `variance ask uses`, `ask symbol` and `docs_uses` no longer end with the files
  whose import the source index resolved to no file and that "could take the
  name", nor, for a name no file here declares, with the packages outside the
  workspace it is imported from and a `discover --imports` question. An import
  the index resolved to no file resolves to none when the question is asked
  either, so both lines were a guess at question time; the answer now lists the
  resolved uses alone. Breaking: `outsideSourcesOf` is gone from
  `@variance-authority/sense`, and `importersOf` no longer returns `unresolved`.

### Patch Changes

- bafb60b: A source file is read once, by the parse that indexes it

  The source index keeps the text of every doc comment, declaration head and
  member and export line an answer prints, cut from the source the parse already
  held, so reading a workspace and answering about it no longer open each file a
  second and third time to cut those lines out. The doc and head rules run in one
  place, the native index, and `@variance-authority/sense` exports `exportLine`
  for the line an export is written on.
  A file the parse could not read is recorded as unreadable rather than read again
  from JavaScript.

  An answer now prints a file's text as the index read it, also when the file was
  written since: the date line still says the checkout was not compared, and
  nothing of what the file holds today is mixed into it. The source index format
  moves to version 47, so the first command after upgrading reads the checkout
  once more.
- f48cf4c: `variance story --name` explains a test no story was recorded for from the
  record every run keeps: each line of its body in the order first reached, with
  its source, its time and its share of the test, and the functions it was the
  first to run, grouped by package, a hook's apart. It says when the test file
  changed since the record was written. A test with a story recorded still
  prints the story, as does an ask that names a `--project`.

  `ask slowest-tests` gives a statement's share of its case as `variance story`
  does, from the statement's microseconds, and prints its time to the nearest
  millisecond.
- 4417f78: `variance index` says when it kept the code map and the questions because the index and the manifests did not move, as it already did for the journeys and the dependency lexicon: `questions: kept at <time>, because …`. Each keep is checked before the read it would spare: the code map against the index's manifest alone, before any segment of the index is read, and the questions against the head of the store they were published to, before the store is opened. `publishWorkspaceFromIndex` returns `{ generation, kept }`, where it returned the generation. A store whose file is not the length its head declares, such as one cut short, is published again rather than kept. `publishedHead` takes the checkout's root before the index, and answers only for a store that root published and whose file is whole. An opened segment says the length its header declares.
- b8eb2c1: The READMEs and the `variance-authority` skill say that the source index does
  not yet read framework file formats or bundler-only aliases: Vue and Svelte
  single-file components are not indexed, the files an Angular component names in
  `templateUrl` and `styleUrls` are not linked to it, and an import alias declared
  only in a bundler's configuration does not resolve, where one declared as
  `paths` in a `tsconfig` does.
- 64b5265: `symbol` and `uses` read the rows a name names. A question about one name used to turn every exported name of the workspace and every import written by path into objects before it kept a few dozen; it now asks the store's reader for the exports written under the name, the exports of the files they sit in, and the imports by path that take the name, and decodes those. On a workspace of 107,000 files `variance ask symbol --name mount --just-answer` answers in 0.72 s where it took 1.15 s, and `variance ask uses --name mount` in 0.55 s where it took 1.04 s. No answer changes.

  `SearchIndex` gains `rows`, the reader those questions ask.
- d1cd471: One question opens the source index once. `variance ask symbol` and `variance
  ask search` about a name declared in many files read, checked and opened every
  segment of the index again for each declaration they followed; they now do so
  once per answer, however many readers the answer asks. On Kibana, `ask symbol
  --name mount` drops from 5.3 s to 2.9 s, `ask search --query mount` from 1.1 s
  to 0.56 s, and `docs_symbol` to a warm help server from 4.1 s to 2.0 s.
- be24c9e: `ask symbol` reads who imports a name once for all the files that declare it
  and that no entry publishes, default exports included, rather than once per
  declaration, with the same answer.

  `importersOf` in `@variance-authority/sense` now takes groups of
  `{ file, name }` pairs in place of files and one name, and follows each group
  as one question: its `uses` and `through` are in `groups`, one entry per group
  in the order asked, where they were at the top of the answer. A caller that
  passed `(root, files, name)` passes `(root, [files.map((file) => ({ file, name }))])`
  and reads `groups[0]`.

## 0.32.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.32.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.31.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.30.0

### Patch Changes

- edc6d7d: The README and the skill print `variance`, the command a package manager runs from the install, where they printed a runner that fetches another package when the install is missing.
- d3f353a: A parse of a tracked file enters the shared parse store only when the bytes it was made from are the blob git named for that file. A checkout whose file differs from its blob without git saying so — edited under `git update-index --assume-unchanged` or `--skip-worktree`, or changed after the listing was read — keeps that parse in its own index, so another checkout of the same blob no longer takes imports the blob does not have. A blob one checkout read as other bytes at any of its paths is not offered from that checkout at all, and a module read with `packs: false` is not offered. Parses read off disk whose bytes are the blob are still shared.

  A worktree's source index is built from nothing instead of from a copy of its primary checkout's index, which carried records of bytes that were not the blob into a clean worktree. Its first update reads every file and still parses none the primary checkout's update put in the parse store. `updateSourceIndex` no longer takes `primary` or answers `from`, `primarySourceIndexPath` is removed, and `variance index` in a worktree prints `source index built:` as in any checkout. An index named in the checkout's own cache directory, such as the one `variance docs` keeps for a workspace whose member list reaches beside its root, now reads the parse store too.

## 0.29.0

### Patch Changes

- 6f9f94a: `ask grep` and `docs_grep` answer a query that matches more than about 120,000 lines, where they had stopped with `Maximum call stack size exceeded`. `ask discover --text` and `ask intersection` answer such a query the same way.

## 0.28.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.27.0

### Minor Changes

- 7c87f4e: `variance ask containment` counts how far the commits of a window reached across
  package boundaries: the share that touched one package, and the share that
  edited a test in another package or in a test-only tree. Each figure is a count
  over its denominator, and `--format json` holds them all. MCP clients get the
  same answer as `docs_containment`.

### Patch Changes

- 1342d15: `variance ask symbol` no longer calls a name unpublished when its package declares an entry the reading could not follow to a source file, as a build output no tsconfig names. It says whether the name is published is not known.

## 0.26.0

### Minor Changes

- ce9c20a: `ask grep` and `ask discover --text` with no start point now say how to name one, the file or folder you are working in, and no longer send you to `rg`. A start point that says the root, as `.`, `./` or its absolute path, is refused as the root, not as a path the tree lacks, and `refusalFor` now takes the tree's root as its second argument.
- 73a2b55: `variance ask search` finds what `ask symbol` finds: a member by its name, by `container.member` or by the doc above it, a function inside a function by its name, and an import's `as` name. A member's doc span is now in the source index, so the index format moves to 40 and rebuilds once. A search that finds nothing says what it read: ``No export, top-level declaration or member of a class, an interface or a type in this repository, nor the doc of one, nor a function inside a function, writes `x`.`` A script that matches the old `No name in this repository` sentence matches the new one instead. As JSON, the answer gains `held`, `aliases` and `membersUnread`.
- 5f412f2: `ask search` lists the recorded test cases whose full names hold every word of the question, as a word, the start of one or its stem, each with its file, so a test is found by its title however it was registered. The list is what each suite's last run wrote, and the answer says which suite's cases were not read and why.

### Patch Changes

- dfb146a: `ask search` tells you to leave a word under three letters out of a description, where it has no stem, and to keep it when it spells a name or a phrase.
- c25f8ca: A search that reaches rows by one common word no longer lists them: a row is shown when the words it holds weigh at least half of the question, the rarer words counting for more, and a question of two words, one of which the repository never writes, is told as a none. Two common words can still outweigh a third word nothing holds.
- 6e54f50: The `search` tool description, the skill and both READMEs say that `search` lists
  candidates, not every match, and that `git grep -i <word>` prints every tracked
  line that writes a word. The skill no longer says that a `search` list with no
  "more not shown" line is the whole list.
- e9a86ac: A search row prints the sentence of its doc that holds the question, and a comment a blank line parts from a file's first statement is the file's banner, no longer read as that statement's doc.

## 0.25.0

### Minor Changes

- ea70ad3: `ask symbol` and `ask uses`, on `variance ask`, `variance serve`, `variance-authority-help` and its server, and `docs_search` over either server, look at the files their answer rests on: when one changed or went away after the generation, the question is read again before it is answered, so a renamed export is no longer given under its old name and a declaration, its members and each use `uses` lists are given at the lines the file holds today. The files are those that declare the name or pass it on, the entry that publishes it and each row `uses` lists, and for `docs_search` each row it prints with the entry and barrels that publish it, so a name a barrel stopped passing on is no longer called published. An answer whose files are unchanged keeps its `Snapshot <T>.`. When the checkout cannot be read again, or the read cannot be saved, or a file the answer rests on is saved during the read that answers it, the answer or the refusal stands and says it was not compared, and why, on its one date line. `serve` from `@variance-authority/mcp` takes `outlived`, which sends an answered call to `again`; `again` is given the call's arguments and may return `unseen`, which reaches the tool on `ToolInvocation`. `@variance-authority/help` exports `outlived` and `refusalFooter`, which gives a refusal the reason a look found. `variance-authority-help`'s server keeps no copy of a reading after a call, so a found answer's re-read fits the default heap. A generation now says when its read began, on `readStartedAt` beside `generatedAt`, and that is the time the files are compared with, so a file saved during the read counts as changed. `updateSourceIndex` answers it, `publishWorkspaceFromIndex` takes it, a refresh of `--changed-file` keeps the time of the read it refreshed and gives a listed file's names at the lines it holds now, with no generation to refresh the read is whole and the list is not used, and a value published before it is refused and read again once. A file written after the read gives no text of today's: a declaration and its members are listed by the names recorded, on every path including `--just-answer`. A read whose source index cannot be saved is dropped whole, so a value never pairs with the lines of the read before it. `refreshWorkspace` and `variance index` now keep a published name's entry only while what it was cut from is unchanged, so a declaration that moved or was rewritten, or an `export … from` that changed, the binding it imports included, is documented again; a generation records that on `forwardsDigest`, and `@variance-authority/sense` exports `forwardsDigest` and `HelpReading.exportedOf`. `Named` from `@variance-authority/package/help` gains `boundLine`.

### Patch Changes

- 75772a5: `@variance-authority/help` declares Node 22.15, the floor of the `@variance-authority/sense` it loads. On an older Node it installed and then failed at import.
- 764c65a: `variance ask uses --name` keeps naming every exported namesake of a published name after a second `variance index`, where it used to lose them on any run that found the same exported names. The snapshot's version moves, so a value a refresh wrote without them is read again.
- 43fd313: The docs print one way to connect an agent in a git repository with no config: install, `variance index`, an MCP entry that launches through `npx`, and a line that lists the tools. MCP entries no longer name a bare binary, which a client cannot find on its own `PATH`, and `variance serve` and `variance doctor` are named with the config they need.
- e223244: `ask orient` names the package of a file the source index holds no parse of, and says `outside index` for it: `README.md  variance-authority, outside index`. It used to print `not in the source index` in the package's place. A path no package was read for, such as one git does not list, prints `outside index` alone.
- 569d669: `variance ask slowest-tests` now says who is close to a limit. Each suite's
  answer opens with the record it read: whose it is, at which commit, how old. Then
  come the cases closest to their limit, each as its run and its limit, so 4.9 s of
  5 s stands above 40 s of 60 s, and then the slowest files and cases. `--over 3s`
  keeps the cases that ran at least that long, and `--from` and `--to` narrow all
  of it. The record gains a `tests.limit` column, written by the harness under
  Vitest, Jest, Rstest and Playwright, and `startRecording().finish()` takes a
  case's `limit` from any other runner. A case with no recorded limit is counted
  beside that ranking, and a record from before the column lists its cases by time
  alone and says so. A passing Playwright test that drives no page now has a row in
  the record, so its time and limit are read like any other case's.

## 0.24.1

### Patch Changes

- 3bf850a: `variance ask uses` names every other declaration of the name by file and line under its headline, so the count the headline gives is read as one declaration's.

## 0.24.0

### Minor Changes

- e10f8c8: `ask search` reads the words an exported declaration's signature writes: its parameter names, the type names they are written with, and its return type, a comment among them read as written, and nothing of a type alias, whose text after `=` is its body. They rank a declaration below the words of its name and its doc, so an undocumented `matchTrees(baseline: SemanticNode, candidate: SemanticNode)` answers "matching between baseline and candidate trees". A word only a signature holds reaches no declaration and shows none on its own. Each exported row of the Help value carries its `signature`; the Help snapshot moves to version 11 and the search index to version 5, so an older one is written again rather than answering without signatures.

## 0.23.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.22.0

### Minor Changes

- 31cd46d: A journey no longer places a call by its name. A method call on an object the source does not trace, and a `new` the source does not resolve, used to be drawn to the one function the case ran under that name, or to the first constructor it ran of a class so named. Both were namesakes, not targets: they now have no place, and `name-match` and `new` are gone from the ways a call is known. Journeys prepared before this are prepared again.
- 6b72cd6: `ask search` now prints, beside each published name, the places that import it and the packages those places sit in, counted as `ask uses` counts them: `imported in 5 places in 2 packages`, or `imported nowhere`. Before, it printed `2 packages, 3 imports`. That number counted only imports by a published path from other packages, but it read as every import. The rows a page shows are ordered by the count they print. Search counts only the rows it shows, and opens the Help value only when one of them is a published name.

  Without the Help value, and in `entrypoint`'s rows, the narrower count is printed under its own name: `3 imports by published path from 2 other packages`, or `no other package imports it by its published path`.

  JSON changes:

  - A published match carries `importedIn: { places, packages }`.
  - Its `packages` and `imports` fields are renamed `otherPackages` and `otherImports`.
  - The answer carries `importsUnread` when the source index did not read, so imports by file path were not counted.

  When the Help value is published but does not open, an answer that shows a published name says so beside the index counts it prints instead.

  Breaking for code that builds a `SearchReading` itself: it now requires `value`, a thunk that reads the Help value on demand. `countingShown` calls it.
- cbf1820: `ask search` weighs and shows a name through one of its rows

  A word in a doc weighs at most two thirds of the same word in a name, however short the doc.

  A name's weight is multiplied by how much of the question it writes, each word counted by its rarity, so a long doc that writes every word can sort before a short one that writes most of them.

  A word's rarity is counted once per name, declaration and file found, a name writing it when any of its rows does, and the mean doc length over the doc of every row found, so no name's weight depends on the row another name is shown through.

  A name published by more than one package or exported from more than one file is weighed and shown through one row, never several rows' docs added up: the row its words weigh most through, then the one whose doc writes more of the question's adjacent word pairs, then the first one the published or exported section would show.

  A name stays in the described section only when the row it is weighed through writes at least half the question's words; a name whose rows write that many only together is listed in the loose section, when every word finds it there.

  A name published anywhere is shown in the published section through a published row, whatever its exported rows write, and the described section weighs a name's rows before it asks whether they are published.

  The published and exported sections settle a tie between one name's rows by the doc's text, then what a published row declares or the line an exported row is declared on, then the file, where they used to settle it by where the index wrote each row, which follows package and file names.

  A published row has no line, so the file settles two published declarations of one kind under one doc.

  The exported section used to show a name through its first row by kind, then the first one written, even when another of its rows was the one whose doc opens with the question and ranked it; it now shows that row.

  With `from` or `to`, a name is counted, weighed, ordered and shown only through the rows of the area: a published row a file of the area imports, or an exported row of a file in the area.

  The published `SearchIndex` type no longer declares `publishedFile`, the file id of a published row.
- af1b275: `ask uses` lists the imports inside the declaring package apart, with the lines that use them, and the classes that implement a member

  The first line of `variance ask uses` counted every import of a name as one
  number, and the list mixed the imports inside the package that declares it
  with the ones from other packages. Both are now counted apart, `imported in 2
  places: 1 from another package and 1 inside @acme/lib`, and listed under
  `Source, inside @acme/lib:` and `Source, from other packages:`, and the same
  for tests and stories. `ask symbol` counts its places the same way. Each
  import ends with the lines its file uses what it binds on, `; used on lines
  4, 5`.

  A member of an interface now lists the member of each class that writes
  `implements` of it as an `implement`. An object that takes the interface from
  where it goes, such as `run({ deps: { readJourney } })`, writes no type on its
  line: the answer says so and names the declaration to ask TypeScript's
  go-to-implementation about.

  The source index moves to format 38: it holds the lines a file uses each
  import's binding on, and the `implement` members. The first command after the
  upgrade reads every file again.
- 1c40704: `ask uses` names the files whose imports the source index resolved to no file when one could take the name, since a use there is not listed. For a name no file here declares but a file imports from a package outside the workspace or a runtime module, the answer names each source and the `discover --imports <source>#<name>` question that lists the files; over MCP it names the command to run in the checkout, since `docs_discover` there refuses the question. A path alias such as `@/lib`, a `paths` or `baseUrl` mapping a `tsconfig` or `jsconfig` declares, and a package of this workspace are never named as outside sources; an unresolved one of them, or a `#` subpath import, is named among the files that could take the name. `@variance-authority/sense` publishes `outsideSourcesOf(root, name, index?)`, and `importersOf` carries `unresolved`. `@variance-authority/mcp/tools` publishes `conjoined`, which joins words as `a, b and c`.

### Patch Changes

- 9b5e111: A word a doc writes in a code span is found by that word

  The search file split a doc on spaces and punctuation. A backtick is neither,
  so a doc that wrote `@testOnly` in a code span held the word with its
  backtick still attached, and `variance ask search --query "testonly production"`
  never reached the name that doc describes. A backtick now ends a word in a
  doc, in a name and in a query, so that doc holds `testonly` and `production`.

  The search file moves to version 4. The first question after the upgrade
  names the earlier file as unopened, answers from the published value, and
  writes the search again beside it.
- 45ea59c: A default export is answered by a name, never by `default`. `export default function Badge` is `Badge`. An anonymous `export default function ()` takes the local name of the import nearest its file, so `import shout from './anon.js'` makes it `shout`, with every importer's own spelling listed beside its site, and every local name an import gives it answers it; when nothing imports it, the nearest export that passes it on under a name, `export { default as Thing }`, names it. A local name of a default says the declaration it imports, `imports shout (its default) as far`, and an export passing a default on says the name it passes on. Asked for `default`, `ask symbol` and `ask uses` answer only the default exports nothing names, never one passed on from a named default, and no longer list a default export's declaration as declared but not exported. The source index binds an anonymous default to its declaration, so its kind and signature are read like any other's; the index moves to version 39 and an older one is read again. Every export the package stage reads now carries `bound`, the name it binds in its own file (`default` for an anonymous default, none for `export … from`), so a declaration is keyed without reading the source index again; the help snapshot moves to version 10 and an older one is read again. The skill's workspace reference says how a declaration, and a default, is named.
- d2cc975: Seven docs say what their declaration does in the words it is asked for

  `ask search` now shows these among its rows: `snapshotValue` writes a test case's value as a snapshot file, `locateSites` turns a stack frame into its source line, `BlockKind` names the construct behind each region kind, and the Playwright Locator recording in eyes is documented. The lead of `testSelectionProbes` now says it is the Vite plugin whose `transform` hook instruments each module. The tool-order doc of `@variance-authority/help` sits on the tool list rather than on the wrapper that dates each answer.
- 15d7975: `ask search` reads a doc as writing a question of two distinct stems or more when one of its paragraphs holds them in order by stem, each as many words after the last as in the question, so `page sink` finds `eventCollectorSource`, whose doc installs "the page's sink", and a name declared without being exported is read by the same rule. A function word such as `of`, or a word under three letters, holds its place, so "a page and its sink" no longer writes `page sink`, either as a match or in how near the described names sort. `phraseOfNative` answers the phrase, and `nearOfNative` counts a doc's pairs by the same rule. When nothing matches, the answer says no name or doc writes the question, no longer "as typed".
- b6347b7: `ask symbol` and `ask uses` answer a name written as `Container.member` with the member that container declares, where they refused it as undeclared. A name a file also declares at its top level lists its members beside that declaration, where the declaration hid them.

  So does a name imported by the path of its file, and a published one. The first five member declarations are listed and the rest counted. When no interface, type alias or class body read declares the member, the answer names where the container is declared, or says no file declares it at its top level, since a namespace an import binds is not read as one. An inherited member is left to the go-to-definition of the container's language's type checker, and so is a member of an enum, a namespace or an object literal, whose bodies the source index does not read.

  A member a type alias declares in a literal its intersection or union joins, `type Options = Base & { index: string }`, is named a member of `Options`, where it was named a member of a type literal.
- f606d7d: A hint names what you can type where you asked

  An answer's hints were spelled for one surface and printed on both. Each is
  now spelled for the surface that asked:

  - From a shell, `variance ask` and `variance-authority-help` name an input as
    its flag (`--limit`, `--query`, `--from`), a tool as the command that runs it
    (`variance ask symbol`), and a whole question, such as the `grep` that finds
    an underscored name, as the command line that asks it.
  - Over MCP, the same hints use the wire's names: the input `limit`, the tool
    `docs_symbol`, and a question as the tool with its inputs. This covers the
    `search` and `grep` hints, the `--package` refusal, the operands an
    `intersection` names, and the line every listing (`costs`, `run_signals`
    among them) adds for the rows it left out. A `limit` refused from a shell
    names `--limit`, and over MCP names `limit`.

  The lexicon line of `symbol` names `variance index` as the command that
  publishes the dependency lexicon, on both surfaces.

  A tool invocation carries the shell it was asked from as `shell`.
  `@variance-authority/mcp/tools` exports the one spelling every surface uses:
  `spellingOf`, `verbOf`, `flagOf` and the `Spelling` type. `limitOf` and
  `notShown` take a `Spelling`. The CLI's `questionOf` is removed; `verbOf`
  replaces it.

  `Spelling` and `verbOf` take a declared tool — its name, description and input
  schema — so a hint cannot be spelled from a tool name written as a string, and
  renaming a tool fails the build of every hint that names it.
- 11b87d2: `variance ask uses` follows a module held whole, `import * as ns` or `const ns = await import(…)`, into a function the same file declares when the module is handed to it, `f(ns)`, and lists the names that function reads off its parameter at the lines that read them. Such a call no longer marks every name of the module "passed on whole: may read it". That mark now names the line where the module leaves the file's sight, which may be inside the function. A read off the parameter is no longer called type-only because the parameter's type is `typeof import(…)`. The source index format moves to 36, so the next scan reads every file again.
- d65dce0: `ask symbol` and `ask uses` answer each declaration of a name apart. A declaration is the file that declares it and the name that file exports it under, so two published declarations that share a name are two answers, each with the import that reaches it and its own count, and so are an entry's `export { greet as salute }` and the file's own `salute`. "Also published by" lists only the other entries of the same declaration, and a declaration published or declared under another name than the one asked says that name. One binding its file exports under two names, `export default greet` beside `export { greet }`, is one declaration keyed by its named spelling, never `default`, and its importers under either name are its uses. Snapshots written before this read again.
- cc06d2e: Journeys read the recorded commit, or say why git could not

  On git 2.43, the version Ubuntu 24.04 and the Playwright images ship, the
  journeys walk could not read the files that had changed since the recorded
  commit in a partial clone. Asking `cat-file` with `GIT_NO_LAZY_FETCH=1` makes
  that git exit 128 at the first object it lacks, instead of answering
  `missing`. The walk then parsed those files as the working tree had them.
  Now the walk lists the changed files' objects with `diff --raw`, fetches them
  from the promisor remote in one request, and reads them by object name. When
  git cannot serve one, the journeys are not prepared, and `variance index`
  prints git's own reason. A recording that names no commit is not walked.

  A call whose import resolves to no function is no longer placed on a function
  the case ran because that function is exported under the imported name. Such a
  call has no place.

  The `variance index` journeys line names the unit of each count. Functions
  entered are counted once per case that entered each, and calls and package
  flows are distinct. A recording kept inside the checkout is named by its
  checkout path, and one in a shared cache by its own path.
- e2a0cac: `variance ask uses` lists a name a package passes on as `export * as ns` where a file imports `ns` by name and reads the name off it, `ns.name` or `const { name } = ns`, marked `(namespace, line <n>)` with the line of the import. The source index records the names read off each named import, so an index written by an earlier version is read again.
- ca268fa: `variance ask uses --file <path>` answers for the declaration in that file alone when several files declare the name. Without it, the answer names each file that exports the name without publishing it, and a `--file` that declares nothing by the name is answered with the files that do.
- 535b042: `ask symbol` answers a function or an arrow function declared inside another function's body, with the function that holds it — by its name, or by the line it is written at when it has none — and the members of the name beside it, and an export no entry publishes beside a published namesake. It writes out the declarations of the name nearest `--from` first and counts the rest. `ask search` weighs each word of a description by how rare it is among everything the description reached, an integer counted three times over in a name and twice in a doc of the mean length, more in a shorter doc and less in a longer one, never more than in a name, so a name holding the rare words is no longer outranked by every doc that also says a common one; it reads no declaration inside a function. The source index format moves to version 35, and the next scan rebuilds it.
- 9e1e684: The source tree reads the mocks, as `variance covering --since` does

  The source tree `readTree` reads, which `variance ask`, the `docs_*` tools and
  an MCP host walk, now reads `vi.mock`, `jest.mock` and `sb.mock` calls off what
  the parse recorded: a mock subtracts its target from the test file's edges, and
  a real module its factory loads adds one. `@variance-authority/sense` exports
  `runGraphOf`, the one fold that graph and `variance covering --since` are both
  built by: the mocks, then the taints you pass, and the records folded with
  their shadows.
- bfe6e32: `ask search` puts a name that is the question first — as written, then the same name in another case — ahead of names that only hold the word and however few packages import it. `ask symbol` answers a name a file exports and no entry publishes the way it answers a published one: with its kind, its signature and its doc, read off the declaration the export binds — under another name, or through any `export … from` that passes it on — not the raw line it is written on. `@variance-authority/sense` exports `declarationExported`, that declaration with its kind and the spans of its signature and doc, in place of `declarationPassedOn`.
- c0e7621: `ask symbol` counts the imports of a name inside its own package, so its count agrees with the places `ask uses` lists. The closing line names the total and splits it in two: the imports from other packages, and those inside the package that declares the name, even when a package that re-exports it is the one most imported. The places that may read the name, off the module's `default` or with the module passed on whole, are counted as no import, as `ask uses` counts them, and the header names them once, from the same sites `ask uses` lists, including the ones inside the name's own package. The header's count now says it counts imports by published path only. A name that only its own package imports no longer reads as unused. When the source index does not read, the closing line says so and gives the reason instead of leaving the inside count out.
- fde69ec: `variance ask uses` follows a namespace destructured off a namespace import, `const { ns } = lib` and then `ns.name`, and `const { ns: { name } } = lib`, as it follows `lib.ns.name`. A binding destructured off a module the file holds is that module's value under a local name, as an import binds one, so it is no longer listed as a `[const]` declaration of its own beside the name it takes.
- 446dbe6: A namespace a file imports and exports by its local name, `import * as ns from './x.js'; export { ns }`, is read as the `export * as ns from './x.js'` it is: `variance ask uses` lists `ns.name` read off it in a file that imports `{ ns }`, and `lib.ns.name` off `import * as lib`, and no longer lists the barrel itself as a place that may read the name.
- 72c045c: `variance ask uses` follows a name through a namespace inside a namespace, `lib.ns.name`, and through a namespace passed on as `default`, and says a name an entry publishes only inside `export * as ns` is published as `ns.name`. Every declaration of a name is answered with its own imports, kept apart; and `--file` naming a file that only passes the name on answers for the declaration it reaches.

## 0.21.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.20.0

### Minor Changes

- eed3410: `ask search` answers a description by any of its words. When no name or doc holds the query as written, the repository's own names and files that hold any of its stems come back, ranked as before: the most words held first, then the most in the name, then the phrase the doc writes. Before, a name had to hold at least half of them, so a three-word query whose best match held one word was reported as nothing. Their heading now reads "hold words of `<query>`" rather than "hold at least half the words of `<query>`". Installed packages still answer only when they hold half the words. A name holding fewer than half the stems, which this section did not hold before, is left to the loose reading when that reading reaches it by every word, as it was before. So `cache entriee magazie` still offers `cacheEntriesMagazine` loosely however many names holding `cache` this section shows. The rows this section shows hold every word any of its names holds, so `mermaid chart palette` shows the one name holding `mermaid` however many holding `chart` sort before it — the heading ends "a row holding each word is shown however it sorts" — and a doc is read for the phrase only when its name can be shown.

  When those names, or the ones the loose reading adds, follow, the answer opens with "No name in this repository, nor the doc of one, writes `<query>` as typed. The nearest follow." instead of "Nothing in this repository is named or documented with `<query>`". With `from`/`to` it opens with "No name in reach of that start point, nor the doc of one, writes `<query>` as typed", still says to ask again without `from`/`to`, then gives the nearest in reach. The *nothing* line still opens an answer that has nothing of the repository's own to show.

  `declaredDescribedOf` no longer takes `needed`: a declaration or file answers when it holds any of the stems asked.

## 0.19.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.18.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.17.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.17.0

### Patch Changes

- dfd5c06: An `import()` type is a type-only import

  `import('./x').T` and `typeof import('./x')` are TypeScript's other spelling of
  `import type`, and the reader skipped both: a file that reached a module only
  through one, such as a test handing `typeof import('./x')` to a `vi.mock`
  factory's original, had no edge to it, and `ask uses` did not list it. Each is
  now a `type` request, an edge every walk but a runtime one follows. The name its
  qualifier starts with is the name it takes; with no qualifier the module is
  held whole, and `ask uses` lists the line as a type-only site that may read any
  name, never as an `import()` that loads the module. The source index format
  moves to version 33.

## 0.16.0

### Minor Changes

- e0eb233: `variance index` reads each package manifest once

  After the source index, `variance index` publishes the workspace's answers.
  First it tries to refresh the answers it published last time. When that cannot
  apply, on the first run or when the member list or the exported names have
  changed, it reads the whole workspace again. Each of those steps listed the
  members and read the manifests for itself, the refresh once or twice and the
  workspace read twice: once for what each package publishes, and once for where
  an import between packages lands. A first run read every manifest twice, a run
  whose refresh could not apply three or four times, and one whose refresh
  applied once or twice. On a product that lists two thousand
  members, one read of them takes seconds.

  Each manifest is now read once per run. `readWorkspaceManifests` gives both
  answers from one read, and `publishWorkspaceFromIndex` hands them to the
  refresh and, if it cannot apply, to the workspace read.

  `refreshWorkspaceFromIndex` is withdrawn from `@variance-authority/help`. It was
  the refresh half alone, and it read the manifests for itself; call
  `publishWorkspaceFromIndex`, which refreshes when it can and reads the workspace
  when it cannot.
- 92f4692: `symbol`, `search` and `uses` answer a name a file declares and does not export

  The source index harvests the top-level declarations of every file it parses,
  and `symbol`, `search` and `uses` read only the exported ones. A module-private
  function such as `relaunch` in `packages/cli/src/bin.ts` was answered by
  `symbol` with *the dependency lexicon is not published*, by `search` with
  *Nothing in this repository is named* it, and by `uses` with *not published by
  this workspace*, while `git grep` found it at once. A Rust, Python, Swift, Java
  or Kotlin file was worse off: its reader harvested no declarations, and the
  index recorded it as declaring none.

  The Rust, Python, Swift, Java and Kotlin readers now record every top-level
  declaration with its kind, line, signature and the doc above it: the `///`
  lines or `/** */` block, past Rust's attributes, and a Python definition's
  docstring. Underscored Python names and Rust items that are not `pub` are
  recorded too. A file a reader could not parse is recorded as not harvested,
  rather than as declaring nothing.

  `symbol` answers such a name, when no entry publishes it and no file exports it,
  with one block per declaration: its kind, the file and line that declare it and
  the package that owns them, its signature and documentation as the checkout
  holds them, and who can reach it under the file's language. Nothing outside a
  JavaScript or TypeScript module can import it; only its module and the modules
  inside it can name a Rust item; another Python module can still import it by
  name. Each reader records that reach with the declaration, and one that cannot
  tell — a script or CommonJS file, a module that hands itself out with
  `export =`, a `macro_rules!` — records none, which the answer says. Source comes before tests and stories, and past five declarations the rest
  are counted. `search` lists the declarations whose names or documentation hold
  the query under *N more names are declared somewhere in the repository without
  being exported*, after the exported ones, and within the area when `from` or
  `to` is given. `uses` answers with the file and line that declare it, and who
  can reach it, before any member declared by that name. A declaration its own
  file exports, under its name or another, is left to the export lists. When some
  files' declarations were not read — a file over the size a read opens, one that
  is not UTF-8, one its reader did not harvest — the answer or refusal names them,
  since a name may be declared there.

  `@variance-authority/sense` exports `declaredOf(root, query, { containing, files
  })`, which reads these declarations off the published source index, and a
  `SourceSymbol` carries its `reach`. `@variance-authority/package`'s
  `DeclarationKind` names the kinds the new readers harvest: `struct`, `trait`,
  `macro`, `record`, `protocol` and the rest. The source
  index format moves to version 22; the first `variance index` after upgrading
  writes it again.
- cddaa27: `ask symbol` follows a renamed import in both directions

  `import { greet as hail } from './greet.js'` binds `hail` to `greet`, and the
  binding the parser read is now what ties the two. `ask symbol --name hail`
  answers with that import and then with `greet`: its declaration and import line
  when an entry publishes it, the file and line that export it when none does, or
  the installed declaration when the specifier names a dependency. Before, it
  answered that nothing declares `hail`.

  `ask symbol --name greet` names every file and line that imports it as
  something else, and `ask uses --name greet` marks each such site `(as hail)`,
  the way it already marked an import of a renamed re-export. A use row now
  carries the local name, and `@variance-authority/sense` exports `aliasesOf`,
  which lists the imports that bind a given local name to another export.
- 453bf3f: `ask uses` lists the lines of the file that declares a name

  A file uses what it declares without importing it, so `ask uses` and
  `docs_uses` answered a helper called three times in its own file with "nothing
  imports it". The scan now records, with each TypeScript, JavaScript and Rust
  file's parse, every line that uses a name the file declares at its top level:
  a call, a read, a type, a Rust `self::name` path, and a test module's
  `use super::*`. The answer lists them after the imports, under
  `Used in the file that declares it`, for a name the file exports and for one it
  keeps. The lines follow the language's scope: a parameter, a local or an inner
  item of the same name is another name, and the declaration is not a use. A
  Python, Swift, Java or Kotlin file is still answered by its imports alone.

  The source index format moves to version 29, so the first scan after the
  upgrade reads every file again.
- 58cae6d: `discover --to` says how each file reaches the path, and takes a name out of a file

  A file two or more imports away from a `--to` path now carries one shortest
  chain of imports to it, `src/Page.ts → src/Model.ts (type import) →
  src/store/selectors.ts`, with each step that is not a plain import marked. The
  chain is built only for the files shown.

  `--to src/store/selectors.ts#selectBalance` answers what rests on one name: the
  walk starts at the files that import `selectBalance`, as `uses` lists them,
  through every barrel that passes it on, so a file that imports another name
  through the same barrel is not reached. The files that import the name show the
  line that does; a file further out has its chain end at that line.

  The `--to` header names the files the walk did not reach that import something
  the scan could not resolve, since they may reach the path through it. It used
  to count the unresolved files among those it reached, which says nothing about
  what reaches the path.

  `@variance-authority/mcp`'s `Tree` has `chainsTo(seeds)`: each file's import
  distance to the seeds, and one shortest chain per file, asked per file.
- 41ea367: A name nothing declares is an answer over MCP, and in `intersection`

  `variance-authority-help` and `variance serve` answer `docs_symbol` and
  `docs_uses` about a name nothing declares with the text `variance ask` prints,
  as a result rather than an error, after reading a reused generation again.
  `variance ask intersection` with a question about such a name answers that no
  file is in all of them, naming beside that question what was read and declares
  nothing, instead of refusing. `serve` takes `answered`, which turns what a tool
  threw into a result, and `foundNothingAnswer` is the answer every surface gives.
- 7d556bb: Search ranks a name by where it holds the words, reaches a name through a word's stem, and answers when nothing is published

  `variance ask search --query 'instrumenting modules'` found nothing named
  `instrumentModule`, because a word of the question had to start a word of the
  name as written. Now a word also reaches a name word that shares its stem, so
  `instrumenting modules`, `instrumented module` and `instrumenting` alone
  answer `instrumentModule` as an exact match. The stemmer takes one inflection off and then every noun
  or agent ending, so a word and its forms share one stem: `instrument`,
  `instrumenting` and `instrumentation` meet, and so do `placement`, `place`
  and `placed`. An ending needs four letters left, so `comment` stays apart from
  `come` and `generation` from `gene`. An `s` after `s` or `u` and an `ed`
  after `e` are not inflections, so `process` stays apart from `proceed`. The
  dependency lexicon's catalogue is built again at the next `variance index`,
  because it stores stems. Until then a catalogue of the version before still
  answers every question; only the packages that describe a question by words
  are left out, and the answer says so and names `variance index`. A question
  by words also reports how many packages describe it when more are held than
  shown, which it read under the wrong field name before.
  The first `variance index`, or the first refused question that refreshes
  the lexicon, after the upgrade rebuilds the catalogue whole, once.

  A published or exported match is ordered by where it holds the question
  first: in its name, then in its doc's opening paragraph, then later in its
  doc. Importers order only within that. Before, `--query instrument` put a
  type third whose doc said "instrument" only in its second paragraph, ahead of
  names that hold the word.

  When nothing holds the question as written, a name holding a word of it in
  its own name now comes before one whose doc holds the words and whose name
  holds none. The phrase the doc writes settles the order after that.

  With no published search, `search` refused and told you to drop
  `--just-answer`, even when you had not passed it. Now it reads the checkout
  and publishes the search, the way every other question does, and the answer
  no longer says the checkout was not compared.
  `readSearchForAnswer` now returns the search with whether it was read from
  the checkout, `{ index, compared }`, instead of the search alone. Only under
  `--just-answer` does it refuse, and the refusal names that flag and
  `variance index` as the command that publishes one.

  A published search or published value that is there and does not open is no
  longer passed over in silence. The answer names each one it tried, why it did
  not open, and what it read instead; under `--json` it is
  `unopened`, one `{ published, at, reason }` per file. A file that is not there
  is still absence, and says nothing.
- 9ee6ef6: The dependency lexicon is two binary files, and an edit appends to one of them

  `variance index` writes the dependency lexicon as `dependency-lexicon.bin` and
  `dependency-lexicon.sites.bin` beside the source index. The first is the
  catalogue: the manifests' declared packages, what each installed package offers,
  and the names, signatures and JSDoc of every public entrypoint. The second is
  the import requests each source file writes, kept as a log. An edit appends the
  requests of the files it changed to the log and leaves the catalogue as it is,
  unless a manifest, an installed package or a specifier no source file imported
  before changed. On a 51,059-pair checkout the two files are 55 MB and 27 MB, and
  a refresh after one edited file appends about 450 bytes and takes 0.3 s.

  After one edited file, `variance index` prints `dependency lexicon: 1 changed
  source file read: …`. The line ends with the path of `dependency-lexicon.bin`.
  `refreshDependencyLexicon` and `refreshDependencyLexiconNative` return `sites`,
  the path of the log, `appended`, the number of source files whose requests the
  refresh recorded, and `rebuilt`, which is true when the log was written whole.

  **Breaking:** `dependency-lexicon.json`, `dependency-lexicon.built.json` and
  `dependency-lexicon.merge.json` are no longer written or read. Run `variance
  index` once to write the new files; the old ones can be deleted. `@variance-authority/help`
  no longer exports `readDependencyLexicon`, `DependencyLexicon`, `LexiconEntry`,
  `LexiconAvailability` and `LexiconIssue`; `ask search`, `ask symbol` and `ask stack`
  read the lexicon. The refresh result no longer has `merged`.
- 7a033f3: `ask uses` answers for a member of an interface, a type literal or a class

  A method or property declared on an interface is never imported, so
  `variance ask uses --name resolveSources` refused it as a name the workspace
  does not publish. `uses` now lists where a member by that name is declared,
  each line ending with its container, and names the search that finds its
  callers: `ask grep --query '\bresolveSources\b' --to <declaring file>`, which
  runs ripgrep over the files that import the declaration. For a name an export
  has as well, such as a wrapper function named like the member, the
  declarations follow the imports under `` `prepareJourneys` is a member too ``.
  When the source index cannot be read, the refusal says so.

  `variance index` records every member declaration with each file's parse, so
  the answer is a lookup in the source index, and `memberDeclarationsOf` in
  `@variance-authority/sense` reads it. The source index format moves to version
  20; the first `variance index` after upgrading writes it again.

### Patch Changes

- 5080f93: A cold index of a large checkout declares its symbols

  A checkout of ten thousand modules or more is indexed by the native graph in one
  call, and every later change by the native update. Both parsed each module
  without its declarations, so `ask symbol` and `ask search` answered as if the
  checkout declared nothing, and kept answering that way: on seven copies of MUI,
  `ask symbol --name useUtilityClasses` said the dependency lexicon was not
  published. Both now read the declarations out of the same parse, and the answer
  lists them.

  Source index format version 24. An index written by an earlier release is
  rebuilt by the next `variance index`.

  When `symbol` finds nothing, its answer, or its refusal, names the files whose
  declarations were not read, such as one over the largest-file limit, so a name
  declared there is not reported as declared nowhere.

  **Breaking:** `enrichSources` and `HarvestSubject` are removed from
  `@variance-authority/sense`. They re-read a parse that held no declarations,
  and no parse the index writes is one.
- 0c3a311: A description finds this repository's own files, and a typo finds a name its file keeps to itself

  `variance ask search --query 'loose reading'` did not answer
  `packages/help/src/tools/loose.ts`, and `suite precision grain` did not answer
  `packages/sense/src/test-selection/precision.ts`: what a file is for is said in
  the doc it opens with, and no reading looked there. Now a file answers in the
  `described` section by the words of its own name and that doc, as
  `packages/help/src/tools/loose.ts [file] — @variance-authority/help — The loose
  pass's membership, read off the published dictionary. [holds: loose, reading]`,
  and `--format json` carries it with `source: 'file'`. The doc a file opens with
  is the first `/**` comment ending before its first statement that is not an
  import, unless it documents that statement.

  Between two rows that hold as many of the words, the one whose doc writes more
  of the question's adjacent word pairs adjacent now comes first, before the
  words in the name; the pairs are of the words the question is about, not of
  `it is` or `of a`. The words every package says about itself — `package`,
  `module`, `use`, `tool`, `library`, `get`, `set` and the like — are words again
  when your own code is asked, while staying stopwords for an installed package.
  `what`, `where`, `who`, `whom`, `whose`, `why`, `does`, `did`, `was`, `were`,
  `been`, `there`, `their`, `them`, `they`, `then`, `than`, `but`, `about` and
  `each` are now stopwords for both, since they say how a question is put.

  The loose reading — words apart, or one character off — now reaches a name its
  file declares and does not export, after every exported one.

  `@variance-authority/sense` exports `declaredTermsOf`, `declaredLooseOf` and
  `nearOfNative`, and `declaredDescribedOf` takes the query and answers with
  `files`. The source index format moves to version 26; an older index is
  rebuilt.
- 100eeea: A description finds this repository's own names before an installed package's

  `variance ask search --query 'tsconfig custom conditions'` answered only with
  the installed packages whose descriptions hold those words. The repository's
  own names were matched by the phrase, or by every word in the name, and an
  installed package describing the words stopped the search for anything looser.

  Now, when nothing in the repository holds the query as written, the names
  holding at least half of its words — stemmed and stopworded by the rule the
  installed packages are read by — come first, each with the words it holds:
  `customConditionsFor … [holds: conditions, custom]`. They are ordered by how
  many of the words the name itself holds, then how many it holds at all. The
  installed packages that describe the words follow them, and the loose reading
  of the words runs whether or not a package describes them. `--format json`
  carries the section as `described`, each row with its `words`.

  `@variance-authority/sense` exports `describedWordsNative` and
  `wordStemsNative`: a question's stems, and a word's stem, by the addon's rule.
- 8d1bcc1: A link in a doc comment opens from `node_modules`

  Doc comments linked to documentation by repository paths such as
  `../../../../docs/flakiness.md`, which resolve to nothing in an installed
  package. They now link to the page on variance-authority.dev, or to the file on
  GitHub when the site does not publish it, so the link works on hover in your
  editor and in what `variance ask symbol` prints.

  The MCP server's instructions and its observability answer linked to
  `/start-cli` and `/presentation`, which the site does not serve. They now link
  to `/start/cli` and `/docs/presentation`, and the `@variance-authority/cli`,
  `@variance-authority/help`, `@variance-authority/mcp` and
  `@variance-authority/vitest-browser` READMEs link to the guides where the site
  publishes them.

  `variancePrecondition`, `wiringOf`, `tapCommits` and `provenanceOf` carry an
  `@see` link to the section of the guide that documents them.
- 80db3dc: A test file costs what running it took, the time before its first case included

  Vitest's file duration is its cases alone, so a file that spent 5.4 s on its
  environment, setup files and imports and 33 ms in its cases was ranked and
  placed as a 33 ms file. Every reader that weighs a file by its time now reads
  one figure: the larger of the runner's duration and the file's phases summed.
  A Jest file still costs its runtime unless its phases add up to more, and a
  file recorded without phases still costs its duration.

  - `variance ask slowest-tests` and `docs_slowest_tests` rank files by it.
  - A sharded run, and `variance shards`, place and count files by it.
  - `variance distill`'s "loading" is everything before the first case —
    `prepare`, `environment`, `setup` and `collect` — rather than `collect`
    alone, as `timeBeforeCases` from `@variance-authority/sense/test-selection`
    reads it, and a file is load-bound when that outlasts its cases. In
    `--format json`, each `loadBound` entry is `{ file, loading, cases }`; its
    `collect` field is gone.

  The stored `tests.duration` is unchanged: it stays the runner's own figure.
- 2cc4e43: A refusal reads the checkout as it is

  `variance ask`, `variance serve`, `variance-authority-help` and its server
  reused a published source generation for an hour, and the dependency lexicon
  was built only under `variance index`, so a function written since the last
  index was refused as not published, and a fresh checkout refused an installed
  package's export with *the dependency lexicon is not published*. Both read as
  real absences. A refused question is now asked again of a generation made from
  the checkout now, with the dependency lexicon built when it is missing or
  behind, and only that answer is given, under `--changed-file` and
  `--taint-file` too; an answer that found its name still comes from the reused
  generation, so only a refusal pays for the reading. When that reading or the
  lexicon fails, the refusal says which was not compared with the checkout, and
  why.
  Under `--just-answer` or `justAnswer`, and on `search` when no changed files are
  named, every answer and refusal says the checkout was not compared with the
  generation, and `search --format json` carries `compared: false`. The help
  package exports `caughtUp` and `snapshotLine` for hosts of their own, and
  `serve` from `@variance-authority/mcp` takes an `again` hook that asks a
  refused call to a known tool, with its required arguments, again with a fresher
  subject, or ends the refusal with the host's footer.
- f7dff69: A Rust inline module is a module of its own

  `use super::helper` inside `mod tests { … }` in `foo.rs` names `foo.rs`, and a
  `use` inside an inline module was read as if the file had written it, so it
  landed on `lib.rs` or on the file's parent. `self` and `super` there now name
  the inline module and the one around it, and a path that names the file it is
  written in is no edge. A `#[path]` inside an inline module is read from that
  module's directory, `a/b/inline/other.rs` in `a/b.rs`, and a `#[path]` at the
  top of a file from the directory the file is in. A `pub use` inside an inline
  module is no export of the file.

  `ask symbol` answers an item inside an inline module, declared on its module
  path, `tests::fixture`, asked for by that path or by its own name. A `pub` one
  there says who can reach it is not recorded, since the modules around it decide.
  A `pub` one whose inline modules are all `pub` is not declared on its own: the
  file exports the outermost of them, and you ask for that module by name.
- a96684c: A Rust path written in a type or an expression is a use, and `super` follows `#[path]`

  `variance ask uses` now counts `crate::graph::Limits` in a field type and
  `super::reach()` in a body, as well as a `use`, each resolved through the module
  tree the crate's `mod` lines declare. A `self::` or `super::` path is read from
  the module it is written in, an inline `mod` included, and a file a `#[path]`
  loads keeps its children beside it, so a `use super::catalogue::Catalogue` in a
  file put beside its parent reaches the parent's sibling. A test or example
  target that no module declares is its own crate root. The item a path names is
  the one segment past its modules: `crate::map::JourneyMap::new()` counts
  `JourneyMap`, and neither a private `fn map` nor a module's `fn new`.

  `ask uses` and `ask symbol` answer a name a file keeps to itself beside an
  export of the same name in another file: the kept declaration, and for a Rust
  item the modules inside its own that import it, follow the export's answer
  instead of being dropped.

  The source index format is version 25. It keeps whether a reader guessed a
  request and whether it asked for an item, so a parse read back from the index
  is the parse the reader made. An index written by an earlier version is rebuilt
  on the next read.
- d7627d4: A workspace whose members sit outside its directory is read from an index of what it lists

  Some workspaces list members outside their own directory, such as a product in
  a monorepo that lists packages from the repository's other top-level
  directories. The questions `variance ask` answers about such a workspace
  covered every top-level directory that held a member. In one product that came
  to 316,034 files, read again on every `variance index` because nothing kept
  them. The reading now covers what the `workspaces` list names: the workspace's
  own directory and each listed member directory. A file elsewhere in the
  repository that imports one of its packages is no longer counted as a use.
  `variance index` keeps a source index over that scope next to the workspace's
  own, updates it as it updates the workspace's, and answers the questions from
  it. In that product, `variance index` after an edit went from 59–62 s to 15 s.

  `updateSourceIndex` takes `dirs`, the directories the index covers, and
  `primary`, the generation a missing index starts from.
- d12b516: `search` finds a name no manifest publishes by the words of its doc comment

  `variance ask search` matched an exported name that no entrypoint publishes by
  its name alone, although `ask symbol` and `ask uses` send you there for exactly
  that name: "ask `search` with a word from its documentation". A helper is
  usually looked for by what it does, because whoever is looking does not know
  its name yet. So `variance ask search --query 'owner directory'` missed
  `pub(crate) fn owner_of` in the native crate, although its `///` comment says
  "its nearest named directory".

  An exported name's doc is now read the way a published name's is: by
  substring, by the words it holds, and by the loose reading. That covers:

  - a JSDoc block above a TypeScript export, or above the declaration
    `export { x }` or `export default x` names;
  - `///` lines or a `/** … */` block above a Rust, Java, Kotlin or Swift
    declaration, past its attributes or annotations;
  - the docstring a Python class or function opens with.

  The unpublished line shows the first paragraph of the doc:
  `owner_of — @variance-authority/sense · packages/sense/native/src/package_owners.rs:190 — Any path's package, tracked or not: …`.
  In `--format json`, an `exported` row carries it as `summary`.

  The search file `variance index` publishes moves to version 3, so the first
  `variance index` after upgrading writes it again.
- a15af35: `ask symbol` lists a container's members, and `ask uses` takes `--limit` and follows a passed-on name

  `ask symbol` on an interface, a type alias or a class now lists the members it
  declares after its signature, one line each as the checkout writes it, with its
  file and line. A nested type literal's members are not listed, and an alias that
  fits on its line lists nothing more.

  `ask uses --limit <n>` shows that many rows of each list: each kind of site,
  the lines of the declaring file, and the members by the name. Without it the
  answer shows twelve of each and counts the rest, as before. A `limit` that is not a whole
  number of at least 1 is now refused by `uses`, `grep`, `discover`,
  `intersection`, `slowest-tests` and `variance_costs` alike, rather than read as
  the default, and `variance_costs` now also takes the digits a shell passes.

  A name a file only passes on, as in `export { taxOf as levy } from './tax.js'`,
  is now followed to the declaration it reaches, through every file between them,
  every rename, a type-only `export type { … } from`, a bare `export *`, an
  import the file exports again, and `export { default as x } from`. `ask uses`
  names that declaration after the export line, and `ask symbol` shows its line
  and its members too. Files that only pass a name to each other name no
  declaration, and neither does a namespace or a star asked for `default`.

  Journeys resolve a call through a barrel the same way. A name two `export *`
  reach in different files, and `default` behind an `export *`, used to land in
  the first star's declaration; the call now names no function, as ECMAScript
  resolves neither. Neither does a name behind a star whose request resolved
  to no file of the checkout, or to a file the journeys could not parse, since
  that star may export it too.

  `ask symbol` for a name an import binds with `as` answers its original the
  same way: followed to the declaration a file passes on, with its members.

  Yarn 2 and later have no `-s` flag, so `yarn -s variance` fails before the CLI
  starts. The skill now says that `yarn variance` already prints only the CLI's
  output.
- 0689917: `search` finds a name its file keeps to itself by words its name or doc holds apart

  `variance ask search` found a declared, unexported name only when its name or
  its doc comment held the query as one run of text. A private helper is
  looked for by what it does, in your own words and your own order, so
  `variance ask search --query 'process the program again'` missed:

  - `function relaunch` under "Start the program again in a process of its own.";
  - the same doc on a Rust `fn rerun`;
  - the same doc on a Python `_reopen`.

  Such a name now joins the section that follows an empty answer. The section
  lists the names holding at least half of your words by stem, and the private
  name is read by the same rule as an exported one:

  ```text
  relaunch [function] — @acme/kit · packages/kit/src/money/restart.ts:4 [holds: again, process, program]
  ```

  The section is now ordered by how many of your words a name holds, and only
  then by how many its own name holds. A doc that says every word you asked now
  ranks above a name that says half of them. In `--format json`, a `described`
  row of such a name has `source: "declared"`.
- f10a77e: `ask symbol` answers a member, and says what it checked for a name nothing declares

  A method or property of an interface, a type literal or a class is answered
  with its container and the file and line that declare it, one block per
  declaration, as `ask uses` already lists them. It used to be refused.

  A name nothing in the workspace declares is refused with what was read: no file
  the source index read declares it at its top level or as a member, and no
  installed dependency publishes it. When the dependency lexicon is not published, the refusal says
  the dependencies were not checked and that `variance index` publishes it. It
  used to answer only `the dependency lexicon is not published`, for a name the
  workspace declares as a member or does not declare at all. The files whose
  declarations the source index did not read are named last, as not checked.
- f90242e: `variance ask symbol` and `ask uses` answer a name nothing declares on stdout and exit `0`, instead of refusing on stderr. The answer says what was read and declares nothing, where else the name may be written, and that a text search such as `rg` finds a name written only in a string or a comment. `variance-authority-help` answers the same way.
- 19447a9: `uses` answers the lines that use a field of an interface or a type

  `variance ask uses --name size` listed where a member named `size` was
  declared, and sent you to a text search for everything that touched it. Now
  each declaration on a named container is followed by the lines that read,
  write or destructure the member through a value whose type the line writes:
  `props: Props`, `value as Props`, `{ size: 3 } satisfies Props`,
  `({ size }: Props) =>`. Each line says its package and how it uses the member:
  `use.ts:6 — @acme/lib, write`.

  The type's name is followed through the import that binds it, renamed or
  passed on by a barrel, to the file that declares it, so `Props.size` and
  `Other.size` are listed apart, and a value typed as neither is a use of
  neither. What a type checker would infer stays the text search's, which the
  answer still names.

  The source index records these uses with each file's parse, in format version
  23; `variance index` rebuilds an older one.
- 52a11a1: `variance ask uses` lists the lines that use a name in the file declaring it
  under that file, `Used in <file>, which declares it:`, one heading for each
  declaring file. Before, a name declared in several files had the lines of all
  of them under one heading that said they were in the file that declares it.

  The export heading names the kind of the declaration in brackets after the
  name: a published name its entry's kind, the one `ask symbol` prints, and an
  export no entry publishes the kind of the declaration it binds in its own file,
  as the source index holds it: "`addTax` [function] is imported in 1 place",
  "`orphan` [const] is exported, without being published". An export that passes
  the name on with `export … from` names no kind, and a name declared twice,
  `const Kind` and `type Kind`, gives each export the kind on its own line. `Named` carries it
  as `declaration`, and the Help snapshot moves to version 7.
- e2eb4a8: `uses` counts each name destructured from an `import()` resolved through `Promise.all`

  `const [{ a }, { b }] = await Promise.all([import('./x'), import('./y')])` takes
  `a` from `./x` and `b` from `./y`, as `const { a } = await import('./x')` does.
  The module reader now pairs each element of the array pattern with the
  `import()` at the same position, in a declaration and in the callback of
  `Promise.all([...]).then(([...]) => ...)`, so `variance ask uses` lists the file
  for each name. A hole skips its position, and a spread leaves every later
  position unpaired.

  A TypeScript cast around the awaited call, as in
  `(await import('./x')) as typeof import('./x')`, no longer hides the names
  destructured from it, and a rest element such as `{ a, ...rest }` holds the
  module, so `rest.b` is a read of `b`.

  A property read off the promise an `import()` returns, without `await`, is the
  promise's: `.then` is no longer listed as a use of an export named `then`.

  An assignment destructures an `import()` as a declaration does:
  `({ a } = await import('./x'))` and
  `[{ a }, { b }] = await Promise.all([import('./x'), import('./y')])` take `a` and
  `b`.

  A name read off the module's `default`, as in
  `const { a } = (await import('./x')).default`, is listed as a site of `a`
  "through `default`: may read it", one level deep, beside the use of `default`
  itself: `default` holds `a` only when the module is CommonJS, and the reader
  cannot tell which one it is. It is counted apart from the imports, in an
  entry's new `throughDefault` of the Help value, as the package graph, the roles
  check and the dependency orientation skip it. `default` read off it again is
  the same level. The `default` moving on, as in
  `const { default: Page } = await import('./page')`, is a use of `default` and
  no more.

  A module held whole that leaves the reader's sight — passed to a call,
  returned, exported, assigned to a property or as a rest target, stored in an
  array, read by a key the reader cannot spell, or loaded lazily — is recorded at that line as the module going
  on whole. A holder is the binding the scope resolves, so a parameter that
  reuses its name is another value; assigning the holder, reading its type with
  `typeof`, and `.catch` or `.finally` on the `import()` are not the module going
  on. `variance ask uses` lists such a line as a site that may read the name,
  marked "passed on whole: may read it", and counts it apart from the imports:
  it is not in `usedBy`, `uses` or `sites` of the Help value but in the new
  `whole` of the subpath that opens the module, and the package graph, the roles
  check and the dependency orientation each read it as every name of the module.
  A file whose only holders are `import m = require('./x')` now has them
  resolved, where before their reads were not listed.

  A published name no other package imports by name, and one of these may read,
  is no longer listed as unused: `docs_symbol`, the catalogue page and `llms.txt`
  say it is not imported by name and where it may be read, so whether it is used
  is unknown.

  The source index format moves to version 32, so the first `variance index`
  after upgrading reads every file again, and the workspace snapshot to version
  8, so a snapshot written before it is read again rather than opened.
- cc6bf99: `variance ask uses` now names the kind of each declaration a file keeps to itself, the way `ask symbol` does. A Rust `mod walk;` and the `pub(crate) fn walk` inside it share a spelling and are two declarations. The answer listed the function's imports and then said "`walk` is declared, not exported, at src/lib.rs:1", which read as a second fact about the same function. It now says "`walk` [module] is declared, not exported, at src/lib.rs:1". When a name has several such declarations, each line carries its own kind, so a `function` in one file and a `const` in another are told apart.
- 2162c57: `ask uses` on a member says which uses it lists, and asks the declaration's type checker for the rest

  `variance ask uses --name <member>` and `docs_uses` list a use of `Props.size`
  only where the line writes the value's type. The answer now ends with two lines
  that say so: a use through an inferred value, a generic, a subtype by `extends`
  or `implements`, a JSX attribute, a utility type or an inline type literal is
  not listed, because no type checker runs. The second line names the
  declaration's `file:line` for find-references in the declaration's own
  language's tooling (TypeScript's language service for JavaScript and
  TypeScript, its language server for any other), or, with several
  declarations, asks for the one you mean from the list above. These two lines
  replace the `docs_grep` route the answer used to end with; `variance ask grep --to <declaring file>` still finds the name as
  text. Which uses are listed has not changed, and an answer with no member
  prints neither line.

  The skill reference tells an agent to use both tools: `variance` for
  declarations, imports, the module graph and the recording, the language's type
  checker for anything that needs a value's type.

  Members are read from JavaScript and TypeScript files only, and a name nothing
  declares now says so. Where the source index holds Python, Rust, Java, Kotlin
  or Swift files, `ask symbol` no longer says no file declares the name "at its
  top level or as a member": it says no file declares it at its top level and no
  JavaScript or TypeScript file declares it as a member, names those languages,
  and sends you to their language server's workspace symbols, then its
  find-references. `ask uses` ends its refusal with the same sentence, and a
  member answer of either ends with it too, since a member of those languages may
  be declared there as well. A workspace of JavaScript and TypeScript alone keeps
  the old sentence and prints no new one.
- d7627d4: `variance index` says which step it is on, and how long each one took

  On a large checkout, `variance index` used to print nothing for a minute or
  more, so a slow step looked the same as a hung one. It now writes one line to
  stderr as each step starts, such as listing the checkout with git, reading what
  changed, reading the package manifests or publishing the questions, and writes
  the line again with the time the step took when it ends. In a terminal the step
  that is running stays on one line, with a clock that counts up while it runs
  and a note of how many other steps are running beside it. A log gets the start
  line and the end line, and nothing in between. A command that waits on another
  process's follow-ups shows that process's latest line, and how long it has
  waited. stdout still holds only the answer.

## 0.15.0

### Minor Changes

- 86bd9f5: `variance ask stack`, and `docs_stack` on the MCP server, list the agent
  skills an installed package ships. A skill is a `skills/<name>/SKILL.md` beside the package's
  `package.json`, the layout TanStack Intent set for npm. Each is listed under
  its package with its name, the file to read and the first sentence of the
  description in its front matter. Nothing is installed or copied: your agent reads the file from
  `node_modules`, at the version you installed. A `SKILL.md` deeper inside a
  package is not listed.

  The dependency lexicon moves to version 9 and records each package's skills.
  A lexicon written before this release still answers, and `stack` says that
  skills were not read until `variance index` refreshes it.
- 14aefbf: Ask what one test, or one story, checks that the narrower ones inside it do
  not.

  - `variance ask test-composition --file <test> --name <words>`, and
    `docs_test_composition`, read one recorded test as the smaller tests whose
    regions sit inside its own, the larger tests holding it, and the regions no
    smaller test entered: modules only it enters, and paths through a smaller
    test's module only it takes.
  - `variance_composition {subject}` closes with the same reading for a story:
    the smaller stories inside it, the larger ones holding it, and what no
    smaller story renders — components only it mounts, and components a smaller
    story renders another way. The run carries it per subject in the report's
    structure section; `piecesOf` in `@variance-authority/core/attribute`
    computes it.
  - A component mounted by more than half the suite's subjects is structure. A
    subject that mounts a component many times now counts once, where every
    mount used to count: a chip story is an example of the chip again when the
    pages around it mount chips many times over.
- 63091f7: `variance ask intersection` answers the files every one of two or more questions answers

  Each operand is a whole question, typed in quotes the way it would be asked
  alone — `variance ask intersection 'symbol --name selectBalance' 'discover
  --from src/Wallet.tsx'` — and any question whose answer is a set of files can
  be one: `symbol`, `uses`, `search`, `grep`, `discover`. Each is read whole,
  never capped, so a file past the first fifty of either question still meets.
  The answer counts each question's files, then lists the files in all of them,
  each with the lines that put it in each question. `variance-authority-help
  intersection` and `docs_intersection` answer the same, the tool taking its
  questions as `{question, input}` objects.
- 1fd0cf7: `variance ask packages` (`docs_packages`) counts and lists no import site: one
  row per published specifier, one per package that declares no entry with how
  many of its names and files other packages import by path, under the heading
  "N packages that declare no entry are imported by path", and per package the
  number of imports from other packages that reach past a published entrypoint.
  It ends with the `variance ask entrypoint --package <name>` questions behind
  those counts.

  `variance ask entrypoint --package <name>` (`docs_entrypoint`) asked by a
  package's name now also counts the imports that reach past its entry, or, for a
  package that declares no entry, the imports of its files by path, one row per
  file: its specifier, how many names are taken from it and how many files import
  it, the most imported first. Asked by one of those specifiers, it counts the
  imports written as it per name, each name with how many files import it, where
  it listed every import with the importer's file and line, and names `uses` on
  the first name for its sites. Under a package that
  declares no entry, a specifier's count is of distinct names taken in distinct
  files, where every import of a name was counted again: fifty files importing
  one name read "50 names" and now read "1 name". Asked by the name of a package
  whose `exports` opens only subpaths, it lists the specifiers the package opens
  where it used to refuse with "does not open `.`". `--subpath .` answers exactly
  as the package name alone, where it left out the imports past the entry, or
  refused for a package that opens only subpaths.

  An import into a published package whose declared entry leads to no source
  file, such as a `main` naming a build output the checkout does not hold, is
  kept, where every one was dropped and `variance ask entrypoint` said no other
  package imports it. An import that names a declared entry is counted as an
  import of an entry this reading could not follow to a source file, not as one
  reaching past the entry; only an import past every declared entry reaches past
  it. `variance ask packages` counts those packages and their imports,
  `variance ask entrypoint` counts them, and `uses` and `symbol` answer for the
  names taken from them. `landing` says where one import between packages
  lands: opened by an entry, at a declared entry the reading could not follow,
  past every declared entry, or by path into a package that declares none.
  `Help` and `Usage` carry the imports of an entry the reading could not follow as
  `unfollowed`, and `gatheringUsage` is the one place a `Usage` is gathered.

  `variance ask entrypoint` on a package that declares no entry says it has "no
  `exports`, `main`, `types` or `typings`", where it left out `typings`, the
  fourth key read for an entry, and says so of one no other package imports too,
  where it said that package "opens no entry". A manifest that writes
  `"exports": null` is read as one that writes no `exports`, as Node reads it: its
  `main` opens the bare name, and without a `main`, `types` or `typings` it
  declares no entry. `Offering` and `Documented` carry whether a
  manifest declares an entry as `entry`, read from the whole manifest whichever
  keys `declared` records.

  On a repository whose packages declare no entry, `variance ask packages` went
  from 200,330 lines in 29.9 to 45.9 seconds to 1,339 lines in half a second,
  `variance ask entrypoint --package @kbn/core` went from 23,463 lines to 13, and
  `variance ask entrypoint --package @kbn/core/server` answers in 241 lines, one
  per name.

  Breaking:

  - `variance ask entrypoint --package <name>` (`docs_entrypoint`) counts the
    imports past a package's entry, or of its files by path, one row per file, and
    asked by one of those specifiers counts its imports per name. It printed
    every import with the importer's file and line; `variance ask uses --name
    <name> --package <specifier>` lists those for one name.
  - `readUnentered` and `publishes` are removed from
    `@variance-authority/package/help`. `readImportTargets` reads the published
    packages, the ones that declare no entry and the specifiers each published
    manifest declares, in one pass.
  - `readHelp` from `@variance-authority/sense` takes those three as its third
    argument, `{ published, unentered, declared }`, where it took the packages
    that declare no entry; the native `read_help` it calls takes `published` and
    `declared` as two more arguments.
  - `Offering` and `Documented` carry `entry`, and `Help` and `Usage` carry
    `unfollowed`: a value built by hand adds them.
- 42599cc: `variance ask discover` answers the files in every one of several sets

  Each set is read whole, with no cap: what a path reaches (`--from`) or what
  reaches it (`--to`), who imports a name (`--imports module#name`, through the
  barrels that pass it on when the module is a file, as `ask uses` reads it), who
  declares a name matching a pattern (`--declares`), and a path pattern (`--path`). Each
  has an `--except-` twin that takes its files out, and `--text` runs ripgrep over
  the files the other sets kept. The answer lists the files nearest the paths
  first, each with the line that put it in each set.

  `readTree` hands each file's declared and imported names to a `names` callback
  during the same scan, read off the parse it already made; a file whose parse
  holds no declarations, as on a checkout large enough for the addon to read
  whole, is read again for them, and the source index keeps what that read
  found. `readNamedTree` takes the question and reads names only for an operand
  that needs them. Over MCP,
  `docs_discover` answers `from`, `to`, `path` and a name imported out of a
  repository file, and refuses `declares` and any other `imports`, because the
  reading an MCP host serves holds no names.
- 4fe70b5: `variance ask symbol` and `ask uses` answer a name a file exports and no entry publishes

  They used to refuse it. `symbol` gives the file and line that export it, the
  line as the checkout holds it, and how many imports resolved to that file, one
  count per file when several export the name. An installed name it matches is
  said after it, since a file that passes an installed binding on exports it.
  `uses` lists each of those imports, within the package as well as from another
  one, read from the source index; an import through an `export *` file and a
  call through a qualified path are not counted. A name nothing exports is still refused.
  `@variance-authority/sense` adds `importersOf`, every import of a name out of
  given files that the source index resolved.

### Patch Changes

- 8c9ce5f: `variance ask symbol` answers an installed name from its declaration first. A
  package whose main entry declares the name is no longer also reported through
  its other entry points that declare nothing: `ask symbol --name config
  --package dotenv` prints `dotenv · config [function]` and its signature, without
  the `dotenv/config` and `dotenv/lib/*` entries and their README passages above
  it. A package that declares nothing still points to its README, now after any
  declared match. Its entry points are listed one per line, with the README path
  and passage printed once below them instead of once per entry point.
  Only entry points of the same installed copy are left out: a second copy of the
  same version, in another workspace, that declares nothing still points to its
  README.
- 6b1583e: A path names one file, and a path that ends like it is another file

  Four places related two names by how they end or what they spell, and each is
  now exact.

  A built module's lines are read back through its map only from the source that
  resolves to the file, as the Source Map specification resolves one: behind
  `sourceRoot`, beside the map. A source that ends like the file but resolves
  elsewhere, such as `src/a.ts` in a map beside `dist/a.js`, is another file and
  its segments are not read. A map with no source that resolves to the file used
  to have every segment read as the file's lines; the module is now recorded as
  the text that was handed over, under its own name.

  `variance ask symbol` and `ask uses` with `--package` naming one file of a
  package, such as `@acme/lib/src/internal/math`, answer from the file an import
  of that specifier resolved to. When nothing imports it, the file it names is
  not known, and the name is refused with that reason, rather than answered from
  a file whose path ends like the specifier.

  A Playwright test's name, in its recorded coordinate and in the vantage
  listing, is its `titlePath` after the file, the first entry. A describe that
  spells the file, its leaf name or the project is no longer dropped from the
  name.
- 5eca879: A module's `require` calls are read from the code. A `require('...')` written
  in a comment, a string or a template's text is no longer a request, so a
  comment such as `// require('...')` no longer adds a third-party package named
  `...`. `` require(`./plain`) `` and `` import(`./plain`) `` are read like their
  quoted forms, and `import('a' + 'b')` is a load this cannot read rather than a
  request for `a' + 'b`. `module.require('x')` is a request for `x`, and another
  object's `require` method is not. `import x = require('y')` is read as a
  request for `y`.

  A declaration package's `export =` is read from the code as well, so an
  `export = name` inside a comment publishes nothing, and `export=Name` or
  `export = Name` without a semicolon publishes its namespace. An `export =`
  inside a `declare module "x" { … }` body names a namespace or an
  `import x = require('y')` from that body or from the top of the file.

  The source index format moves to version 17, so an index written before this
  release is rebuilt once instead of keeping the requests it read from comments.
  The dependency lexicon moves to version 8: an older lexicon still answers
  questions, and the next `variance index` rewrites it in full instead of
  carrying its entries forward.
- b75761a: `ask journey-map` and `ask slowest-tests` name only the path you asked about when nothing holds it

  When a path was in neither the recording nor the files git lists,
  `journey-map` and `slowest-tests` offered another recorded path as the one you
  meant: one a typo away, or the recorded files that share its file name, so
  `src/test-selection/since.ts` was answered with `src/commands/since.ts`, a
  different file. Two paths are two files, so the refusal now names the asked
  path, says it read the recording and the files git lists, and that both name
  each file from the repository root, and names no other path. The same holds for
  `docs_journey_map` and `docs_slowest_tests` over MCP.
- ef496ad: READMEs name what the program does

  The package READMEs, and the `@variance-authority/vantage` and
  `@variance-authority/playwright-test` descriptions, no longer write a test, a
  record or a run as something that says, asks or knows. Each sentence names what
  the program does: a command prints, a record holds a field, a test runs or
  covers. Where a value is filled in from configuration or a default rather than
  recorded, the README says so. Four renamed headings change their anchors:
  `help`'s "Where the declaration is undocumented", `playwright`'s "Where a
  component is declared, read from the engine", `storybook`'s "What a pass sends
  the preview" and `sense`'s "Correct what a file's text declares it imports".
- 4fe70b5: `variance ask search` finds a name from the words it is written in

  A query of several words matches a name when each word matches one of the
  words the name is written in, split at a change of case or between a letter and
  a digit, so `kept reading` finds `keptReading` and `parse http response` finds
  `parseHTTPResponse`. A search index written before this is encoded again on
  the next read.
- 8187fb1: `didYouMean` and `nearest` are exported from `@variance-authority/core` and no
  longer from `@variance-authority/mcp/tools`. Import them from
  `@variance-authority/core`. A mistyped command or flag is refused, with the
  nearest right one, without loading the MCP server's tools.
- 9d92cef: `uses` lists every import of a published name, inside its own package, through a barrel and through `import x = require()`

  `variance ask uses` answered a published name only from the imports that cross
  a package. An import within the publishing package, such as
  `import { a, b } from './execution.js'`, was not listed, and a name only its
  own package imports read as "nothing in this workspace imports it". The
  imports within the package are now read from the source index, as they already
  were for a name no entry publishes: every import of the file that declares the
  name.

  An `export … from` passes the name on and is not a use. The file that writes it
  is followed under the name it exports, so an import through a barrel is listed
  and the barrel is not, in another package as well as in its own. This includes a bare `export *`, which passes on every
  name but `default`. An import of a renamed re-export ends `(as <name>)`, and a name an entry
  publishes under another name than its declaration is read from that entry. A
  type-only re-export, `export { type name } from`, passes nothing on and is
  listed as a type use where it is written. A read through an `export * as`
  namespace, and a call through a qualified path, are not counted, and every
  answer that read the source index ends by saying so. A same-named export of
  another file is not counted. With `--package` naming one subpath specifier, an
  import through another specifier of the same package is left to that one.

  When the source index is missing, or does not read, `uses` for a published name
  still lists the imports from other packages and says why the rest were not
  read; it no longer fails. `symbol` names both halves of what `uses` lists. For a
  name a file exports and no entry publishes, `symbol` counts an import through a
  barrel once, under the file that declares it, and no longer shows the barrel as
  a second export. When the source index is missing or does not read, `symbol`
  answers such a name and says why it could not read who imports it, instead of
  failing.

  TypeScript's `import x = require('m')` holds the module whole, like
  `import * as x`. The module reader now records `x.name` and `x['name']` after
  it as reads of `name` through that request. `uses` lists each one marked
  `(namespace, line N)`, and `symbol` counts the package. A type-only
  `import type x = require()` holds nothing. The source index format moves to
  version 19, so the first `variance index` after upgrading reads every file
  again.

  `@variance-authority/sense`'s `importersOf` returns `{ uses, through }`: each
  use carries the name it takes, and `through` names the files that pass the
  name on.

## 0.14.0

### Patch Changes

- 58d3332: The help server and `variance serve` describe every source question they answer

  `variance-authority-help --help` said `serve` answers "all six" questions, and the instructions `variance serve` sends an MCP client said "nine"; both serve eleven. Neither states a count now, and the `variance serve` instructions name the two they had left out: which third-party packages a location can use (`docs_stack`) and which code the recorded tests ran around a file (`docs_journey_map`). The verb list in `--help` is padded to its longest verb, so `slowest-tests` and `journey-map` no longer run into their descriptions.

  The READMEs of both packages link the documentation on variance-authority.dev instead of a repository-relative path, which does not resolve where npm shows them.

## 0.13.0

### Minor Changes

- ebbec80: A call the source leaves short is placed from what the case ran, and no test runner's config is read

  The journeys walk no longer reads Vite's or Vitest's `resolve.alias`. When an import resolves to no function, the walk places the call on the one function the case entered that a file of the checkout exports under the imported name. That is the default export for a default import, and the member for a call through a namespace import. When the import names a workspace package, the function must be exported from that package. An import of a Node builtin, or of a package a manifest declares and no workspace holds, is never placed this way. When several entered functions match, the call is reported as ambiguous, and the walk's other inferences still get a turn. An import that resolves to a function the case did not enter stays where it resolved. `variance index` counts both outcomes in its journeys line, and the orient legend names a recorded caller.

  `@variance-authority/sense` no longer exports `runnerAliases`, `runnerConfigs`, `runnerDigest`, `keptRunnerAliases`, `unlistedRunnerAliases`, or the types `RunnerAlias` and `RunnerAliases`. `NativeJourneysPrepared` loses the `aliased` and `runnerUnread` fields, and `prepareJourneys` on the native binding takes the Node builtin names as a new last argument.
- 573afba: A third-party name in `ask search` and `ask symbol` says whose manifest offers it

  Each installed third-party name in a `variance ask search` answer gives its version, the manifest that offers it, how that manifest declares it (`dependency`, `optional`, `peer` or `dev`), and how many times the code under that manifest imports it, with the first import as `file:line`. `variance ask symbol` prints the same line above the declaration. With `--from` or `--to`, `ask search` offers a name only when the manifest that owns one of those paths declares or imports its package. A package that only another workspace declares is left out, even when the path imports that workspace. When no third-party name matches, the answer says how many packages it searched and under which manifests. The next `variance index` rewrites the dependency lexicon with these fields.
- 573afba: `variance ask stack --from <path>` lists every third-party package a path can use

  It takes no words. `variance ask stack`, and the `docs_stack` tool on the workspace API server, read the manifest that owns the path and list each package it declares or that the code under it imports: the version, the role (`runtime`, `dev` or `types-only`), how the manifest declares it, and how many times the code imports it, with the first import as `file:line`. Imported packages come first, then the ones declared and not imported, then the ones whose imports were not read. A declaration the resolver could not read is listed with the reason. A page is 40 rows unless `--limit` says otherwise, and `variance ask` takes `--offset <n>` to skip rows. Each page ends with how many rows remain and the `--offset` that asks for the next page. The answer reads only the dependency lexicon that `variance index` writes and opens no installed package. `dependencyStackNative` in `@variance-authority/sense` is the call it makes.
- 573afba: `variance index` returns once the source index is written

  Outside CI, `variance index` writes the source index, starts a process of its own for the code map, the journeys, the dependency lexicon and the questions `variance ask` answers from, and returns. Its last line names that process and the log its lines are written to:

  ```text
  follow-ups: the code map, the journeys, the dependency lexicon and the questions are being made by process 48213, and the next variance command waits for it; their lines are written to <cache>/test-selection/<digest>/source-index.bin.follow-ups.log
  ```

  Every later `variance` command waits for that process before it reads anything, and says on stderr that it is waiting. When the process ended before it finished, the next command makes what it left and prints those lines on stderr. In CI, or with `--wait`, `index` makes all four before it returns. `--follow-ups` is what the started process runs, and is refused together with `--wait`.

  The source index is a base and one working layer over it that holds the files changed since the base was written. An update reads again only the files whose bytes changed, rewrites the working layer and never the base, and writes nothing when nothing changed. The started process folds the working layer into the base, writing the two as one new base, once the working layer has a tenth as many records as the base, counting added and deleted files. On Kibana (107,163 files), the update after a one-file edit takes 165 ms over an empty working layer and 220 ms over eleven thousand changed files, and the fold takes 620 ms.

  `prepareCodeMap` in `@variance-authority/sense` and `refreshDependencyLexicon` in `@variance-authority/help` return a promise. `@variance-authority/sense` exports `readySourceIndex`, which folds the working layer into the base, and `@variance-authority/help` exports `refreshWorkspaceFromIndex` and `publishedGeneration`.
- 573afba: `variance ask journey-map` draws the code around a file from the recorded tests that match your words

  `variance ask journey-map --file <path> [--query <words>]`, and the `docs_journey_map` tool on the workspace API server, read the latest recording. They run nothing and open no source. A test is kept when its file path or its name contains any of the `--query` words; with no words, every test that ran the file is kept. The answer says how many recorded tests ran the file and how many were kept, and lists the kept tests smallest first. Then it lists each function of the file with the paths the kept tests took through it. Beyond the file, it lists the functions most kept tests ran, nearest first, and then the functions only some of them ran, grouped with the smallest test of each group. A function beyond the file that at least half of all recorded tests ran is counted and not listed. Every suite with a recording answers under its own name. `journeyMaps(root, file, terms)` in `@variance-authority/sense` returns the map for every suite.
- 573afba: `variance ask orient --files` names the cases that ran a file by importing it, and gives every share and package flow as counts

  The recording credits no case with code that ran while a module was evaluated. For such a file, `orient --files` finds the recorded test files that import it, over the source index, and counts their cases: `5 cases ran it, 3 of them by importing it`. When the source index names no importers, the line says so. In the packages part, every share has its count beside it, and a share over fewer than 10 uses is printed as the count alone, for example `3 of 7`. The package flows of the recorded cases are headed `Observed:` and count the packages each case ran code in together, as combinations and not as calls from one package to another. A `variance ask search` answer that lists exported names ends with the `variance ask orient --files` question for the first file it names. `orientAround` in `@variance-authority/sense` reads the packages and the external dependencies around a set of files in one pass.
- 573afba: `variance ask search` finds an installed package by what it says it does

  `variance ask search --query "state management"` lists, after the name matches, the installed packages that describe that job. When `variance index` refreshes the dependency lexicon, it stores the word stems each installed package uses: from its manifest `description` and `keywords`, its README headings, its package name, and its exported names with the first sentence of their documentation. A package is listed when those stems contain at least half of the distinct stems of the query. A package whose own description, keywords or headings contain them comes before one that matches only through its names. Each row gives the version, the manifest that offers the package and how it declares it, how many times the code imports it, the package's description, and the query words it matched. A question reads only the stored stems and opens no package. A dependency lexicon written before this release answers without these rows until the next `variance index` rewrites it.
- 573afba: `variance ask symbol --from <path>` answers as the workspace that owns the path

  For an installed third-party name, `--from` takes a file or a directory, and the answer uses the manifest that owns it: the version installed for that workspace and the signature declared in that version. Two workspaces that install different versions of one package each get their own signature. When that manifest neither declares nor imports the package, the answer says the name is not usable from the path and lists every manifest that offers it, each with its version.
- 573afba: `variance layers` gives each package its dependency layer and its tier, and against a base names the packages whose own code changed them

  A package that imports no other package of the repository is layer 1. Any other package is one more than the highest layer among the packages it imports. `variance layers` lists every package by layer, read from the code map that `variance index` writes beside the source index. `variance layers --against <index>` compares the checkout with a source index built at a base. It lists each package whose own dependencies changed its layer, with the packages it started or stopped importing, and gives the number of packages that import it and changed layer only as a result. Packages that appeared or vanished are listed apart. The command exits 0 whatever it finds. With `--format markdown` it prints nothing when nothing changed, and its first line is `<!-- variance-authority:layers -->`, so a CI job can post, update or delete one pull-request comment from it. `--format text` and `--format json` are the other two formats.

  Declare `tiers` in the root `variance.config.json` to also place each package by how much code it pulls in. It is a list of line budgets, largest first, for example `"tiers": [200000, 20000, 1000]`. Each entry is one tier, numbered from 0: here tier 0 is 200000, tier 1 is 20000 and tier 2 is 1000. A package is in the highest-numbered tier whose budget fits its size, so a package of 15,000 lines is tier 1 and one of 500 lines is tier 2. Tier 0 holds every package, whatever its size, so its budget only labels it. The size is the lines of code, without blank lines and comments, in the files the package ships and every file they import, through `import()` and through further imports, up to the imports of installed packages. The files a package ships are its files that are not tests and not used only by tests. Type-only imports are not counted. Nobody writes a package's tier down; its imports decide it.

  With `tiers` declared, `variance layers` prints each package's tier, lines and files next to its layer. When part of a package's code could not be sized, such as a stylesheet, a file the index could not parse or an import it could not resolve, the tier prints as `tier ≤ 1`: tier 1 or a lower-numbered one. It names, once, the packages whose manifest has no `exports`, `main`, `module` or `bin` naming a file of theirs, because their shipped code is then taken to start at the files the package's own code never imports. Against a base, it reports tier changes the same way as layer changes, with each package's own lines before and after.

  `variance ask orient` numbers dependency layers from 1. The code map format changes, so a checkout indexed by an earlier version has no layers to read until `variance index` runs again. `packageLayers`, `layerMoves`, `tierMoves`, `declaredTiers`, `parseTiers`, `tierOf` and `tierLabel` in `@variance-authority/sense` are what the command reads.

### Patch Changes

- 3f240e9: `variance ask search`, and any source question asked with `--just-answer`, refuses with exit code `2` when nothing is published for the checkout, and names `variance index` as the command that publishes it. Before, a fresh checkout or worktree printed the refusal as a defect in the tool, with a stack trace under it.
- b3c1bdf: `variance ask uses` and `ask symbol` answer for a name that no entry publishes but that another package imports by the path of its file, such as `addTax` from `@acme/lib/src/internal/math`. They no longer refuse it. Each import is listed with its file and line and marked as a deep import, past the entry the package declares, or as an import by path from a package that declares none. `symbol` also says where the name is declared and why nothing publishes it. A name that is exported without being published and that nothing imports is still refused, and the refusal names the file and line that export it.

  A workspace package with none of `exports`, `main`, `types` or `typings` is no longer skipped. `ask packages` and `ask entrypoint` list it by the files and names other packages import from it, each with the importer's file and line, and none of those imports are called deep. A `.js` `main` with no `types` and no `.d.ts` beside it opens at the `.ts` or `.tsx` source of the same stem, as TypeScript reads it.
- 59be40a: A pnpm workspace's packages open, and `reach` walks past a file the diff deletes

  A root manifest with no `workspaces` reads its members from `pnpm-workspace.yaml`, so `ask entrypoint --package @mui/material` answers on Material UI. The list is read as YAML and its entries as globs, so an entry starting with `!` excludes what it matches, a `**` glob reads every member under it, and a list written at its key's own indent, in flow style or under a byte-order mark reads the same as any other. A member two entries match is read once. A bare `.js` export opens by the `.d.ts` written beside it, and a published name followed through a JavaScript module reads that declaration. A workspace that publishes no package says so in a sentence, where it printed an empty list.

  `variance reach --since <ref>` takes the files the diff deletes out of the walk and names them on stderr. A diff that only deletes refuses, and the refusal names the deleted files.
- 27a4713: An `exports` field written as conditions opens `.`, and a custom condition in `tsconfig.json` is followed

  An `exports` string, an array of fallbacks, or an object with no `.` key now publishes `.`, as Node reads it. Before, each condition key was taken as a subpath, which invented names such as `@tanstack/solid-querytanstack/custom-condition`. An object that mixes subpaths and conditions is refused and the manifest is named, because Node refuses to load it. A condition listed in the package's `tsconfig.json` `customConditions` (through `extends`) is followed to the source it names when it comes before `types`, so Zod's `@zod/source` and TanStack's `@tanstack/custom-condition` open their `src/` files. Every config in that `extends` chain is read as JSONC whatever its name, so a comment in a `tsconfig.base.json` is read rather than refused. A pattern target with no extension, such as `./src/v4/locales/*`, opens one subpath per TypeScript file it matches, spelt with the emitted extension. An import of a subpath that `exports` names exactly is no longer reported as reaching past a published entrypoint when that subpath's source could not be read; it is listed under unreadable instead.
- b2317fa: `variance ask journey-map` says why a file has no map

  When the recording lists nothing for the file you asked about, the answer says why.

  - A test file is named as a test file, with the three modules its recorded tests ran most. Each module shows how many of the file's tests ran it and how many of all recorded tests did.
  - A directory is named as a directory: the map is drawn around one file, so the answer asks for one of the files in it.
  - A path that git does not list in the checkout and the recording does not hold is refused as not in the checkout. The refusal names the recorded path one typo away, as `ask slowest-tests` already does, or else the recorded files with the same name in other directories. A file on disk that git ignores is named as ignored instead.
  - A file that existed at the commit the recording was made at and is gone from the checkout is named as deleted since, from the CLI and from `journeyMap` alike.
  - A file that did not exist at that commit is named as new since the recording.
  - For any other file, the answer says no recorded test loaded it only when git lists it at that commit, the test run instruments files of its kind, and the recording lists other files in the same directory. Files in the directories below do not count, and a file at the repository root is judged by the files at the root. Even then the answer names the one case the recording cannot rule out: a module the test run is configured to leave uninstrumented. Otherwise the answer says the recording cannot tell, and why.
  - The path may be spelled through `..` or from the root of the file system; the map names it from the root of the checkout. A path outside the checkout is refused as outside it.
  - `journeyMap` and `journeyMaps` take the listing `checkoutListing` returns, so a caller that already asked git about the path does not ask again.
  - `ask journey-map` and `ask slowest-tests` share one check for a path that is not in the checkout. It accepts a new file that git lists as untracked and not ignored, which `ask slowest-tests` refused before.
- 2f75494: `ask symbol` answers a re-exported name through the door the workspace imports it by

  When several packages publish one declaration, as every TanStack Query adapter re-exports `@tanstack/query-core`, the answer led with the first package read and its own count, so `QueryObserver` came back as imported from `@tanstack/angular-query-experimental` and "used by nothing outside its own package". The door with the most importing packages, then the most imports, now leads; the others follow under "Also published by".

## 0.12.0

### Minor Changes

- 0d67928: `symbol` names the README of a dependency that ships no declarations, and the passage that names the symbol
- 63751d2: `variance ask orient --files` names the calls into and out of each file

  `variance index` now walks each case of the latest recording over the static call graph and writes the result beside the source index. `orient --files <path>[:<line>]` reads it: for each file, the functions the most cases ran, the functions in other files that call into it and those it calls, each with its case count and how the call is known, and the package flows those cases take through the file. With a line, the calls narrow to the function holding it, and a line written after the recording says so. When the recording or the index changed after the walk, the answer says `not prepared` and why, and never answers from an older walk. The walk resolves an import the way the test runner did, through each Vite or Vitest config's `resolve.alias`.

## 0.11.0

### Minor Changes

- 7556a03: The cache is inside the checkout. Without `cacheRoot` in `variance.config.json`, it is `node_modules/.cache/variance-authority` at the repository root, so a coding agent whose sandbox allows writes only in the working tree records and reads the same cache as your terminal and CI. `XDG_CACHE_HOME` is no longer read; `VARIANCE_AUTHORITY_CACHE`, an absolute path, names the cache directory for a harness that keeps its runs apart. A recording under `~/.cache/variance-authority` is not read, so the first `yarn test` after upgrading records again. `variance index` also publishes the value `variance ask` answers from, so `ask search` answers in a fresh checkout, and prints a `questions:` line saying where it is or why it could not be written. [The cache](https://variance-authority.dev/docs/cache) page describes the order.

  `readWorkspace` in `@variance-authority/help` takes `packs`, whether the scan reads bytes from Git's object store, and `saveIndex`, whether publishing also writes the scan's records back to the source index; `variance index` turns it off, because it has just published that index itself.

### Patch Changes

- 56282b1: `variance index` exits `2` with `source index not written: <reason>, at <path>` when the file system refuses the index, instead of reporting it built. `updateSourceIndex` returns the refusal as `refused`; a scan anywhere else still treats an unwritable cache as a cold next run. A `variance ask` question no longer narrows the source index it reads: a workspace whose path runs through a link, such as a checkout under macOS's `/var`, is scanned whole, and a scan of only some of a repository's directories publishes its answer without writing over the index of the whole. Before, either one could leave `variance select` unable to trace a lockfile bump to the tests it reaches.

## 0.10.0

### Minor Changes

- 947337c: A test-selection recording keeps each test file's and each test case's duration as its runner reported it

  The coverage file gains a `tests.duration` column: the whole milliseconds Vitest, Jest or Rstest reported for the file, or the `duration` you pass to `startRecording().finish()`. The case index gains the same column for each case: Vitest's task result, Jest's assertion result, Rstest's test result, or the `duration` of a case in the `cases` you pass to `finish()`. A file or case the runner reported nothing for has no duration, never zero, and recordings written before this open with every duration absent.

  `variance ask slowest-tests` (`docs_slowest_tests`) lists the files, then the cases, the latest recorded run spent longest in. `--from <path>[,...]` keeps the tests declared under those paths, `--to <path>[,...]` keeps the tests the recording says entered code in them, and the two combine; counts are within that scope, a `to` path the recording has no row for is named as unrecorded, and a path in neither the recording nor the checkout is refused with the nearest recorded path. `recordedDurations` and `recordedPaths` in `@variance-authority/sense` are the reading behind it. `didYouMean` and `nearest` move to `@variance-authority/mcp/tools`, so both binaries suggest a name the same way.
- 25297df: `variance ask orient` takes the files you already have, and searches no text

  `orient --files <path>[,...]` (`files` on `docs_orient`) answers each file in the order you gave it: its package, or that the source index does not hold it, then what those packages take from other packages and what other packages take from them, and the recorded cases that ran each file. `--query` is gone: finding a file is what `search`, `symbol` and `grep` are for, and a call without files names them. Nothing in the answer reads a file's text, so it no longer runs `git grep` over every tracked file once per word.

### Patch Changes

- 68c9240: `export default name` records `name` as the export's `local`, where it recorded `default`. The exported name already says `default`, and the identifier is what joins the default to the file's own declaration or to the import it republishes, through that request's bindings. A default that is an expression or an anonymous declaration still has no `local`. Stored parses are read again once, because the source index they are kept in moves to a new version.

  Help follows `export default name` to its import by that `local`, so a comment between `default` and the name no longer stops it with "no declaration there says what it is". A name the file declares is still answered by its declaration: `export const logger = OriginalLogger` is a `const`, as TypeScript's declaration emit publishes it.

## 0.9.0

### Patch Changes

- aa57273: `ask uses` finds a name your code reads off `import()` or `import * as`. It used to answer that nothing imported `narrowByJourneys` when `select-command.ts` read it as `selection.narrowByJourneys` after `const selection = await import(…)`. Such a site now names the line that loads the module, and an `import()` site says the module loads when that call runs, not when the file loads.

  The parse carries these reads as `members`, apart from each request's `bindings`, so test selection reads exactly what it read before. The source index moves to version 12 and the help snapshot to version 3, and each is rebuilt on the first question after the upgrade.
- 47e6664: What the CLI, the MCP tools, the servers and the GitHub action print is shorter. An explanation that repeated on every row now prints once, as a header or on the first line that needs it. The reasoning behind an answer stays in the source and is no longer printed. The source snapshot footer is one line, `Snapshot <time>.`

  A changed file in a language the verdict does not read, such as Rust or Python, now reads as `unread (not a JavaScript or TypeScript module)` instead of as a file that does not parse. It is charged the same way.
- 990ac1a: The agent skills name the commands that ship

  The test-selection skill no longer says there is no command line: it routes
  to `variance select`, `reach`, `index` and `covering`. The CLI skill lists
  every command that reads no config, and covers `covering --hops`, `--cases`,
  the per-file rows, `gained` motion and the `unrecorded` refusal. The workspace
  skill names `variance ask` as the same six questions.
- 93d53c8: One `variance-authority` skill ships in `@variance-authority/cli`, with a reference file per question, and `variance doctor` says whether your agent can find it

  The skill lives at `skills/variance-authority/`, where skill finders that read
  `skills/<name>/SKILL.md` see it. Its `SKILL.md` routes each question to one file
  under `references/`: reading a run, locating a subject, a live run, producers,
  covering, test selection and its wiring, distillation, the workspace API and
  MCP. It now also holds the test-selection guidance that shipped in
  `@variance-authority/sense` and the workspace-API guidance that shipped in
  `@variance-authority/help`; neither package ships a skill any more.

  `variance doctor` looks in `.agents/skills` and `.claude/skills`, in the project
  and your home directory, and reports each shipped skill as a link, a matching
  copy or a stale copy. For a skill it cannot find, it prints the `ln -s` that
  would serve it. It writes nothing, and the finding never changes the exit code.

## 0.8.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.8.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.7.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.6.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.10

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.9

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.8

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.7

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.6

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.5

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.4

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.3

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.2

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.0

### Patch Changes

- 8e2a8e5: One connection answers about the run and about the code

  `variance serve` served the report tools and nothing else. An agent in a
  workspace that already had the CLI still had to configure
  `variance-authority-help` as a second MCP server to ask what a package
  publishes or where a name is declared — and that second server was the only
  place a start point could be said at all, because `serve` passed no checkout
  root, so `from` and `to` were refused over the transport the workspace was
  already using. The six source questions had been on `variance ask` since the
  fold began; the fold stopped at the shell.

  Both tool sets now mount over one composite subject, so `tools/list` on
  `variance serve` returns the twelve questions about the run and the six about
  the source, and the six read the checkout the server was started in. Which
  half is read is decided by the question: a report is a file and is re-read on
  every request, a workspace reading is a scan and happens only when one of the
  six is what was asked, so a connection that never asks about the source never
  pays for one.

  Two options on `serve` in `@variance-authority/mcp` carry that, and are useful
  to anyone hosting these tools over more than one subject. `subject` is now
  handed the name of the tool a request calls, where it calls one, so a host can
  read only the half the question needs. `remember` says what is worth keeping
  for the next request, in place of the default structured clone of the whole
  subject: the one tool that compares this request with the last one compares
  reports, and cloning a whole workspace reading on every successful call would
  buy that comparison nothing.

  `@variance-authority/help` is unchanged as a package. What changed is what its
  pages say: a workspace that has the CLI needs nothing from it over either
  transport, and the standalone binary is for the workspace that runs no visual
  suite.

## 0.4.1

### Patch Changes

- Say who expands the query

  `variance_locate` and `docs_search` match the words they are given and expand
  nothing: no thesaurus, no stemming past a trailing plural, no model. That was
  true before and said only in the source, so an agent holding `auth` against a
  repository that writes `CredentialGate` read a miss as an absence rather than as
  a wrong vocabulary, and asked the same question again in longer words.

  Both tools now say it in the description the caller reads, and both skills say what
  to do instead: ask again in a different kind of name — what the screen says, what a
  component is likely called, the file it is likely declared in — rather than a
  reworded description of the same thing. The caller holds the ticket and the
  codebase the word came from, which is the context a shipped synonym table would
  be guessing at.

## 0.4.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.3.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.2.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.1.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.1.0

First release.
