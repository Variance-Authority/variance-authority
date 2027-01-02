# @variance-authority/sense

## 0.44.0

### Minor Changes

- 527089a: With `share.sourceIndex` on, a directory or HTTP share is sent CI's source index
  compressed: 85 MB instead of 293 MB for Kibana's 115,177 files. Each job or
  checkout that fetches it downloads that much less. A git share is unchanged,
  because git compresses what it stores.
  `carriedSourceIndex` takes `'zstd'` to carry its pieces so. The first publish after
  the upgrade sends the whole index again.

  A checkout on an older release that reads the same index format cannot place a
  compressed index, and keeps its own or reads every file until it is upgraded.
- f3aca59: An edit to an Angular component's template or stylesheet reaches the component and its tests. The source scan reads the strings in `templateUrl`, `styleUrl` and `styleUrls` of a class decorated with `Component` from `@angular/core` as requests from the component's own file, and one that names no file is listed under `unresolved`. `variance reach` walks from a changed file in a language it does not read when a file it does read names it, such as a template or an imported `.json`, where it left the file out and refused a diff of nothing else. A `/// <depends path=".github/check.yml" />`, whose first folder starts with a dot, is read from its own file and not as a package's name. The source index is written in a new format version, so the first `variance index` after the upgrade scans the whole checkout.
- b9d235f: `variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file to name instead: the first on the way that declares something, loads a module for itself or is named by its package's `sideEffects`, however many re-exports stand before it. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a listed barrel says when its package declares an entry that leads to no source file, when its package's `sideEffects` names it, and when it loads a module for itself. `--from` asks about one barrel or one folder. The answer changes no file.
- 92ca373: `variance coverage --deferrable-imports` lists the imports that only the top level of a file uses, the one that brings in the most code first, with the line of each use.
- 5c526cc: `distillFile`, `distillScope` and `scopeRows`, and the `scope` and `file` of what `readDistillRecords` returns, take the checkout's source tree as `tree`, which `sourceTreeOf` draws from its source index, in place of the file graph as `relations`.
- a47543b: `importReferences` answers `regardless`, a map from each file an import loads whatever the importer uses of it to why, `handed` or `effect`. It replaces `passed` and `effects`.
- ed63390: `variance review --format markdown` says whether the change edited the code that lost cases. Functions no case runs any more, and functions fewer cases run, are named under "in code the change edited" or "in code the change did not edit". Before, code run by fewer cases was counted as changed even when the change touched only documentation. In `review.json`, in `covering --against <record> --format json` and in what `caseMotion` returns, each such region carries `edited`. It is left out, and the comment says it is not known, for a function whose only changed line also opens or closes a function nested in it, as in `xs.map((x) => {`, and for a `review.json` kept by an older version.

  A list of moved functions in `covering`, `coverage` and `review` names the first four and counts the rest, where past four it gave only a count, and it names a method apart from its class.

  `variance grow` marks as changed only the branches of the callback a change is in. Before, it marked those of every callback of the same name in the file. A branch outside every function is marked when the change edited the top level.
- 2562109: The index reads Vue and Svelte single-file components. What a `.vue` or `.svelte` file imports in its script blocks, and what its style blocks import, is now in the graph, so `ask uses` lists the component at its own line, `reach` walks through it, and a change to a module it imports selects the tests that load it. The template is not read: a component used only in markup, without an import, is not listed.

### Patch Changes

- b3a129b: On macOS, the first `variance ask symbol`, `ask uses` or `ask search` after the
  source index has left memory answers sooner: the system is asked for the whole
  index at once. On Kibana, 115,177 files on Apple silicon, a cold `ask symbol`
  went from 573 ms to 324 ms. Linux is asked the same way, and was not measured.
  Windows is unchanged.
- b664665: A job recorded with `variance job` now runs when a package it read is updated. The files under `node_modules` are not in git, so the record dropped them, and a change to the lockfile alone skipped a job that reads installed packages without opening the lockfile. The record now holds the nearest tracked lockfile for each install the job read, and both where two stand in one folder. It knows the lockfiles of npm, Yarn and pnpm; a Bun lockfile has to be named under `before`. Record the job again to get this.

  `@variance-authority/sense/lock` exports `lockfilesNear(folder, has)`: the lockfiles of the nearest folder, from that one up, where `has` finds any.
- 147a80a: `variance select` keeps a Rust test that takes a function sharing its name with a module, as `tiny::add(1)` or `use tiny::add`, whether the crate's root declares the function beside `pub mod add`, or re-exports it with `pub use add::add` or a `pub use` that ends in `*`. Before, a selection made from imports left the test out when the function changed, or when the file declaring or re-exporting it did. A path that only passes through a module, as `tiny::add::helper()`, is not taken for the function. The source index moves to format version 73, so the next command builds the index again.
- 433506f: A named re-export added to a file, removed from it or pointed at another module, such as `export { Button } from './button'` or `export * as icons from './icons'`, selects the tests that read that name through the file. It used to select every test that loaded the file, which for a package index is most of the suite. When loading the module does something, declare it in the package's `sideEffects`, as for an import. `export * from` and `export {} from` still select every test that loaded the file, and so does any re-export when `variance select` reads a journey file, which goes by changed lines.

  `variance reach`, `variance run` and `variance select --precision symbol` now reach every importer of a changed file that its package's `sideEffects` declares, or that starts or stops loading a declared one. They followed only the exports that moved. `variance reach` brings the source index up to the checkout before it reads it, so on a workstation it no longer needs `variance index` after each edit; in CI the index still has to be published once. With `source.relations` off, `variance run --since` reads the source index when a change adds or removes an import, to see what the import loads, and where it cannot, observes every subject that loaded the file and prints why. `seedPaths` and the taint reader refuse with an error where the native addon is unavailable, as a scan does. The line `select` and `run` print for a file names an import no file graph could follow, and a selection from a journey file says when it charges the changed lines alone.
- ec049b9: `variance select` keeps a Rust test that names a crate only in the body of its own `macro_rules!`, or only by a path with a leading `::`, as `::tiny::add::a(1)` does. An edit to that module left the test out. A leading `::` now starts at the crate even where the file has a module of the same name. Still not read in a macro: a path built from its variables or from `$crate`, and a `use` of a list, as `use tiny::{add::a};`. The source index moves to format version 75, so the next command builds the index again.
- 872c775: `variance ask` finds a `pub` or `pub(crate)` Rust item inside `pub mod … { }`, by its own name or by its module path, and says it is exported. `ask symbol` and `ask uses` said that no file declared it, and `ask search` left it out.

  The list `ask search` headed "without being exported" now holds such an item too, and is headed "outside the file's exports".
- e50cd0d: `variance select` keeps a Rust test that names a changed module or crate by a word of the language, as `tiny::r#gen::a(1)` does. `r#` was read as part of the name, so `mod r#gen;` found no `src/gen.rs`, and the tests that reach that file were left out. `r#gen` and `gen` are now one name in a `mod`, a `use`, an `extern crate`, a path and a macro's arguments, and `variance ask symbol`, `ask uses` and `ask search` take either spelling. A recording made by `variance cargo` names the function `r#gen` as `gen` too, the name `ask` prints, so `covering --function gen` finds it. The source index moves to format version 74, so the next command builds the index again.
- fcc68b7: An updated source index gives the same answers about Rust as a new one when an edit adds or removes a function, a `mod` line or a `pub use` line, and when a crate gets its first root file or a new name, or a `#[path]` target in a new folder is added. Before, a test that names the function by its whole path, as `tiny::add::extra()`, and was indexed before the function existed kept its old answer: `variance select` left the test out, and `ask uses` did not list it. The files whose paths pass through the edited one are resolved again, without being parsed again, and an edit inside a function body resolves nothing else. The source index moves to format version 77, so the next command builds the index again.
- 39b998a: `variance coverage` counts what a test ran over uncommitted edits, as `variance covering` already does. Before, a region that only such a run entered was counted as never run, and a suite that had run only before a commit was refused as not recorded. `variance review --coverage` counts such runs too.
- aad801c: `variance covering --file` answers a file from the mainline's record in a checkout whose own record holds part of a suite, where it refused the file as never loaded. A record now says it holds part of the suite when its first run, and every run since, left test files out and said so: a shard, a selection that skipped test files, or a file filter under Vitest. A file named to Jest, Playwright, rstest or `node:test` is not said, nor is a run of some of a runner's projects, nor any `variance run` over stories or pages. A file none of those runs loaded is asked of the mainline record this machine holds, which frames the file by its own text and says where each of its tests ran; the test files this checkout ran whole, and those it no longer has, are not named from it, and one it ran only in part still is. A record of the whole suite, or one whose runner did not say what it left out, still refuses the file. The note that opens the answer names the mainline and its commit.
- c863812: `variance distill` no longer says that a line uses an import when the name on it is a parameter or a local variable spelled the same.

  `variance select` no longer runs a test because a parameter or a local variable is spelled like the constant that changed.
- dfbb899: A module in which a keyword touches the expression after it, as in minified `else/a/.test(b)&&c()` or `typeof/a/.exec(b)`, now runs when it is recorded. Before, it failed to load with a `SyntaxError` or threw a `ReferenceError` naming `else__vaP` or `typeof__vaP`. The production builds Vue publishes for a browser failed to load this way when recorded in `entries` mode.

## 0.43.0

### Minor Changes

- 9288b6d: `variance select` in a pull request that merges into another pull request's branch runs the tests its own change needs. The tests that only the pull requests below it reach are left to them and counted. When the base branch is not in the checkout, the output names the branch to fetch and those tests run.

  A later push of any pull request, stacked or not, no longer runs the tests that its first push left to the mainline. A test that a commit of the branch below now calls into your change through still runs.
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
- a83d72b: `variance coverage --module-state` lists the top-level variables that a module's functions write, each write with its line and what it does: an assignment, a change of a member, or a call of a method that changes an array, a map or a set.
- cf5c422: `variance coverage --at-load` lists what modules call, construct and extend while they load, with how many test files ran each before their first test. What only a setup file loaded is listed apart, and a use an expression may have passed over is marked `maybe`. A type assertion inside an optional chain, as in `v?.items!.get()?.x`, is recorded as the same code without it is. A route path read through `import paths = require('./paths')` is followed to its constant. `variance covering` names the test files that loaded each of two functions written on one line apart, where it gave both the loaders of either; `testFilesLoadingFromView` takes no region, `loadersByRegion` answers for every region of a file, and `CoveringOptions.loadedIn` takes a region's address. A test whose callback stands under a type assertion, as in `it('adds', (() => {}) as any)`, keeps its title in a journey.
- 5adc1ff: `variance daemon` keeps the source index current while files change. While it runs, a question from `variance ask` or an MCP server waits until the index covers every change made before it, so an answer right after an edit or a branch switch is right without running `variance index`. It listens to Watchman where Watchman already watches the checkout, and to the operating system's file events otherwise. With no daemon running, questions answer as before.

  An update under a Watchman watch no longer slows down when thousands of files change at once.

  `variance index --wait` exits `2` when it could not write the questions, the dependency lexicon or the code map, which `variance ask` answers from. It printed the reason and exited `0` before. When a run without `--wait` could not write one of them, the next command that reads them now says why and exits `2`.

  `snapshotLine`, which words the line that dates an answer, is now exported by `@variance-authority/sense/source-index` and no longer by `@variance-authority/help`.
- c322621: `variance select`, and a test run with `VARIANCE_AUTHORITY_SINCE`, narrow before
  any run is recorded. Where the record holds a test file, the code it ran decides,
  as before. Where it does not (no record, a record with no coverage, a suite with
  `precision: file`, or one new test file), the test file runs when it is changed
  or imports a changed file or a package the lockfile moved, and is left out
  otherwise. Each part of a change is answered by itself, and a test runs when any
  of them selects it. The answer is the same in
  CI and on a laptop, and the source index is built if it is missing. Before, all
  of these ran every test file, and a new test ran on every change until a run
  recorded it.

  The `--local` flag and the `VARIANCE_AUTHORITY_LOCAL` variable are removed:
  delete them where you set them. Only a changed file that the suite names in
  `before` runs the whole suite. A lockfile that cannot be compared selects no test
  and is named in the output, and the rest of the change selects as it would
  without it; list it in `before` to run everything when it
  changes. A `--since` that git cannot read is refused with a non-zero exit,
  and so is a CI checkout too shallow to hold the merge base with the mainline:
  fetch it with `fetch-depth: 0`, or name the base with `--since`. A job, which has
  no imports, still runs when its record cannot answer.

  A test that depends on a change without importing it is found by a run that asks
  for no selection, so keep one on your main branch. That run also makes the
  record.
- 986949b: `variance trial` shows what test selection would have skipped on pull requests that ran every test. `variance trial report` names each failure selection would have missed and how high the miss rate can still be. `variance trial run -- <test command>` runs every test and keeps what the report reads, and the review action uploads it.
- ab2c8c4: `variance ask uses` and `docs_uses` say how a component or a function is called before they list where. For the source files that import it, the answer counts how many write each prop or each argument, and names the literal values and object keys that two or more of them share, so a new call can follow the ones already here. A file that spreads into the call is counted apart, as one where more may be set.

### Patch Changes

- 3e2f383: `variance.config.json` may hold comments and trailing commas, and every command and test runner reads it the same way. A command refuses a file that still does not parse by its path, line and column, and no longer reported as a defect in the tool.
- d53214c: `variance select` keeps a Rust test that calls a crate of the repository by its path, as `tiny::a::a(1)` or `assert_eq!(tiny::a::a(1), 2)`, with no `use` above it. Before, a selection made from imports left that test out when the crate changed, and `variance ask uses` did not list the call. The source index moves to format version 72, so the next command builds the index again.
- da0ed48: A selected run that keeps no test because no recorded test entered the edit to a
  function now names the changed file and the `variance covering --since` command
  that lists the lines no test covers. A comment edit prints neither, and neither
  does a file the record holds no row of, or a change that any recorded test
  entered.
- e0e872f: `variance culprit --records` reads the run's records in a project that declares no suites, so its red run gets a verdict and the action can open the revert. It answered that the run kept no record. Which files in the artifact are records follows from the suites the root config declares at the commit the run tested, and a record made at another commit, such as one a restored cache left there, is no longer read as this run's. The command says on stderr how many it passed over. `variance share --from-queue` passes over a record of a suite the checkout does not declare, where one stopped the publish of every other, and a merge queue run that kept only such records counts as one that kept none, so the pull request's run is asked. It reads the one record of a checkout that declares no suites. `@variance-authority/sense/record-location` exports `isRecordFile`, which says whether a file is where a checkout with those suites keeps a record, `@variance-authority/sense/coverage` exports `recordMadeAt`, the commit a record was made at, and `@variance-authority/sense/suites` exports `suitesIn`, the suites a root config read at any commit declares.
- af0c949: A run whose application is not started ends with `nothing is listening at <origin>` instead of a message that calls it a defect in the tool. A run that records tests ends the same way when all of its routes are on that one server; before, it listed every route as not observed. The exit code is `2`. A server that stops while the run is reading routes still costs only the routes the run had not read.

  A run that records tests no longer says that the application is built without probes when it could read no page and nothing reported.
- 5c0432b: The CLI's skill says that `declined:` also answers a change to a file under a directory named in `before`, to a file or an installed package that a `before` file imports (`import type` aside) or names in `/// <depends>`, directly or through others, and to a `package.json` that could change how one of those files loads, and that `widened` under `--format json` holds the reason everything runs. The README of `@variance-authority/sense` says the line names the affected file the suite rests on and the `before` entry that reaches it.
- a8661d0: What a module puts in another module's `Map` through `getOrInsert` or `getOrInsertComputed` as it loads is in every session, as it is through `set`.
- 8ad427c: After an edit to an installed package or to a workspace's dependencies, `variance index` keeps the dependencies whose answer came from files and directories that did not change, and resolves the others again. Before, it resolved every dependency of every workspace. On an Apple M4 Max, in Material UI enlarged to 18,429 dependencies, an edit to 44 files took 9 to 14 s where it took 26 to 28 s, 7 to 11 s of it in this step where it was 24 to 26 s; in Material UI itself the step went from 0.7–0.9 s to 0.5–0.7 s of a command of about 2 s. An index built from an empty cache takes longer: about 26 to 31 s on the enlarged checkout, from about 23 s. A package installed or removed changes its `node_modules` directory, so every dependency looked up through that directory is resolved again. A dependency linked to a directory of the checkout, one that was not found, and one that the tsconfig's `paths` or `baseUrl` may answer are still resolved every time. An edit to the project's tsconfig still resolves every dependency again, and so does the first run after upgrading.
- 58dd2cb: A test that only imports a class whose constructor declares a parameter property, such as `constructor(readonly name: string)`, is no longer recorded as having run that constructor, so an edit to it selects the tests that construct the class.

  The same correction reaches other compiled code: a loop, branch or closure on an indented line is no longer recorded as run because the code in front of it ran.
- a18df03: Select recorded test suites in Rust for lockfile and manifest changes, carried runs, and distance cuts. Test runners and the shard planner use the same selector as the command. The lockfile API uses the native readers too.
- dda664a: A Vite dev server with `testSelectionProbes` no longer fails at random on a module that two environments transform at once, or whose file is saved while it is transformed. It said "left no map back" of a built module that ships its source map, and "a text for it that is not the file on disk" of a source file. A file that another plugin loads without a source map can still be refused when it is saved during its transform.
- 1f81340: A recorded Vitest run whose test files use two environments, such as jsdom and Node, no longer fails at random with "left no map back" on a built module that ships its source map.
- 45a4f08: With `variance daemon` running, test selection can stage large batches of edits faster by packing temporary Git objects together.
- 65969ee: After an edit, `variance index` updates the questions `variance ask` answers from by reading only the files that changed since the source index was last written whole, and the packages that reach them or that they use. It read the whole repository before. On a generated monorepo of 4,000 packages, that step takes about 0.11 s after a one-file edit, where it took about 0.7 s. When it still reads everything, the `questions:` line says why. The first run after upgrading publishes the questions whole.
- e713d4f: Test runners avoid a second checkout scan when changed regions or setup files rule out every local pass for the selected tests.
- 3498101: With `variance daemon` running, a test run learns which files changed without scanning the checkout, inside a sandbox too: it needs no socket. The daemon answers before it updates the index, and a run that gets no answer in 2 seconds has Git read the checkout.
- 15a4a57: When every recorded run was over uncommitted files, `variance select` and a test
  run with `VARIANCE_AUTHORITY_SINCE` say so, and that the record counts from its
  first run at a commit. Before, they said that no execution journal exists, or,
  after a Playwright run, that the record holds no coverage. The choice of tests is
  the same.
- 42c3db0: A run over edits you have not committed is kept in a recording of its own, beside
  the recording of the runs at commits. `variance select` compares every change
  with the commit, then leaves out the tests that passed over the same edits and
  names the ones that failed or did not finish. It answers without starting Node.

  The cache no longer holds the text of any file. `variance prune` removes the
  `.texts` directories an earlier version left. `variance covering` says that a
  line is not known when the only run that reached it was over a text that is gone.

  `variance covering` no longer says a line is the same in a text git writes no
  line for, such as one holding a NUL. It says that this is not known.
- 95ab266: `variance select` honours `relations: false` in a suite's configuration again. A
  changed file the suite's record did not measure keeps no test in the run, and is
  named under `declined`. Before, the tests that import such a file ran, because
  the fast path that answers without Node did not read the setting.
- aa4d8d3: The README's quickstart commits the setup before the first recorded run, and says that without a snapshot the test files that import a changed file run.

## 0.42.0

### Minor Changes

- fee92ee: A run under `--shard` that selects with `VARIANCE_AUTHORITY_SINCE` stops before
  its first test when `VARIANCE_AUTHORITY_READING` names no reading. Each shard
  would otherwise read the change for itself, and two reads can differ, so a
  selected test file could run in no shard while the build passed. Write the
  reading once with `variance shards --since <ref> --hand <file>` and set
  `VARIANCE_AUTHORITY_READING` to that file in every shard. This holds under
  Vitest, Jest, Playwright and Rstest, and for a `test:` command with `--shard`
  under the `variance/review` action when the action turns selection on.
- 290cd4f: `variance covering` answers from the recorded regions alone, for a file, a line, a function or a change. Code between `variance-disable` and `variance-enable` is in no region of its own, so the tests that entered the code around it answer for it, as `select` already runs them. `covering` no longer says such code is left out, and its JSON has no `leftOut`. Before, an edit that joined such a function to the one below it made `covering` say that the tested function was left out. `variance review`, `variance grow --since` and the lines `variance ask uses` marks as unrun read a region the same way, so `review` no longer says that a comment leaves a region out, and its JSON never says `left-out`. `variance grow --file` still names the lines a comment leaves out, and a comment without its other half.

  `variance ask uses` marks a line of an edited file as `covering --line` answers for it. In a function the edit renamed, it says that it is not known whether a case ran the line.

  `variance covering --since` says that a changed region ran only while its module loaded, counts it apart, and names the tests that loaded it, or says that they are not listed or that nothing names them. Before, it said that no case covered the region. `variance grow --since` offers a test for an edited region whose code a comment disables in part, as for any other, beside the lines the comment leaves out. It names no region that stands on disabled lines alone, such as the top of a file a comment disables whole. In `variance grow`'s JSON, `reach` is never `left-out`.

  `variance covering --file <path>`, with `--function <name>` or without, gives a function an edit touched its own lines, and not those of a function written against its first or last line. Before, it could give a branch no case took the lines of the new function, and list the new function's lines under the edited one's cases. A function the edit renamed or deleted is given no lines, and no edited function is given any while the file does not parse or in a language whose functions the reader does not cut, such as Java or Kotlin. `covering --file` lists the lines of a function it cannot place under `unknown`, with why, and under no case, and `--line` and `--function` do the same for such a line and for a part no case ran. A part no case ran keeps its own lines when the edit splits the line it shared with another. A line written against the first or last line of a part that closes on no line of its own, such as the rest of a body after an early return, is in that part. Code an edit carried unchanged from one function into another is not known, whether the file, the function or the line is asked. A function written since the run is no longer listed as code the module ran while loading. When a file holds two functions of the asked name and an edit leaves either without lines, whether the function differs from the one that ran is said to be not known.

  `variance covering --file <path> --format refs` names the lines written since the run, as the other formats do. Before, it left them out.

  `variance coverage`, `variance grow` and `covering`'s comparison with another record read a region as the same one when an edit only wrote a line against its first or last line. Before, they read it as one region deleted and another written.

  `@variance-authority/sense/change` exports `placeRegions` with its answer's type `PlacedRegions`: where a file's recorded regions stand in its text now. A mapped `Placement` holds that text and the hunks that lead to it, as `edit`. `@variance-authority/sense/cases` exports `regionAddresses`, the address a record names each region of a module by. `@variance-authority/sense/execution` exports `NO_LINE`, both ends of a region with no known lines. `@variance-authority/sense/grow-area` no longer exports `leftOutOf`, `meetsLeftOut` or `RecordOfRows`, and its `GrowAsk` takes `leftOut`, the lines a comment leaves out. In `Reach` and `RangeState` there is no `left-out`, and `CoveringRegion` and the options of `coveringChange` have no `leftOut`.
- d549c1e: `variance distill` finds the functions that use an import in one question to the record, so a large generated module that uses its imports everywhere is no longer slow. `innermostAt` is gone from `@variance-authority/sense/execution`, and `DistillRecords` answers `places` in place of `regions`, whose regions no longer carry `kind`, `endLine` or `source`.
- 972441d: `ask grep --test` and `ask symbol --line` place their files' lines at a recording's commit from one `git diff`, where they started one for each file. `ask orient --budget` asks once for the files around each line and once for its case. Placing lines in 800 files took 9.2 s and takes 0.09 s. Only a few hundred names fit on one command line, so more files take a few diffs. Lines between two edits no longer read as edited under git's `diff.interHunkContext` setting.

  `linesThen` from `@variance-authority/sense/journeys` takes a list of files with their lines, and returns one answer to a file in that order. It took one file.
- 63bd1da: A Playwright recording names the Node programs each spec started

  A configuration wrapped in `withTestSelection` watches its workers, and every spec
  is given all its worker started. A spec with an attempt that gave no answer, such as
  one whose worker died, reads as unwatched. No selection reads the starts yet.
- ab35bf5: The coverage record says what is known of the Node programs a test file started

  A test that runs a script in a process of its own depends on files the record does
  not name. The record (format 15) can now hold, per test file, the Node programs it
  started and the module that started each, in new `tests.watch`, `tests.started` and
  `started.*` columns. A file whose programs nobody can watch, such as a pytest, Cargo or
  JUnit one, says so, and a file from a JavaScript record of format 14 reads as
  unwatched. No selection reads the columns yet.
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
- 90c1138: `variance select` runs the tests that load a file through `import.meta.glob` when that file is edited, added or removed. The source index lists an edge from the call to every file below the directory its pattern names whose name ends as the pattern does, for eager and lazy globs and for arrays of patterns. Before, an edited file was printed as `unseen` and its tests were not selected. A file in that directory that the pattern excludes or does not match can select those tests too. A file in a directory the scan excludes, such as `dist/`, gets no edge. A pattern that is not a relative string literal, or an option that changes what the call loads, is counted among what the file leaves unread, and a file added under it still selects no test. `variance restrictions` does not check the files a glob could load. The source index format moves to 70, so the next command builds the index again.
- 267fc60: Landing a run's cases writes the last-run section and the set of files with no base in the native addon, in the job that lays the index, where it used to scan a list of every file run before for each file landed. Landing 12,500 test files at the commit another 12,500 began the index at took 836 ms and now takes 420 ms, and twice the files take twice the time. The record it writes does not change.
- 8ca0e22: Importing a file as text, such as with `?raw`, no longer marks the file as run whole. A test that loaded the text is selected by an edit anywhere in the file, and the tests that ran the file's code keep the functions they ran, where before one such import dropped them from the record. A raw loader under webpack or Rspack is recorded the same way instead of being refused. `variance covering` says of a file with no recorded line that the suite declares it or a module the test file loaded imported it as text, with `held` now `unrecorded` where it was `declared`, and `variance_ran` names a module that holds only a file's text. A page built before an edit and recorded after it now depends on the text it was built from, so the edit selects its tests, where it could skip them. Record again with this release to get the functions back.
- 89151b9: A shard handed the reading `variance shards --hand` wrote stops before any test when the plan read a record and the shard finds none, or the plan read none and the shard finds one. The error names both and says what to run. Such a shard would split the files by count while the others split them by recorded time, and a test file could run in no shard with every shard green. Give every shard the plan's record with `variance carry hand` and `variance carry receive`. Under Vitest, Jest and Playwright, a shard that runs several passes needs `carry receive` even when nothing is recorded yet: without it, a later pass finds the record its first pass wrote, which the plan did not read, and stops.
- 98dc7f0: `variance select` compares each test with the text it last ran over, uncommitted edits included, when a later run has landed at another commit. Before, it compared such a test with the commit it ran at. A test that passed over an edit was left out after the edit was committed and then taken back, although it could fail on the text in the tree, and it was selected again over the committed edit it had already passed on. Where the text a test ran over is not kept in this cache, the file is read as changed whole, the tests that ran it are selected, and a note names the file. Where the record does not say which uncommitted edits a test ran over, the test is still read from its commit, and the note says that an edit taken back since is not seen and names up to three of those tests and counts the rest. Where the shards `variance land` folds ran over different texts of a file, that file is read as changed whole too, and named; before, such shards left every test in the fold with no edits recorded. Two texts that differ but that git writes no hunks for, as when one holds a NUL byte, are no longer read as unchanged, for a test that ran at the record's own commit too.
- 1c351b8: A Vitest run that leaves out a project of a test file (`--project`, `related`, `--changed`) keeps what that project recorded of the file, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. Under `--project`, a file recorded without cases is still replaced, as is any file by an Rstest run of one project. A file with cases in some of its projects and none in another keeps only the first ones' record, however the other was left out.
- 7432bac: `variance select` selects a test that ran over an uncommitted edit once the edit is undone: in a test file, a setup file or a JSON file the code imports, as well as in source. Before, while the checkout stood at the commit the test ran at, an undone edit to a test file, a setup file or a JSON file the code imports selected nothing and was not named. A run now records every file that differed from its commit, and a note names the files whose text the tree no longer holds. An undone edit to a file that no recorded test holds is not named. An edited file that the run did not measure, such as a JSON file, is recorded without its text, and is read as changed whole. A runs record written by an earlier version does not say which of these files were edited: its tests are read as before, and a note names them until they run again.
- 668399b: `ask grep --test` marks which matching lines a test ran without reading every region of the module for each line, so a common word over a large generated module is no longer slow.
- 8224cc4: Your git config's `diff.*` settings no longer change which lines `variance` reads as changed, except `diff.<driver>.binary`, under which git prints no lines. Before, `diff.srcPrefix` or `diff.dstPrefix` hid changed files, `diff.interHunkContext` counted unchanged lines between two edits as changed, and `diff.orderFile` naming a missing file made git refuse the diff. `variance review` could also miss a package upgraded between the record and the base under `diff.noprefix`. `review`, `select` and `covering --since` read such diffs, `select` skipped nothing when the order file was missing, and `ask grep` left out the tests beside a line then too. `covering --since` now names an untracked entry git shows no diff of, such as a link to a directory, where it left it out. In `@variance-authority/sense/checkout`, `diffLines` replaces `DIFF_UNDECORATED`, `diffNames` lists the files two commits hold differently, and `newFileDiffs` reads the diffs of untracked files, where `newFileDiff` and `newFileShown` left running git to the caller.
- 5831c7d: A Playwright shard handed the plan's record by `variance carry receive` reads it
  in every pass, as a Jest or Vitest shard does. A second pass no longer reads the
  record the first one wrote and stops, so a shard can run its near files first
  and its far ones after.

  With `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE` not set, a Playwright or Rstest shard
  handed that record runs a file the record does not place, such as a new one, only
  in the pass that starts at 0 imports, where every pass ran it.
- b068cb8: `variance culprit --records` reads the failures of a run in time that grows with its cases. The time grew with the square of the unfinished test files, so a run that broke thousands of them waited seconds on each record. Reading a record's failures now needs the Sense native addon, and says so where it is not installed.
- a3df1ff: Selecting tests for many changed lines, and `variance covering` over a whole file, lay a module's regions once instead of reading all of them for every line asked.

## 0.41.0

### Minor Changes

- dace02d: `variance story --amplifiers` marks a benchmark whose loop is in the test itself. A row that no instrumented function was seen calling, where each size of one test makes more calls and more visits each call, reads `driven by the runner`, and carries `driven` in JSON. It used to carry no mark.
- 90988eb: When an edit changes a callback and writes another of the same name beside it,
  the diff may not say which of the two is the old one. `covering --against`,
  `covering --cases last`, `coverage --against` and `grow` no longer pick the
  nearest. `covering` names the base region as one it cannot compare, instead of
  calling it lost. `coverage` counts it apart from the regions added, removed or no
  longer run, and the parts still add up. `grow` credits the older case to neither
  callback and names the region that case ran.

  `caseMotion` returns these regions as `unplaced`, `SuiteChange` counts them as
  `unplaced`, and `GrowArea` lists them as `unsettled`. A `GrowRegion` that an
  older case may have run names the suites in its own `unsettled`.
- 42a3b33: The subpaths a workspace publishes, and the source behind each, are read from its manifests by one reader, in the native addon. `variance index` and `@variance-authority/package` each had their own, and where any package publishes a wildcard the index was built with the second. So one package's wildcard could make `ask symbol` say it cannot tell whether another package, one that inherits its `outDir`, publishes a name.

  The checkout `openWorkspace` returns, from `@variance-authority/sense/checkout`, answers one new question: `offerings(fields)`, the subpaths each published package opens with the source file behind each. Its `holds(path)`, `text(path)` and `files(dir, pattern)` are gone: they served the reader that was removed. `readTexts`, from the same entry, reads a file's text.

  `@variance-authority/package` no longer depends on `tinyglobby`.

  `readOfferings` follows `extends` for `outDir` and `rootDir` when the base sits beside the package's tsconfig, as `variance index` already did, so a package that keeps them in `tsconfig.build.json` opens its source. Under an inherited `outDir`, a JavaScript entry with no source behind it or no `rootDir` to find it by, and a wildcard such as `./dist/*.js`, open nothing, where the built declarations opened before. When a base does not parse, the subpaths that depend on it are named under `unreadable`, or thrown without `tolerant`.

  Both now answer the same in four places where `variance index` was wrong:

  - an entry that opens with a slash starts at the package, not at the root of the file system, a wildcard included. `readOfferings` misspelled the subpaths of such a wildcard, and dropped a JavaScript target under `outDir`;
  - an `outDir` above the package maps nothing back to source;
  - an `outDir` written as an absolute path, or as one that leaves the package and returns, such as `../a/dist`, maps back to source. `readOfferings` did not map it either;
  - `"extends": "./base"` reads `base.json` before a directory named `base`, as `tsc` does. The import walk reads `customConditions` by the same rule, so where both exist an import may resolve under another condition.

  Where a mapped source is missing, the reason names the path without a leading `./`.

  `readOfferings` also maps back through an absolute `rootDir`, reads a tsconfig that is empty, opens with a byte order mark or holds a `#` comment, and takes the last of a key written twice in `package.yaml`, where it threw. It declares a number written `010` there as the text `"010"`. The reason it gives for a file that does not parse is worded by the Rust parser.
- 41ed6bd: An import from `@variance-authority/sense` loads only what answers its question. The two entries that exported nearly the whole package, `@variance-authority/sense` and `@variance-authority/sense/test-selection`, are gone, and each name they held is exported by the entry for the question it answers: `updateSourceIndex` by `sense/published`, `selectTestFiles` by `sense/selection`, `testCoverageFile` by `sense/record-location`. The Entrypoints table of the package's README lists every entry with its question.

  To upgrade, change the path of each import from the two removed entries. Both exported a function named `recordedCases`, and they are two functions: the one from `@variance-authority/sense` is in `sense/orient`, the one from `sense/test-selection` in `sense/cases`. Two names are gone. `journeysApart(file, options)` is `journeyDivergences(await readTestCoverage(file), options)`, both from `sense/coverage`. `defaultInclude`, the rule for which files a run instruments when no `include` is given, is internal. No other function changed its name or its signature.

  Two entries that stay also gave names away. `saidAcross`, `preconditionText` and the types `CasePrecondition` and `Said` moved from `sense/journal` to `sense/case-said`, and the types `InstrumentMode` and `ModuleId` to `sense/instrument`. `parseStackFrames` and `isVendorPath` moved from `@variance-authority/core/attribute` to `@variance-authority/core/format`, beside the type they return.
- e7dd7e6: `variance covering --since <ref> --cases` finds the commits that changed each file in one read of the history, instead of searching every commit once per changed file. `@variance-authority/sense/checkout` exports that read as `commitsTouching`. `firstParentChanges`, `firstParentChangesBetween` and `recentFixes` now read the log through the native addon, and throw when it did not load.
- 822178b: `covering --cases last`, `covering --against`, `review` and `coverage` no longer
  call a region lost when the case that ran it was left out of a run of part of
  its test file. The region is listed as not measured. A region whose
  cases all ran again and stopped entering it is still lost, also when the rest of
  the test file was left out.

  A region is no longer called gained when it runs now and the base marks a case
  that may have run it before. It is listed as not measured at the base, and
  `coverage` counts it apart from the regions newly run.

  `caseMotion` and `coverageChange` read which cases are not known to run a region
  from the two indexes, where they are marked `overwritten`: a case marked
  anywhere in a module has not run since the code of that module changed. The
  `stands` option is gone. `SuiteChange` has a new count, `unknownBefore`.

  A run now marks a case it left out in two situations where it kept no mark. When
  an edit deleted the region the case ran, or wrote another one at its address,
  the mark goes on the nearest region around it. When an edit moved no line and
  the run did not load the edited file, the case is no longer named as covering
  the edited region.
- aae84d0: `variance proves` removes each entry of an array written inside a function, one
  at a time, and names the entries no test noticed. A function that builds its
  results from a table, such as a loop over field names, gets a row for each entry
  where it had none. Vitest and Jest try these breaks, as they do the others, and
  an ask of a function that contains a table repeats its tests once more for each
  entry they reach. A `variance grow` step that read as held can become a gap when
  `proves` is asked again and an entry survives. A table outside every function,
  in a parameter's default, or handed to a call such as `import.meta.glob` gets no
  row.

  Where the Jest configuration names ts-jest as the transformer, the runs `proves`
  starts turn its diagnostics off, so a break that changes a type a test file
  infers is judged and no longer leaves every break of that file untried.
- 9ad1502: `variance grow` names a member that no recorded value had. Where a function reads `request?.method || 'GET'`, or the same with `??`, and every value its cases handed for `request` is a primitive without `method`, other than `undefined` and `null`, the Values section lists `a value with .method` as not handed, with the line of the read. Before, the section said only that strings were handed.
- 6c3e2b1: `variance grow` names the parts of a string test that no recorded value needed. Where a function tests a parameter against a list, a pattern, a prefix, a suffix or a substring the module spells out, the Values section replays the test on every value the stories noted, without each part in turn. A list member, an optional piece of a pattern or a `.toUpperCase()` that changes no answer is named, with a computed input that would tell it apart. A prefix test whose every yes came from one value is named too.

  `@variance-authority/help/tools` exports `firstNames`, which spells the first names of a list and counts the rest.

  A string the record keeps only the start of now counts where that start settles the comparison: a noted `'aaaa…'` is not `'json'`, so Values lists `'json'` as a value no test handed. Before, one such string silenced that guard.
- 9cf8dab: Open a saved run at an Overview that links coverage gaps and test cost to their
  evidence, and names the recorded suites its figures leave out. The Map has a Run
  evidence view with coverage and test-cost treemaps, each directory drawn with
  what is inside it. Tests groups the files, cases and timeline, and Record holds
  the raw details.

### Patch Changes

- 5eb7d0b: When the source index cannot be updated to the checkout, it may lack the import a change arrives through. `variance select`, with or without `--execution`, then runs every test file when the record holds no measurement of a changed file and no test declares it, and names the file. Any other change selects what it did before, and so does `--local`.

  `variance run --since` with `source.relations` on now brings the source index up to the checkout before it narrows. When it cannot, it observes every subject and says why. It used to read the index as last published, so a subject behind a newer import went unobserved.
- 6708293: `covering`, `select`, `review`, `history`, `grow`, `story`, the coverage page, the import-rule check and the repeated-break run, among others, group what they read in time that grows with the group and not with its square. Each group was copied whole, or searched whole, for every item added to it. `append` in `@variance-authority/core/append` adds to a list in place, and `include` to a set.
- 4a2cdb3: An `exports` subpath written as one path to built JavaScript, such as `"./cart": "./dist/cart.js"`, opens the TypeScript source it is compiled from, whether or not the package is built. The package's `tsconfig.json` names that source through `rootDir` and `outDir`. Before, such a subpath opened nothing: its names were missing from the package's published surface, and `variance ask symbol` did not list the entry that publishes a name.

  A key of the object a CommonJS module hands out, such as `read` in `export = { read: held.read }`, is listed as a `const` at the line that writes it. Before, one such key in a published entry kept `variance index` from publishing any answer to `ask symbol`.
- d9da7e8: `variance cargo` reports missing, ambiguous, and invalid suite declarations as configuration errors. It prints the suite diagnostic and exits with code 2.
- ccf6097: `variance index` picks the word most package names start with in time that grows with the number of packages and not with its square. On 10,000 packages that each start with a different word, the count takes 0.4 ms where it took 79 ms.
- 77f3e95: `variance covering --file` names the Record gap for lines added since the recording alongside the ranges it can place in the edited file.
- 11de2c8: When a file appears at an entry a package prefers over the one its importers resolved to, `variance index` moves those importers to it, as an index built from nothing does. Before, a value import kept the old entry when `typescript.tsconfig` names a project, and an `import type` or a stylesheet's relative `@use` of a directory kept it always, so `variance reach` over an edit of the preferred file left its importers out until each was edited or the index was deleted.

  The first `variance index` after this upgrade reads every file again, once.
- cf432c4: An edit's lines are placed by one reading of its hunks, in the native addon. `review`, `covering`, `grow` and `variance unmerged` had a second one in JavaScript, which read every hunk again for every region. Pairing the regions of a changed file with its record, naming the regions a change lands in, and naming the changed lines no region holds now take time in proportion to the file and the edit; finding the lines two changes share reads fewer of them. Pairing 20,000 regions of one name took 4.6 s and takes 0.04 s.

  A record holding a region that ends above its start is refused where it is read. No recorder writes one, and readers disagreed on which lines it held.
- 185d527: A Jest run that takes a file in one of its projects (`--selectProjects`, `--findRelatedTests`) keeps what the other projects recorded of it, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. Projects without a `displayName` are still recorded as one. A Vitest or Rstest run of one project still replaces the file's record.
- ba93a94: With `heads` set, a test that names only `page`, or opens its own context, now sends the journey to the service. Before, only a test that asked for `events` or `variance` did: a service driven by the others was reported as silent, or a spec was left out of the next run although the service lines it ran had changed. A page that a worker fixture opens carries a journey that names no test, so what it asks for keeps every spec the worker ran, whichever test was running. So does what a `beforeAll`, an `afterAll` or a worker fixture asks for, also when the fixture is set up or torn down during a test. A value that a worker fixture or a module looks up only when a test first asks for it counts for that test alone. A spec whose test or hook runs while a page another spec opened is still open is recorded as incomplete. The `request` fixture carries none: a spec that makes a call with it, in a test or a hook and to any address, is recorded as incomplete and runs every time, where it could be skipped before. When a worker fixture makes the call, so is every spec of that worker. A spec with a failed test is recorded as incomplete also when that test opened no page and another worker ran the rest of the spec. Work a service starts for a page and does not return is recorded while the worker runs, and not after it has ended, so a test that waits for work that a test in another file or another worker started can be skipped when that work's code changes. What `storageState()` and `cookies()` answer holds only the suite's own cookies, and a test that clears its cookies keeps its journey. A request to the service's host that leaves without the journey, as `credentials: 'omit'` sends it or a plain `fetch` from another port does, makes its spec incomplete, and so does one nobody can judge, such as a long poll still unanswered at the end, or a WebSocket to the service from a page that is, or shows a frame, of another host. So does an API call to the service that sets its own `Cookie` header, or whose context does. All of these hold for a spec that asks for `events` too. The run prints each spec recorded as incomplete for a lost journey, and why. A request to another host carries no journey and does not count. A spec that calls `storageState()` or `cookies()` on a context with a service worker is recorded as incomplete and runs every time. When the application drops them itself, at logout for example, the spec is recorded as incomplete. So is every spec of a worker whose own worker fixture opened a page or a `request` context before `varianceFixtures` were set up, since what it asks for is not recorded. A spec that opened a page in a worker where a service named in `heads` reported nothing, or that had no `baseURL`, is recorded as incomplete, also when another worker or project recorded it whole. A `baseURL` that does not start with `http://` or `https://` counts as none, and the run says so. A `baseURL` with a path no longer keeps the journey from a service outside that path. `createVariance` and `varianceJourney` take the journey off when they are done. `stitchJourneys` takes `ownerless`, the journeys no spec owns. `ExecutionRecorder.join` takes no page and returns the cookies for the caller to set. `@variance-authority/wire` exports `journeyCookies`, which builds both, and `cookieIn`, which reads one out of a `Cookie` header.
- c7dd69f: A test that ran to its end in a partial run no longer keeps the lines it stopped entering. Before, `variance covering --line` went on naming it on those lines until its whole test file ran again.
- b5e0e5c: When a checkout moves to a newer mainline record, a test file you ran only in
  part keeps your rows for the tests you ran and takes the mainline's for the
  others, with the mainline's date. A file that an earlier run of yours finished,
  and that still counts, stays yours whole. The move used to drop the others, so
  `covering` no longer named a test that the mainline had recorded and your run
  had left out.
- a9c4b71: A Playwright run that reaches only part of a spec file, under `--grep`,
  `--last-failed`, `.only`, a line number, `--project` or `--max-failures`, or
  because a worker process died, now records that spec incomplete. The tests it
  did not reach keep the regions and time an earlier run recorded, and the next
  selection runs the spec whole. Such a run used to record the spec as whole, so a
  later edit that only a left-out test entered was skipped.

  A spec that hands `createVariance()` a run descriptor with `tests: true`, as an
  Rstest suite does, is now recorded incomplete too and runs every time. Each of
  its sessions used to retire what the one before it recorded.
- 6b1037a: `variance proves` judges a break only by a test that ran the broken region in the text of that break's own run. Runs of one command go at once, so a test could ask a server or read a build that another run made, and the kept verdict was about the wrong break. A break that none of its tests judged goes once more, alone. A pass that never entered the region reads `not judged`, no longer `not reached`: another server may have answered it. Where a server was up before the ask, each row says that nothing was judged and the next ask tries again. A test that stops with nothing broken while runs go at once is asked once more alone before it is left out.
- e0ce9bd: `variance python` records a test file as run in part when `-k`, `-m`, `--deselect`, `--lf` or a node id left out one of its tests. The tests left out keep the rows an earlier run gave them, and `variance select` runs the file until a run takes it whole. Before, the file was recorded as finished, so `select` could leave it out for a change only those tests cover.
- c05e569: Queue shard placement checks the planner's record

  A shard stops before placing tests when it cannot read the record the planner used.
  When both the planner and shard read no record, the shard places by file count.
- 36327d1: Coverage publication completes with `RAYON_NUM_THREADS=1`, including runs that record stories.
- 4b5a45d: A sharded run combines when every test of one shard was skipped before it started. That shard's record now holds a case index with no case in it, so `variance share` and `variance journeys` fold it with the shards that kept cases, and the combined record names its files in the run. It used to be refused as a shard that kept no cases. A shard whose tests ran and kept no cases is still refused.
- c1a984e: Keep the evidence for `variance story --amplifiers` and `--growth` when a synchronous Node test fills its story tape or runs out of room for notes.
- d5f2a2d: `VARIANCE_AUTHORITY_STORY_PAGE=off` turns a story's page watch off in a run recorded in Node, so a run that measures how cost grows keeps no `dom` or `page` lines. The watch reads the document a test changes, and under jsdom 26 those reads made a test's own inserts quadratic, which `--growth` read as hidden cost in the code.
- 3da61bb: `variance story --amplifiers` uses recorded returns to keep recursive calls with the function that made them. It compares runs with repeated calls when they are available and leaves per-run figures absent when overlapping calls prevent measurement. Stories with recorded returns are larger and use a new format version. The reader still accepts earlier stories.
- 26229b4: The "Values" section of `variance grow --function` no longer asks for `undefined` or `null` of a value the source never makes one: the result of `Object.keys`, a local that only ever holds an object literal. For `Object.getPrototypeOf(o)` it asks for `null` and not `undefined`. Before, it could ask for both of any value a guard tests. Where the file leaves it open, or a story noted the class, both are still asked for.
- 6b1952e: `variance grow` lists an input no case gave a local once, at its first place in the section's order, instead of again at each guard that reads the local. Where a case handed `undefined` and every guard the section reads of the value sends `null` the same way, it no longer lists `null`, nor `undefined` where a case handed `null`.

## 0.40.2

### Patch Changes

- a25a9bb: `story --growth` no longer marks a linear loop as a round whose time grows while its visits stay flat when one stretch of its largest run was stalled, as a preemption or a collection on a loaded machine stalls it. A round's time is now the median pace over the loop's stretches. Before, it was the loop's whole span averaged over its rounds.

## 0.40.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.40.0

### Minor Changes

- 4c4b610: `// variance-disable` and `// variance-enable` around statements leave them out of the recording, so a loop that runs for every character costs what it costs unrecorded: 1.5 ns a character against 5.7 ns recorded and about 420 ns in a story. Above a file's first statement, `variance-disable` leaves out the whole file. A change inside still selects every test that entered the code around, or every test that loaded the file when the lines stand at its top level, and `variance covering` and `variance grow` name the lines as left out; `variance grow` over a folder and `variance view` give a left-out function no grade. A function made between the comments by one test and called by another, which `isolate: false` allows, is not charged to the second. A comment that has no partner, or stands inside a statement, leaves nothing out, and both commands say why.
- bd0d887: `variance story` answers a case of any length. A route of 200,000 steps used to stop with `RangeError: Maximum call stack size exceeded`. Now the native addon reads the route, folds it, draws it, picks the level that fits, and writes the text or JSON. The same addon writes what `ran` prints for a told execution and what `variance grow --values` reads from a story. JavaScript only gets back the finished answer, never the route. Every answer is byte for byte what it was before. `@variance-authority/sense/story` no longer exports the route reader or its pieces: `readRoute`, `drawRoute`, `drawToldRoute`, `foldSteps`, `numbered`, `drawings`, `pick`, the text helpers, `toldSpan`, `pageChanges` and `readRepeats`. Use `answerStory`, `toldExecution` and `readHanded` instead.
- 4d4ef5c: `story --growth` lists a round whose time grows while its visits stay flat

  A test's story now reads the clock every 256 visits and at each test's start and end. `variance story --growth` uses those readings to list a loop's round that takes longer the more rounds run while its visits a round stay flat: cost where no probe is, such as an object spread or a builtin. A family's first run in its process is left out, since the engine had not compiled its code yet.
- df75ffd: `ask uses --name` and `ask symbol --name` on a Rust item that `#[napi]` or `#[wasm_bindgen]` exports to JavaScript now name the export as JavaScript reads it and say that its JavaScript callers are not counted, where they used to say that nothing in the workspace imports it. The source index records the export on each declaration, as `jsExport` in `SourceSymbol`, so the first `variance index` after the upgrade builds a new one.
- 46ed8ac: A Rust test tells its story

  `VARIANCE_AUTHORITY_STORY=1 variance cargo` now writes a story of each test it
  records: each function the test entered, closures among them, and each round of
  a loop's body, in the order they ran. The build adds SanitizerCoverage, which
  stable rustc carries, and a small runtime shipped with Sense that writes the
  blocks each test ran; the addon places each block by the binary's line tables on
  the functions and loops the Rust cut names. `variance story --amplifiers` reads
  these stories as it reads a JavaScript one, so a call whose work grows with the
  square of its input is marked `quadratic` across one test run at three sizes.
- 3031ee2: `variance story --amplifiers` names the callers that call one function more than once in one run, read across the newest story of every test the flags match, marked rows first, then the most visits beyond one call, the first 20 rows. A row is `quadratic` where one test runs it at three call counts or more, the most at least four times the fewest, a call's median cost ranks with the count of calls, and its visits rise against its calls with a log-log slope of 1.5 or more; it is `growing` where, within one run of the caller of eight calls or more, the calls cost more the later they come and climb as a ramp, not as one step, with the stories it grew in. A row of the runner is never `quadratic`. A run of the caller whose calls overlapped, where an await returned into one call while another still waited, as under `Promise.all` or `pLimit`, marks nothing. A row whose calls and costs rise together only across different tests is `unproven`, a state and not a mark, and names one or two tests to run at three sizes or more. A call made as a function's last act is charged to the caller below it, and the row names that function as `through` it `or directly`. Each row names the tests where it did the most work. The addon reads the stories in parallel and hands back only the rows. `@variance-authority/sense/story` exports `readAmplifiers`.

  `variance story --growth` reads a call's visits from the same walk of the story's stack as `--amplifiers`, so a call ends when its function returns rather than when it is entered again, a call a function makes of itself counts in the outer call, a callback written in the call counts only while the call runs, and both answers say the same thing about how a call is read.
- 2ac3e43: `variance ask orient --roles` names the routes an application declares in code

  In a package that depends on `react-router`, `react-router-dom` or
  `@tanstack/react-router`, each page is named with the address its route table
  gives and the line that declares it. Paths held in a constant are followed
  across one import. A file is named as a page only where the code says which
  component is the page; any other route of the table is listed with its line and
  the reason. `"conventions": { "react-router": false }` or
  `"tanstack-router": false` in the root `variance.config.json` turns one off.
- 9226cf5: `ask concurrent` and `view --concurrent` read active work, not every unmerged change: the worktrees git wrote to and the remote branches a fetch moved within a window, two hours unless `--since` says (`1h`, `4h`, `3d`). A remote branch is dated by the fetch that moved it, never its commit date: a ref no fetch has logged is counted and not read. `core/span` reads hours (`2h`), and `spanWindow` replaces `spanMilliseconds`: it takes the units its caller allows; `view --since` and `--after` refuse them. A worktree whose git files are older than the window is asked only about the files asked, or for `view --concurrent` this checkout's diff and its packages, and `view --concurrent` reads nothing when this checkout changes nothing. An unmerged branch nobody moved is no longer read, and when the window leaves any work out, the answer counts it and says when the clone last fetched. No forge is asked any more: `gh` and `glab` are not run, and a pull request from a fork is not seen.
- 9340db7: `variance coverage` lists and counts its source through the native addon's source tree, in one walk over one set of imports. `--packages`, the directories the root config declares entry points for, and `variance view` count every package in one pass, where they walked the whole source index once per package; `--from`, the whole repository and the union of the declared directories are listed by the same walk, and what the harness reaches is walked on the same tree. On Kibana (115,177 indexed files, 1,574 packages), drawing the tree and counting every package's own and reached source takes 0.23 to 0.25 s, where the walk per package took 80.6 to 88.1 s, and the process peaks at 1.31 GB rather than 3.68 to 3.74 GB. Its 1,337 Jest configs are walked in about 40 ms on a tree already drawn, raising the peak by nothing measurable, where the JavaScript walk took 0.60 to 0.62 s and raised it by about 220 MB. `variance view` no longer lists the repository's source file by file, which it never read.

  What changes in the answer:

  - A scope follows the module a test loads for real beside its mock, `vi.importActual` or `jest.requireActual`, as every other walk over the source tree does, under `--from` as under `--packages`.
  - Each package's row carries its unrecorded files added up, without listing them; the listing stays on the top-level source.
  - The harness is walked over the source tree's imports, as a package is, a mocked module's real import included; it still passes no type import, where a package's walk takes them.
  - A declared entry-point directory at the repository root gets its own row, with no directory named.
  - Without the addon, or without a source tree, the source count is reported as missed; `--packages` is refused.

  `@variance-authority/sense` no longer exports `sourceScope`, `fileSizes` or `SourceScope`: `SourceTree.listScope` lists a scope with its sizes, and `SourceTree.packageScopes` counts every package, walking the harness from the entries it is given, and `SourceTree.harnessReaches` says which files the harness reaches. It exports `countCoverageByFile`, `countCoverage`'s regions and runs file by file.
- edceae2: `variance carry hand` hands each test file's distance from the change with the record, when the checkout holds a source index. A shard that runs every file then starts the files nearest the change first without building an index of its own: run `variance index --fast-index` once before `carry hand`, and drop it from those shards. A shard whose commit or changed files differ reads its own index instead, and says so when it has none. A shard that selects still needs its own index.
- 52e6aba: `variance distill` over many test files now also says which packages load the most code no test enters from which other packages. Each pair names how many test files pay for it and the import that brings the most, also when that import stays inside one package and the crossing is behind it, and `--format json` lists every pair as `pairs`. In the API, `distillScope` takes the checkout's `root`, where it finds the packages.
- b5425b3: A recorded Playwright case keeps the endpoints its pages asked of the application's own origin by `fetch` or XHR, and who answered each: the test's mock, the browser's cache or the server. `variance story --name <case>` lists them when no story was recorded. The method and the path are kept; the origin, query, hash, headers and body never are. A retried case keeps the endpoints of the last attempt that opened a browser context. Only Chromium tells a mock: in WebKit and Firefox it is listed as not known. The list changes no selection, and a record written before this reads as holding none.
- 4f58e6c: `ask grep`, past 20 matching lines and with no `--limit` or `--offset` said, lists every matching line of the files its start point names where those are 20 or fewer, and never fewer than the first 10, before the rows that say where all of them are. Its heading names how many it lists. An upgrader has nothing to do.
- 9f16cf3: Scoped grow compares kept breaks across declared suite kinds

  Each break reports its proof witnesses, distinct noticing test files and
  missing judgments. Earlier verdicts still count toward unlayered strength.
- 3daea21: Show critical scopes first in `grow --target`. Flexible scopes keep their grades
  and stay out of below-target results. The code map excludes tests and grades
  test support only where `grow.support` opts it in.
- a720876: `variance grow --entered-by` counts the recorded functions a test or journey entered whose current asked breaks are held, have a gap, or are unknown. A displayed gap names the suites and test files that entered the function.
- c0480d6: `variance grow --function` names the nearest recorded test file that handed a parameter class. When a nearer file covered its guard line and only farther files handed that class, the Values section names the nearer file and guard line.
- e56f9dd: `variance layers --against` names the package whose import opened or closed a cycle when that package kept its own layer. Before, it named another package of the cycle as the cause and gave no reason. Each package in `held` now has `carried`, the packages that moved because of it.
- 6d3a62e: `variance layers --move <path>... --to <package>` says what moving files to another package would do before you edit anything: which package imports appear and go, which cycles of packages it closes or opens, and which layers and tiers move. A path is a file or a folder. `@variance-authority/sense` answers the same as `layersMoving()`.
- 55cc4b9: `variance layers` names the packages that import each other in a cycle. With `--against <index>` it names first each cycle the change closed or opened, and the imports added or removed between its packages. JSON carries them as `cycles`. `packageCycles` and `cycleMoves` in `@variance-authority/sense` give the same readings, and `cyclesOf` in `@variance-authority/core/relate` names the cycles of any graph of relations.
- bd1cff0: `variance layers` names the files that import each other in a cycle, after the packages, and says when only an `import()` or only type imports close it. `--package` keeps the cycles that hold a file of the listed packages, and `--format json` carries them as `fileCycles`. `@variance-authority/sense` answers the same as `fileCycles()`.
- 605cc5e: `variance layers --without <importer>:<imported>` says what removing an import would do before you edit anything: which cycles of packages and files it opens, which layers and tiers move, and how many files the importing package stops loading. Each end is a package or a file, and the flag repeats. It reads the imports alone and says it has checked nothing about behaviour. `@variance-authority/sense` answers the same as `layersWithout()`.
- b908659: The Map of `variance view` colours by the grade of functions. Each package, folder and area is split in the proportions of the counts `variance grow --file` gives it, over every suite recorded on the machine, and a package with nothing recorded is drawn hollow. A grade from F to C is what tests entered, not what they check.
- 02476f0: Open the Map from a file or directory with `variance view --from <path>`. The Map follows indexed file imports at every distance, draws the cross-package imports those files make, and says how many reached files have incomplete import data. Package layers follow the imports shown, and the Starting packages table lists the owners of the starting files from the highest layer down. A dashed line and a Type only label mark crossings made exclusively through type imports.

  The source index now resolves package imports inside workspaces that declare their own members.
- 0ce36f1: The Map of `variance view` colours by this change: the packages edited since the checkout left the mainline, committed or not, the packages that import one of them directly or through others, and the rest. An import only a test makes is not followed. The page names the commit it compares with, and says so where nothing differs. `changedFiles` and `changedAndNew` take `movesApart`, which names a moved file under the path it left too.

  A page whose `share` section does not parse says so without repeating the configured value, which could hold a credential.
- 1fded91: `variance view --concurrent` colours the Map by unmerged work: how many of the repository's worktrees and open pull requests edit each package. A package's page names them, and the files of it each edits. The page says when it read them and which it could not read. Without the flag no other worktree is read and no forge is asked. `unmergedOf` in `@variance-authority/help/tools` and `unmergedWork` in `@variance-authority/sense` give the same changes.
- 3b8091d: `variance ask orient --roles` names the routes of a Next.js application

  In a package that depends on `next` or `vinext`, each page and route handler is
  named with its address and the layouts that wrap it, and a layout with the
  pages under it. The addresses are read from the Next.js file convention, which
  `"conventions": { "next": false }` in the root `variance.config.json` turns off.
- f87e3c9: A run wrapped by `withTestSelection` starts its test files in an order worked out from the times the execution record holds, sharded or not and selecting or not, under Vitest, Jest and Playwright 1.62 or newer; `runNodeTest` does the same for `node:test`. Files at most one import from the change go first, then files two imports away, then every other file, longest first in each, so a test the change breaks fails early and short files are what the run ends on. The distances come from the source index `variance index` publishes; an `import type` does not count, and without an index the longest files go first and the run says so. A file with no recorded time counts as the median of the others. Vitest and Playwright order the files inside each project, and the run prints the order it took. Under Vitest and Jest a file that failed last time goes before all of these. A sequencer your configuration names, `--shuffle`, watch mode, and Playwright's UI mode and `--list` keep the order they had.
- 8c3d0b6: A recorded Playwright case keeps the page paths it visited, in order, and the code that ran while the page was on each. `variance story --name <case>` lists them when no story was recorded. Code that cannot be placed on one path is listed apart, and a retried case keeps the paths of the last attempt that opened a browser context. A path segment is kept as observed, and the origin, query and hash are never kept. A record written before this reads as holding no paths.
- 9340db7: Which files are product source is one rule, the native addon's. `defaultInclude` asks it, as every count of the source does, so a runner seam now leaves a declaration file (`*.d.ts`) out, as the coverage of the source already did. Without the addon, `defaultInclude` throws, as placing probes already did.
- 629fb84: A Rust program can read a source file's declarations and imports with the parser `variance index` uses. The package now ships it as a crate, `variance-sense-read`, a Cargo path dependency on `node_modules/@variance-authority/sense/native/read`: `read_source("cart.py", text)` answers for JavaScript, TypeScript, stylesheets, Python, Rust, Java, Kotlin and Swift, and opens no file.
- 56e7f67: `variance review` of a change to many files answers sooner with the same
  answer: it reads the record and the files' texts at the base once for all of
  them, where it read both again for each file. A review of 130 changed files of
  this repository went from 13.4 s to 5.6 s.

  `distancesToSources` answers `distanceToSource` for several places from one
  reading of the record.
- 5b32c76: `variance ask discover --to <file>` ends with the Next.js routes the file reaches

  Each route is named with its page or handler, and with the layout when the file
  is loaded through a layout only. Where a recorded Playwright run kept the page
  paths its cases visited, each route names the cases with a path that fits it, or
  says that none has one; a path that fits a fixed and a dynamic route is given to
  the fixed one. A recording keeps no origin and no address the server redirects,
  and the answer says so. Without such a recording the answer says the visits are not known. A package
  without Next.js routes gets the answer it got before.
- a5f7bc8: Shards of one run place one selection

  Each CI shard used to read the change from git on its own. When one shard's read failed, for example a fetch in a clone without trees, that shard declined and ran every file while its siblings ran the selection, so a file ran in two shards and combining their records failed. `variance shards --since <ref> --hand <file>` now writes the reading it priced to a file. A seam handed that file in `VARIANCE_AUTHORITY_READING` cuts the shard's selection and placement from it without reading git, and a shard handed a file it cannot read stops and names the file. The seam also starts the shard's files by the distances in that reading, so it needs no index and no git read to order them. A pass cut by distance refuses a reading made without `--at-distance`.
- f6d175d: Stories are read by the Sense native addon alone: decoding a story, placing its rows in the record's regions, and the walks `variance story --growth` and `--repeats` make. Their answers are unchanged. Without the addon, reading a story fails and says why.
- d63c238: `variance story --growth` reads a size for tests that hand the code no list. Across three or more stories of one test family, the growth the outermost growing regions share is the size. A region whose visits make the square against it is named, with its slope and its visits at each size. A family whose calls were handed lists keeps the answer it had. A Rust slice sort's comparator, such as `sort_by`'s, now counts as a comparator in `--growth` and `--amplifiers`, as a JavaScript `sort`'s does.
- 1a15137: `variance story --growth` names the functions whose work outgrew the list they
  were handed, read across the newest story of every case the flags match. Each
  row has the line, the two lengths, the visits at each and the tests they came
  from, the furthest beyond its list first. It counts visits and has no times, and
  it does not say whether the work was needed.

  `readGrowth` gives the same rows from a list of stories.

  A story places what a function was handed on that function's own entry. Where a
  default parameter ran other code first, the note stood on that code's step.
- a249574: `variance story --repeats` names the loops, and the functions written in a
  call such as `map`, whose every round made some of the same visits, the most made again
  first, with the line, the rounds and the visits. It shows work a test's code did
  again, and says nothing of how long it took or whether it was needed.

  `readRepeats` gives the same rows from a story file.
- 5b7c142: `variance view` draws a Map of the checkout: every package by layer, with a line to each package it imports, coloured by area, layer, what its files are for, or how much of it a test entered. A checkout of more than 120 packages is drawn as areas that open on their packages, and a package opens on its folders and the imports between them. A checkout with a source index and no recording gets a page with the Map alone, where the command used to refuse. `packageFolders` in `@variance-authority/sense` reads each package as its folders, with their files counted by role. `nearestDirectories` says which of some directories each path is under, by the rule a package owns its files by.

  `variance view` also opens a record that holds attempts again: the page read that part in a form it is no longer stored in, and showed "The record could not be opened" in place of every tab. Attempts are now listed by case.
- 53375d2: `variance view` has a Tests tab: the cases of every recorded suite, drawn in rows by how much code each one ran or by how long it took, as wide as their number or their total time, and coloured by suite. A row opens its cases, the slowest first. A package's page on the Map draws the same picture of its own cases. `casesReached` in `@variance-authority/sense` counts, for each case of a recording, the modules it entered and the packages they sit in.
- 28eeb04: `variance culprit --run <run id or URL> -- <command>` says why a GitHub Actions run of a branch went red. It runs the files the run failed again and answers with a flake, an order failure, the environment, or the one commit that broke them, found by a bisect that tries the commits the record reached first. `recordedFailures` in Sense reads the files a run failed from the record it left.

### Patch Changes

- 763b32e: A barrel's re-exports are read once

  Answering what a file's `export … from` statements pass on used to read all of the file's exports again for each statement, so a barrel of n re-exports took n² reads. The exports are now grouped once by the module they come from. `ask uses`, `ask origin`, the package map and the help store's origin walk give the same answers.
- 317957a: `variance story --growth` charges the work of a callback written inside a function to that function's call when the function called another one first and visits nothing of its own afterwards, as `const lines = sourceLines(); return lines.map(…)` does; it charged that call nothing. `--amplifiers` reads the function called first as that function's callee, not the runner's. A callback stored and run after its function's caller went on, or after the function was called again, is still charged to no earlier call.
- 85e60a0: Writing the help store finds each export's declaration from one lookup of the file's declarations by name, so a file of thousands of exports no longer reads its declarations once per export.
- ef4b153: `variance story --repeats --name` answers on a story of a million steps in about two seconds rather than a minute. After a loop folds, the route is read again only around the step the fold left, not swept whole from the shortest loop up; the route it draws is unchanged.
- dafb06f: `landCases` lands one record, the one `combineRecords` folds a run's shards into, instead of a list of shard records laid one after another. Each shard laid that way re-read and re-wrote every case the shards before it had laid, so landing 256 shards cost about 5.5 s where folding them first and landing once costs about 0.1 s. `variance land` already folded first, so its records do not change.
- 10305de: A Rust test's family is the line its body is on

  `variance story --amplifiers` and `--growth` read a Rust test's stories as one family only when they come from the same test body: the line of the file the body is on, whether or not that file is placed. Before, different tests could be read as sizes of one, and every mark on a recording of a Rust library was false.
- 42f411f: `variance cargo` with stories: a test whose threads run at once no longer waits on itself while taped. Each thread holds its own blocks and writes them a batch at a time, instead of every block of every thread waiting on one lock, and a block run after the tape's limit is only counted. A test that ran 6.6 s plain and did not finish in 92 minutes taped now takes 35 s (most of it the coverage calls compiled into every block); eight threads of the read crate's tests go from 118× to 1.5× their plain time.
- 10cd006: A selection over a rewritten range charges its lines in one sweep over the module's regions, so its cost grows with the lines times the regions open on each line, plus the regions, rather than with the lines times every region: a whole-file rewrite of a module with 4000 regions charges in about 6 ms, where it took about 490 ms.
- add2a83: `variance index --fast-index` writes the source index and stops, without the code map, the journeys, the dependency lexicon and the questions. Use it in a job that only selects or orders tests, where `variance index` in CI waits for all of them. Every other command that reads the source, such as `variance ask`, `layers`, `restrictions` and `view`, still needs a plain `variance index`.

  `variance layers`, and `variance restrictions` with a `maxLayer` rule, exit `2` and name `variance index` when the code map is older than the source index. They used to answer from the older map without saying so. The same holds for a base given to `variance layers --against`: copy its `.map.head` beside the `.map`.
- 1b76573: `ask concurrent` reads other changes by name, and lines only where files meet

  Each other worktree and pull request used to be read as a whole patch, and each untracked file as a diff of its own, one after another. Now every change is first read by the names of the files it touches, all at once and while the pull requests are listed, and only the files two changes share have their lines read. A worktree's untracked files are looked for among this change's files alone. A worktree whose only change is untracked files outside this change is no longer counted among the changes that share nothing, and a file another change names with no lines, such as one whose mode alone moved, is a file both share.
- 8035f9e: The cases a change moved, which `review`, `covering --since --against` and `covering --cases last` report, are now compared in the addon, and only the modules that can have moved are read into JavaScript. Comparing a record with itself, as an unchanged base is: 4,000 modules sharing their case sets take 51–98 ms instead of 19.4–20.3 s, and keep 2 MB of heap instead of 43 MB; 20,000 modules with 16 million crossings take 0.65–0.77 s instead of 8.3–9.2 s, keep 38 MB instead of 1,708 MB, and peak at 450 MB instead of 2.2–2.3 GB; and 40,000 modules with 64 million crossings, which ran out of heap after 21.5 s, take 2.2–2.5 s and keep 77 MB.

  `covering --since <ref> --cases last` no longer reports the regions of a changed file that the change's lines did not reach as lost or hidden, nor every module the change did not touch as unread: it compared the before layer with the part of the record those lines reach, not with the record.
- 4956bfb: Cases a run landed without measuring coverage survive a newer mainline record

  A shard or a local run that measured no coverage still lands its case results. The checkout's ledger now names those cases as its own, at the commit they ran at, apart from the row of their file. When a newer mainline record arrives, those cases stay over the new record's row of the file, by the same ancestry rule as measured rows. Before, the new record's cases replaced them. Moving onto a new record also asks Git about each pair of commits once.
- ddef94d: `variance ask classify` names each word of the request once in an area's `holds`, even when the word is cut into several stems, such as `selectSuite` into the stems `select` and `suit`. The word ranks by what its stems weigh together, so the `search` question that follows asks two distinct words.
- 9f71194: `coverage` and `view` read the source index's packages and names from the addon

  `coverage` and `view` used to read every record of the source index into JavaScript, only to ask which packages hold a file and what each recorded file is named. The source tree now answers both questions itself:
  - `packageDirectories` gives the packages that hold an indexed file;
  - `name` gives a file's name.

  The index is brought up to date by `publishedTree`, which reads its state and draws the tree in one open. On a checkout the size of Kibana, for `view` and for `coverage` without `--packages` or `--at-distance`:
  - the read falls from about 2.3 s to about 0.35 s;
  - the 427 MB of records it held is gone.

  Exceptions: `coverage --packages` and `--at-distance` still build their import graph from the records. The package rows and the names are unchanged.
- 9caacef: `variance covering --since` and `--format refs` answer for a region that more than about 125 thousand cases entered, instead of failing with `RangeError: Maximum call stack size exceeded`.
- 0d11189: A file declared in `entrypoints` is production, though its folder is called `e2e` or `test`

  `variance ask orient --roles` read `app/e2e/page.tsx` as a test, and declaring
  it changed nothing. A declared file now stays a test only when its own name says
  so, as `page.test.tsx` does, or when a folder test tools own by name holds it,
  such as `__tests__`. With no `entrypoints`, every role is what it was.
- a101ad0: Recording a module digests its regions in time linear in their lines: a region over about 125 thousand lines no longer fails with `RangeError: Maximum call stack size exceeded`, and a module of 80 thousand functions digests in about 0.1 s instead of 8 s. The digests are unchanged.
- a19a4ef: The Eyes tools name each journal from a record's case columns alone, not from every region and crossing. On a generated record of 200 thousand cases and 64 million crossings, that decode drops from 4.5 s and 4.6 GB to 0.1 s and 350 MB. `decodeExecutionTests` is exported from `@variance-authority/sense/test-selection`.
- 0fd0971: Run only tests admitted by a finite local budget, even when none fit, including when a shard reads a saved selection.
- a114c3a: `variance grow` builds a parameter's candidates in time linear in the literals and lengths its guards compare it with. A parameter compared with 8000 literals took 87 ms and now takes 1.3 ms; one compared with 8000 lengths took 388 ms and now takes 5.3 ms.
- 4a82a86: `variance grow` leaves a recorded file that git ignores out of every grade, and says how many it left out, or that git did not answer. A package whose built files a run had loaded was graded by them too, so one or two files under `dist/` could make a well-tested package read F.
- fdd48be: `variance hook` gives a coding agent the skeleton of a large source file in place of its text: each declaration with its line range, its signature, what stands inside it and what it uses. The agent's host calls it after a tool call. The same read asked again is left alone, so the agent gets what its host gives: the text, or a note that the file is unchanged, when a range of every line gives it. It is off until you add it to your agent's settings, and it writes one line per call it can read to a log in the cache.

  `@variance-authority/package/outline` exports `outlineOf`, which reads one file into those parts. `@variance-authority/sense/cache-root` also exports `primaryCacheRoot` and `repositoryRoot`. `@variance-authority/sense/read` exports `dialectOf`, and `@variance-authority/package` now reads JSX in a `.js` file.
- dbb7719: Run `variance view live` to switch starting paths and choose lenses on the Map page. Name paths you revisit in `view.lenses` in the root `variance.config.json`. Choose **Workspace** to start from declared members and follow their imports anywhere in the checkout.
- 8465c12: The Map of `variance view` colours each package by what its own tests entered, over every recorded suite, and marks each import that leads from a package to one its own tests cover less. The page lists those imports, the widest gap first, and a package names the less-tested packages it imports and the better-tested ones that import it. `variance coverage --packages` counts faster: it looks up the package of each test once.
- 310a067: Recording, covering motion and grow no longer fail with `RangeError: Maximum call stack size exceeded` on a module or line past about 125k regions or cases.
- 4597e5a: A mainline build whose own commit already has recorded times, as when a merge queue recorded it, starts the test files nearest to what that commit brought first. Before, such a run said `nothing differs from <commit>` and started its files longest first.
- 6e88ae0: A run of part of a test file, under a name filter or cut by a cancel or a failure, no longer replaces the recorded time of the whole file. The cases that ran bring their own time and the rest of the file keeps its time, so sharding and budgets keep seeing a slow file as slow.
- 9c7b6e0: `variance carry take` preserves test observations from a previous pull request push when main publishes a newer record in between and the checkout holds both histories. Selection compares each retained test with the commit it ran at. After moving onto the newer mainline record, `take` reports how many test files kept their observations and why the others use the mainline record.

  Later reads can retain verified divergent observations through another milestone update. Folding shards records which tests the push measured, including partial runs.
- bf0cd7b: Reading a change's modules from a record whose regions share their case sets now shares each set's crossings and each region's kind, name and path as the whole read does, and carries each case's time and limit: on a record of 4,000 modules sharing 50 sets of 600 cases, reading every module, which ran out of heap before, keeps 18.5 MB after a collection, less than the 21.9 MB the whole read keeps, and a tenth of the modules keeps 4.1 MB.
- 70f50b2: `testSelectionProbes` builds a React Server Components application. A build
  made by `@vitejs/plugin-rsc`, the plugin vinext runs on, stopped at the first
  file with a function in it and at every `"use client"` module, because the
  plugin returns an empty source map for the text it writes in place of one. Text
  that holds none of the file's code is now recorded as the module loaded, and a
  client module's functions are recorded where they run.
- dad8431: `sessionsAgainst` looks up each function's region in an index built once per file, so matching a file's functions takes time linear in them: at 16,000 functions in one file, the whole call fell from 1.7 s to 0.23 s, most of what is left being the cut of the file's text.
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
- 04b5066: `ask uses --name` on a Rust function that `#[napi]` exports now lists the lines of the same package that read its JavaScript name off a value, destructure it where its type is written, or pass it as a string, where an interface or a type there declares the name. The lines have their own heading, which says they are matched by name. Where there are none, the answer says that no JavaScript caller was found.
- 5971677: `ask uses --name` on an exported JavaScript or TypeScript name that no source file imports, or that only tests and stories import, now says which lines of its own file hand it on as a value: as an argument, to a property, or in an array or an object. It also says that calls made through that value are not counted, so a function kept in a registry no longer reads as unused. A default export, and an export named differently from its declaration, now list the lines of their own file that use them.
- 8ad083a: The Windows addon and CLI compile again

  Windows now asks Git which attribute files and settings it reads before it reuses a code map. A native build without the language grammars compiles again too.

## 0.39.0

### Minor Changes

- 32627e5: A value a guard tests that no parameter holds is noted where the guard reads it, not where it was declared. `variance grow --function` lists a call tested with no local between, `read() ?? fallback`, as `read()` with what it returned, and a local written again, as a loop writes it, by its name with what it held at the guard, once for each place a guard reads it. A member read of such a local, `base.x`, is a guard of it, which throws on `undefined` and `null`, unless another guard already tests it. A story's `returned` note names the guard's site by line and column, `returned base@4:10=ref1 Object`, and says each value once a case, an object by its kind, so a guard in a loop says what reached it, not every pass. `variance story --compare` leaves such a note out where it stands in a file the comparison leaves out, since the other text has no site to meet it at. Only a local the function declares itself is noted, never a global or an outer function's binding. A call only a bare condition tests, `if (has(v))` or `!has(v)`, is not noted, and in a compiler's output only a subject the authored code's own guard reads passes through.
- eaf18c3: `variance ask uses --name <Type> --consumer <file>` lists the lines of a Java consumer that use the imported type: a field, a parameter, a local, a `catch`, a `for` or a resource variable written as the type, a cast to it, a `new` of it, a static use through its name, the `extends` or `implements` line, and each call, method reference or field read through such a value. A member answer such as `ask uses --name Ledger.post` lists the Java lines that call the member through a value written as its type, and each method neither static nor private of a class that `extends` or `implements` the type as an `implement`. A Kotlin or other importer whose use lines are not read is named as unread. A value declared `var` or as an array, a generic's type argument, a dotted type name and a nested type are not read. A JavaScript or TypeScript `--consumer` answer, and the `used on line` of an importer's row, also list the lines that use a member of the binding through a value written as its type, and the methods of a class that implements it which override a member the declaration declares. The first run after the upgrade reads the workspace again.
- 8e18bd7: The index reads the members of a Java class, interface, enum, record or annotation — its methods, constructors, fields, enum constants, record components and annotation elements — with their container, declared line and `/** */` doc. `ask symbol` finds them by name, `ask search` by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. `ask search --format json`'s `membersUnread` spells what was not read as its sentence does, such as `Rust files` or `Java local and anonymous classes`, rather than a language's name. An index written before this release is read again, as the stored records and the source index format both change.
- cee2046: The index reads a Java type nested in another — a static nested class, an inner class, an enum, a record or an interface inside a type — as a member of the type that holds it, and its own methods, constructors, fields and constants as members of it, named as Java writes it: `Limits.PagedReadLimits.MAX_PAGE`. `ask symbol` and `ask search` find them by name and by their docs, and `ask orient --files <file>:<line>` packs the method of a nested class holding the line rather than the class around it. The members of a local or an anonymous class are not read, and the answers that could miss one name them. An index written before this release is read again, as the stored records and the source index format both change.
- d049169: Each module of a Maven multi-module build is a package on the code map: a `pom.xml` that states an `artifactId` of its own names the package at its directory, and an aggregator or a parent of `pom` packaging names none, nor does an `artifactId` a property fills in. The areas of `ask orient` hold the modules, it places a Java file in the module that holds it, `ask uses` counts the uses from other modules, and `classify` points to them. A `package.json` that names a package in the same directory still names it.
- f441850: `variance grow --function` lists the moves between a React component's states: each move one mounted component made from a render to its next, with the cases that made it, and each move between two of its states that no case made, up to `--limit`. With `@variance-authority/react/story` in the setup files, a story's `handed` line for a function component opens with its instance and render, such as `handed #3.2 loading=false`. Where no call says its instance, or a case may have made a move in what its story does not show, the answer says it is unread. `--format json` keeps them in `states.moves`.
- d22adf9: `variance ask retried-tests` also lists the cases that passed in one run and threw in another over the same code, such as a test run again before any file it reads changed, read from the earlier runs the record already keeps of a case run again. Each names how many runs read each end and the `variance story --compare outcome` command that compares them. A case listed by its attempts is not listed twice; a record that kept no case run both ways says none, and one written before runs were kept prints no such list. `recordedAttempts` carries them as `ranBothWays`.
- adf9f58: A case its runner retried keeps what each attempt reached as a reading of its own, under Jest and Playwright, so `variance story --compare outcome` compares the attempt that threw with the one that passed. The case index still holds the union of the attempts, and a case run once keeps nothing more.

  `variance ask retried-tests` lists under a case's attempts what told them apart, worded as `story --compare outcome` words it: the first region only the attempts that threw reached, only those that passed reached, or charged to a different test line, with the warning that one run on a side may differ by chance and the command that lists them all. Attempts that reached the same code say so and name `VARIANCE_AUTHORITY_STORY=1`. `RetriedCase` carries the comparison as `compared`, and `@variance-authority/sense/story` exports the comparison's wording: `regionText`, `movedText`, `movedHeading`, `MOVED`, `ONLY_PASSED`, `ONLY_THREW`, `unsteadyText`, `armWords`, `lines`, `SINGLE` and `NOTHING_SEPARATES`.

  Work a case left running after an attempt settled is written before the next attempt and never takes that attempt's settling, so a retry that passed while the attempt before it still worked is kept as passed.

  Under Vitest and Rstest, which say where a retry begins, an attempt the runner gave up on at its timeout is a stopped attempt of its own rather than part of its retry, and the abandoned body settling later settles nothing. Jest says no such edge, so there a timed-out attempt still joins its retry.
- 3f28db7: `variance story --compare <a>,<b>` with no `--name` compares every case that has a reading under each label. It counts the cases that part, the cases nothing separates and the cases it cannot tell, with the reason, and lists cases whose first difference is the same once, with how many threw. A comparison of one case now says it cannot tell, rather than that nothing separates the sides, when a file was left out or a story is incomplete. An object reached through a property or an index no longer separates two readings by the number its run gave it.
- 3a4d3e6: A Java or Kotlin class that nothing imports, such as a JSR-330 `@Singleton` bound to the interface it implements, is no longer a dead end. The source index records the types each class extends or implements, `ask uses --name` on the class names each such type and how many other files import it, and `ask discover --to` the class's file adds a `note:` that the files reaching the type may reach the class by dispatch. `dispatchNotes(root, file)` returns those notes from the native addon.
- 58e7da7: `variance covering --file <test file>` still refuses a test file, and now says what its cases entered: how many modules, in which packages, how many cases entered one module and how many entered more than one package, carried as `entered` under `--format json`. No kind of test is inferred from them; whether a case opened a page or started another process is not read, and the refusal says so, as it says why when a record's facts cannot be read. A suite declared `unit` keeps that kind, and a test file of it whose cases entered more than one package is named beside it, as `disagrees` under `--format json`. `testFileEntered` in `@variance-authority/sense` reads the same facts from a recording.
- be22fb9: `variance ask concurrent` and the `docs_concurrent` tool name every other worktree of the checkout and every open pull request `gh` lists whose change shares something with this checkout's: the lines both changed or changed next to each other, in the numbers of this change's merge base with the mainline the share selects (the remote's head branch without one, and always for the tool), and the other files both changed. A change that is both a worktree and a pull request is named once with both places when both share the same, and each with what it shares when they differ, the changes that share nothing are counted, and without `gh` the worktrees still answer. It writes nothing and reads no pull request's title or body.
- 3df9114: `variance ask grep` and the `docs_grep` tool match a name no line holds as written again folded: a line's ASCII letters and digits alone, case aside, so `loaduser` reaches `LoadUser`, `load_user_by_id` and `LOAD-USER`, and a word of five letters or more one letter off — a letter changed, dropped or added, or two neighbours swapped — so it reaches `loadUsr` too. The name is read as written in the start point and every folder around it before any of them is read folded, under a page or several start points too, so an answer with a line written exactly anywhere on that walk is unchanged. A loose answer says how many lines match folded, how many only one letter off, and that none matches as written; a pattern is answered as before. `variance index` keeps, beside its parses and pruned with them, a signature of the three-letter runs of each file it parses, by git blob, and over a few thousand files `ask grep` leaves unread each file git's index records unchanged whose signature cannot hold a name, asked as written or folded. On Unix, where a Watchman server already watches the checkout and has caught up, `variance index` also signs every file in the index that Watchman lists and prints a `grep index:` line, and a query skips a file the watch reports unchanged whose signature cannot hold the name. The source index's format version moves, so the first `variance index` after upgrading rebuilds it once, reading and signing every file it reaches; after that, a parse a cache keeps with no signature beside it is read again rather than taken, and signed when the checkout reads the blob's own bytes; a parse another checkout keeps unsigned, where this one's bytes differ from the blob's, is read again on each update until a checkout that reads the blob as it is signs it. A `docs_intersection` operand that is a `docs_grep` question holds the lines its answer prints from the area asked, folded ones too.
- aca814d: `variance ask landed` and the `docs_landed` tool say what landed on an area — some files or folders, or the lines of one file — over a window, two weeks unless `--after` names a date or `1d`, `1w`, `1m`: the mainline's first-parent commits that touched it, the runs of lines more than one of them changed, carried into the numbers the checkout holds them in, and the exported names those lines declare. The answer names the window, the mainline and the commit it stood at, and says complete, or partial when a file was moved in during the window, the checkout does not hold a commit of the window, the clone is shallow, or a later commit rewrote lines beside a commit's own in one hunk, which git does not pair line by line, so the commit keeps the rewritten lines whole, or git reads a file a commit wrote as binary, as the commit wrote it or as the checkout holds it, or lines a commit deleted stood where a later commit changed the lines around them. Asked about lines, a commit that only deleted lines is listed when they stood inside the asked lines or at their edge. `variance ask landed` also joins the record `covering --since` reads, suite by suite, as a projection: of the lines the window's commits wrote, the recorded regions some case reached, with the first cases by name, those none did and those not known to be reached, read as `covering` reads reach, and the regions written in commits the record's commit does not hold. `landedChanges` in `@variance-authority/sense` is the reading, its `unpaired` names the commits so credited and `removals` where each commit's deleted lines stood, `binary` the commits whose file git reads as binary, `unheldBy` names the window's commits a ref does not hold, `changeReadOf` reads a `-U0` diff into its lines and hunks, `writtenOf` keeps the part of such a change that wrote lines, and `firstParentChanges` now takes paths to limit the log to, and reads its date as a filter over the whole first-parent line, which takes git 2.37, so a commit dated before the window no longer hides an ancestor inside it; `ask containment` reads it the same way, and reads `--after` as `landed` does, a date or a span back from today such as `1w`, where it took a date alone. `--files` takes a path from the file system's root or through `..` as the file the checkout spells, and refuses one outside the checkout. The mainline is one selection for every surface: `variance ask landed` and `ask concurrent`, and the `docs_landed` and `docs_concurrent` tools `variance serve` mounts, measure from the line the share selects, else the remote's head branch, and refuse with the same sentence when none is selected. A tool reads it, the tracking ref and the remote it tracks, from the new `mainline` of `ToolInvocation` in `@variance-authority/mcp`; `@variance-authority/help` no longer defaults it, so its own server and binary refuse both questions and name `variance`, `concurrentOf` takes the mainline it measures from with no default, and `MAINLINE` is gone. `spanOf` in `@variance-authority/core/span` reads a span such as `14d`, `2w` or `1m`, once for `view --since` and `--after`.
- b55fd3a: The record's `cases.attempts` section keeps how every case ended, as its runner said: a case run once has its one attempt, where it used to have none. A case was retried when it has an attempt past its first, so `variance ask retried-tests` and `variance view`'s history still list only the cases their runner retried. A Playwright attempt is Playwright's outcome, its `status` read against its `expectedStatus`: a `test.fail()` test whose body threw is `passed`, and one expected to fail that passed is `failed`. The section lays each case's attempts at its row in the case index and stores them compressed, so a record grows by about 1.3 bytes for each case its runner ran once; a section an earlier build laid by case id reads as not kept. A run whose attempts take more than the record keeps of its cases keeps none of them and says so on stderr.
- 680212a: `variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab through `glab`, as they read open pull requests on GitHub through `gh`. Only the remote the mainline tracks is read — `share.remote`, else `origin` — through the CLI that owns its host: `gh` when it stores a token for that host, or the host is its own and it holds a token there; else `glab` when it names the host as its own or stores a token for that host itself. A token is never sent to a host it was not meant for: on a CLI's own host its environment's token is sent, as the CLI prefers; on any other host the CLI sends the login it stores there, not a token the environment holds for another host. `GH_REPO` no longer changes the repository read. No token is stored and no setting is added; a merge request is read by its number, branches, head and paths, never its title or description.

  The answer says what it did not read, and why: a CLI that failed, with the first line it wrote, or that timed out; a host no CLI here reads, with each CLI's reason; a remote this clone does not have, or whose URL names no host. A mainline remote on this machine has no open proposals to read. A merge request GitLab gives no head for is compared by its files, and says so.

  `@variance-authority/help` exports `remoteOf`, the host and project path of a remote URL as git reads it; `variance review` links into a GitHub repository by it, so an `ssh://` remote that names port 22 is linked too.
- 71553ac: `variance ask concurrent --files <path>[:<first>-<last>],...` and the `files` input of `docs_concurrent` ask before an edit: the files and lines you plan to change replace this checkout's diff, and the answer names each other worktree and open pull request that changes them, with the lines where a named range meets its change, carried to the merge base through the checkout's own edits. With nothing named and nothing changed, the answer says there is no change to compare and how to name files, instead of saying nothing shares, and reads no other change.
- f761649: `variance ask orient --roles <folder>` says what each counted file under the folder is for: production, test, support or a loose end. The code map derives the roles from the import graph. Production is what a root reaches, and a root is a package manifest's entries, a pattern the root config's `entrypoints` declares under a directory, or, in a package whose manifest offers nothing, the files its own code never imports outside the directories `entrypoints` names. Test is a test by its path that no root reaches; support is what tests reach and no root does; a loose end is what neither reaches. The answer counts each role, names the roots by the files they reach, and lists the loose ends with what imports them. Declaring a loose end's root in `entrypoints` settles it; with `--files`, it names each file's role and roots. No framework is recognised by name. `codeRoles` in `@variance-authority/sense` reads the same answer. `scopeDirectory` spells a folder from the repository root, as `--roles` and `coverage --from` read it, and refuses one that climbs out. A test a pattern in `entrypoints` matches stays a test. The code map reads `entrypoints` for the first time: in a package whose manifest offers nothing, the runtime closure now also starts at what `entrypoints` declares in it, and under a declared directory only where its patterns say, as `coverage --from` reads it.
- 8416139: `variance grow --file <folder>` grades each function from the record: `F` when no case entered it, `E` when its own region was entered, `D` when half its regions were, `C` when every one was, with the one requirement it still misses and the lines no case entered. A module, a folder and the project are graded by the median of the level below, the lower of two middle grades, each with the count of functions at every grade. `--target <grade>` lists only the scopes below that grade, worst first.
- a5b7fc4: `variance grow` with many `--function` names joins the suites' records once for all of them, not once for each, and reads each story's steps once. On TanStack Query's query-core, 413 functions take 1.4 to 2.9 s. In `@variance-authority/sense/test-selection`, `valuesRead` and `growCallers` take `areaOf`'s answer.
- 56942ec: `variance grow --file <folder>` answers about every function under a folder, a package or the project (`.`): longest first, then by file and line, the first 20; a narrower folder lists the rest. Each row gives the function's lines, how many cases of its own package and of other packages ran it, what its stories say it was handed, and how many breaks a kept `proves` verdict judged in it and how many survived. Below the list it counts the functions no story reached, naming the test files whose stories would read the most of them, and the files a case ran that no `proves` verdict judged, top-level code alone included, each with a `variance proves` command, naming as many as `--limit` says; `grow` runs nothing. A folder that holds no file a recorded run loaded is refused, naming it as a folder. The native addon walks the record under the folder and returns only the rows shown and the counts, so the project's answer takes about as long as a package's. Sense exports `readScope`, which reads a folder's functions that way, `keptStrength`, which reads the kept `proves` verdicts, `scopePlan`, which decides whether a folder's read is refused and which files it reads next, and `scopeAnswer`, which joins the rows shown to their reach, values and verdicts.
- 1e6c410: `variance grow --entered-by <test file>[:<name>]` lists the functions a test's cases entered, in the rows, order and cut `grow --file <folder>` uses: every recorded case of a test file, the one case a name chooses, or a journey by its spec file. The header says how many cases it read, each once though several records hold it, and the case a loose name chose, as the record numbers it; and `Not read:` names the cases that stopped before they finished. A test no record holds a case of is refused with the reason. `--test` keeps its meaning beside `--closes`. Sense's `readScope` takes `testFile` and `testName` in place of folders, and answers `cases`, `chose`, `unchosen`, `stopped` and `stoppedCases`; `scopeAnswer` carries them as `cases`.
- f993a51: `variance grow --file <path>` with no `--function` and no `--since` reads the "Values" section of every function of the asked files, in file and line order. The text lists the first `--limit` functions that were not handed a class of value their guards tell apart, with only those classes and the fast-check arbitrary of each, and counts apart the rest: those whose guards tell apart nothing no case handed, those whose guards were not read, the generators, those no story reached with the test files that record them, and those no case ran. `--format json` keeps every function and says `"every": true`.

  `readRoute(root, path, { said: true })` draws, unfolded, only the stops something was said at, then each other place visited once. What each place said, and the route's files, unresolved files and untaken arms, are the full drawing's; no stop counts its entries, draws its arms or is timed. The area read uses it, and reads about 2,800 functions in 6–8 s.
- 43a5c63: `variance janus` and `variance proves` serve the old text to Rspack under Rstest and to Rolldown under `vite build`, which read source below Node: the `withTestSelection` loader and the `testSelectionProbes` plugin hand it over. A run without them still fails as unread. A file the change added stops the run with its name, rather than building the new text: under Rstest any file the build resolves, under `vite build` one the plugin is asked to load. Rstest's build cache is off under janus, so no module built from an old text is kept for a later run, and none it holds stands in for the served text.
- 873e69d: In a repository that opted in with `share.sourceIndex`, `variance index` on a checkout with no index starts from the one CI published and reads only the files the checkout changed, as it already did over an index another release wrote. Over an index it started from a fetched one, `variance index` asks the share once for each merge base the checkout has with the mainline; when the share holds an index at or behind the new base, at a commit other than the one the index stands on, it downloads only the segments the checkout's index does not hold, layers the checkout's part over it, and reads again only what the checkout changed. Commands that only read the index never ask. `updateSourceIndex` takes `layer` to ask for this, `SourceFetch` takes the held index's path as a fourth argument and returns the base it layered over, `sourceIndexLayered(path)` reads that base, and `placeSourceIndex` takes the index whose segments it links rather than downloads.
- fc2b0be: The record keeps how many `expect` assertions each attempt of a test ran, under Jest, Vitest and Rstest, so a test that passed while asserting nothing reads `assertions: 0`. Vitest and Rstest count every attempt, retries included, failed soft assertions and what a finish or failure callback asserts too. Vitest counts only when the case runner Variance Authority installs runs the test, so a project that sets its own `test.runner` leaves the count absent. Jest counts the assertions that passed, and only for the last attempt when it passed and is not `test.failing`. Under Vitest and Rstest a concurrent test has no count, because the shared `expect` counts its neighbours' assertions too and its context's own misses what a helper asserts on the shared one. Under Rstest neither does a test that takes its context's `expect`, because Rstest folds the two counts together only when the attempt passes. Under Jest a concurrent test has no count either, because Jest counts it on the one `expect` the tests beside it share. An absent count means nobody counted, never zero, and a record an earlier version wrote reads as before.
- b6cd218: In a Git checkout, `variance index` resolves every import against the files Git lists, tracked and untracked, and reads the disk only for what Git could not answer: a file it could not hash, a path through a symbolic link it lists, and a path outside ASCII. A bare import of a package in the same workspace reaches the directory the member list (`workspaces`, or `pnpm-workspace.yaml`) names for it, so the index is the same before and after an install. An import of a file Git does not list — a generated file `.gitignore` covers, a build no `tsconfig` maps, a file inside a submodule — now resolves to nothing, where it used to resolve to the file on disk. A `tsconfig` is read the same way: an `extends` that names a workspace member reaches the member, and a base Git does not list — one from an installed third-party package, or one `.gitignore` covers — is not read. A link in `node_modules` to a package the member list does not name — a hand-made symbolic link, `npm link`, a repository with no `workspaces` — is not followed either. To keep such an edge, declare the package in `workspaces`, track the generated file when it lies outside the directories the scan declines, or map the build to its source with `outDir` and `rootDir`: a file under `dist/` is declined whether Git tracks it or not. The records an earlier version cached are read again once.
- 77eca0d: In a sparse checkout, the journeys `variance index` walks from a recording, and the case body `ask orient` packs, read a test or source file the cone leaves out of the working tree from the blob Git's index names for it, once the disk has not found it, so both answer as a full checkout of the same commit does. Where such a file is not read — a `blob:none` partial clone holds no blob for it, checkout would rewrite it, or it is a git-LFS pointer — the journeys walk goes on without it, and `variance index` counts the left-out files it did not read and says why the first is not. A walk that skipped such a file is walked again by the next `variance index`, since a blob arriving or a checkout that now writes the file moves neither the recording nor the index. `ask orient` says why the case body is not packed rather than that the file declares no `it` of that title, a test file checked out as a git-LFS pointer among them. `caseBody` returns `{ unread }` for such a file, so a caller that read its result as `{ line, end } | null` now checks for `unread` before it reads `line` and `end`. `ask grep` says a git-LFS pointer the cone leaves out is a pointer, as the scan does, rather than that the disk does not hold it.
- a6794c7: In a sparse checkout, a workspace member the cone leaves out of the working tree is listed from Git's index, and its manifest, its `tsconfig.json` and the source its entrypoints open are read from their blobs, and a wildcard subpath opens the files Git's index lists for it, so `ask packages`, `ask symbol`, `ask uses` and `ask search` name it and its published entrypoints as a full checkout of the same commit does, under a sparse index too. A member directory that is a symbolic link the cone leaves out is followed to the target its blob names, and a link the cone keeps to a target it leaves out is followed into the target, within the checkout, as a full checkout follows it; a link that loops, dangles or points out of the checkout lists no member. The member list has one implementation, in the addon: `variance index` and `@variance-authority/package` read the same list. `@variance-authority/sense` exports `openWorkspace(root)` and `physical(path)`, whose `members()`, `declares()`, `holds(path)`, `text(path)` and `files(dir, pattern)` read the checkout as Git holds it, and `text` says why it does not read a file it holds, such as a blob checkout would rewrite through a filter, which `ask packages` then names; `@variance-authority/package` no longer exports `members` or `declaresWorkspaces` (`openWorkspace(root).declares()` answers it), and reads its members, and the `tsconfig.json` that maps a `dist` entry back to source, through it, so its readings need the native addon. A member entry that is an extglob or holds an escape, or an absolute path, is refused with the file named rather than matched; `variance index` now expands a `{a,b}` entry it used to decline. `variance index` names a member's `tsconfig.json` that does not parse, or that the checkout holds and does not read, among the package's unreadable entries with the reason, as `ask packages` names it, rather than reading it as no config. `openWorkspace` reads a root given relative to the working directory as the same checkout as its absolute path.
- 1507490: `variance ask test-composition --file <test file>` with no `--name` now groups the file's tests by the code they ran, where it used to ask you to name one of them. Tests that ran exactly the same regions are one group, told by where it parts from what most of the file's tests ran. Inputs and assertions are not compared, so a group is a candidate for one parameterised test. Given a folder, it lists each test file with its tests, its groups and its largest group. `testGroups(root, path)` in `@variance-authority/sense` returns the same answer.
- 11e7285: `variance grow --function` lists, under each parameter, the property or element one level below it that a guard of the function tests — `o.constructor`, `key[1]`, or a member read of one, directly or through a local that holds it — with the classes the cases' stories say it held and those no case handed that the guard tells apart. The story tap reads each such path from what the function was handed, as an own data property up the prototype chain, so no getter or proxy trap runs for it; a path it could not read that way in any case is listed as one no story noted.
- 6b7adcd: `variance grow --function` lists a function's Values in one rank order: the classes none handed come by how many kinds of value the stories saw at their subject, most first: nullish, boolean, number, string, array, bigint, or any other kind by its name, such as `function` or `Object`. A local's kinds count over every place a guard reads it, two locals that share a name apart, and a call's at its own place. Each entry of a local in `params` of the JSON carries `binding`, where it is declared, such as `base@2:7`. Within one count, a class a guard sends where no handed value went comes before one read as a handed class, then by line. A parameter or value whose classes another's part is listed again, with its handed classes, for each run of its own, in the text and in `params` of the JSON; one that lists no class stays just before the one listed after it.
- eb327a0: Add `variance grow`, which reads the record for the files a change is in and sorts their regions into those to read and those no test guards; it runs no test, and the same record prints the same bytes. Ask it of a file or a function with `--file <path> [--function <name>]`, or of a change with `--since <ref>`; the folder, test and grade forms have entries of their own.

  Each file has a module row, each function its own row, and a branch or loop gets one where the record says something else of it. A region a test of its own package ran is *to read*, with up to `--limit` of its cases and their `variance story` commands. Every other region is *unguarded*: `foreign-only`, `loaded-only`, `unwalked`, a `hole` among them where a case stopped before it, or `unknown` under its own heading when a suite asked about cannot say, naming the suite to ask with `--suite`. An unguarded region the change touches is marked `red`, and one that shares a case with it `pin`; asked with neither `--function` nor `--since`, nothing is touched and every unguarded row is a `pin`. An area made only of unrecorded or test files is refused. Rows are ranked by the touched package, then role, then the touched module, each with an id stable between runs on unchanged code. Under `--since`, changed files no record holds, files no suite instrumented, test files and changed lines no recorded region holds are each named. Suites recorded at different commits are joined through the diff between them.

  An unguarded function that returns nothing and writes module state, or reads the global clock, random source or `fetch` without handing the result on, is listed under "Observability holes": its move is `expose`, and its row says how. Under `--function`, a "Values" section gives, per parameter, the classes of value its cases were handed, the classes a guard tells apart that none handed, and the guard states no call reached, with the nearest case and what to hand it. `--format json` carries the same in `unguarded`, `effectsUnread` and `values`.

  `grow --closes <id> --test <file>:<name> --cites <file>:<line>`, asked of the same area, says whether a test written against a row closes it, from the records alone. It judges the region against the mainline record the checkout's record was laid on, so tests added to one region are judged alike in any order. It answers `accepted` with the counts before and after, exit `0`, or `rejected` with one reason, exit `1`: `unrecorded`, `guarded`, `unexposed`, `uncited`, `outside`, `missed`, `foreign`, `stale`, `passing`, `unknown` or `unstable`. An id no region of the area has, a record that names no base this machine keeps (only a suite declared with `"carry": "share"` names one), and a base that cannot say how the region stood are refused, exit `2`. An `unrecorded` rejection names the recorded cases nearest the name asked, as `near` under `--format json`. An accepted test shows the test ran the region, not that it checks it: the cited line is the asker's claim, and the answer says so.

  The `variance-testing` skill holds the process: each signal `grow` gives, the move it licenses and the gate that closes it, and a reference gives each seam that makes a region's effect observable. `@variance-authority/sense/test-selection` exports `growArea`, `areaOf`, `growCloses`, `growCounts`, `GROW_KINDS`, `valuesRead`, `coveringChange`, `unheldLines` and `regionCaseFiles`, and `@variance-authority/sense` exports `recordedEnds`, `recordedNames`, `failedAttempt`, `unpassedAttempt` and `UNREPORTED`.
- eb327a0: Add `variance proves --file <test file> -- <command>...`: it breaks each region the record says a test of the file entered, runs the command under each break, and says which tests noticed. `--name <name>` asks one test, `--source <path>` breaks one source file, and `--function <name>` one function, or the functions inside a scope as `covering --function` reads a name, giving it the whole cap of runs of their own; a name no region the test entered carries is refused, naming the functions it did. The three compose.

  A whole region is broken every way its kind allows: a function returns nothing, a branch is skipped and taken always, a continuation or handler is skipped. Each condition, operator and value of a function's own code is also broken on its own, a fine break: a condition negated, `&&` and `||` swapped or `??` made `&&`, a comparison at its edge, a number bumped, a call statement or an object's property or spread removed. A region whose source changed since the recording is left unbroken, with the reason, and a file whose every test is left out is refused, with each test's reason. A break keeps the file's line count, is served to the processes the command starts, and writes no file of the checkout; the command records to a scratch directory, so the record stays as it was.

  Each run is judged by the record it leaves of how each test ended, never by the command's exit code. A row per break counts its tests and says how each stopped, as `1/1 proven: 1 at test/total.test.ts:5`. A whole region's break counts the tests that `failed`, since almost any use of a function fails once it returns nothing; only a fine break reads `proven`, where the test's check threw in the asked test file, a helper the record does not probe or a library, or `noticed by code`, where the language or a probed file threw. `failed with no error named`, `survived`, `not reached`, `not judged`, `hung` and `not broken` name the rest, and `Tests left out of every break:` names the tests no break could judge.

  Under Vitest and Jest (with jest-circus, its default runner) the breaks of a file share a few runs: each test is repeated in place once per break it reached, with that break's switch on alone. A break those runs cannot judge gets a run of its own, fewest other tests first, up to 20 per ask, four at once. Under Rstest and Playwright every break gets a run of its own, fine breaks are not tried, and no row reads `proven`. A test is called hung at three times its own unbroken attempt, and at least 250 ms, in a shared run, and at five times the whole unbroken run, and at least 2 s, in a run of its own. Before those runs, one canary run throws first thing in every function a break is planned in, and says when a test did not stop under it.

  Verdicts are kept between asks under the record's cache root, keyed by what each run read, so an ask over unchanged files runs nothing, an edit runs again only the tests it touched, and the answer says how many breaks it reused. An ask is refused in a checkout whose configuration names a `cacheRoot`, and on Windows. `protectionOf` and its policy `EXTREME` are exported from `@variance-authority/sense/test-selection`.

### Patch Changes

- 86aa612: `variance proves` no longer stops the canary at a deadline measured on a warm run. The canary is the first run on changed text, so it pays a fresh process's start-up and a cold transform of the files it changed, which the run with nothing broken did not; on a loaded machine or a TypeScript suite that start took longer than five times that run, and the answer said the canary's run was still going at the deadline, vouching for no survivor. The canary now runs under the bound the unbroken run has, and each break given a run of its own may take five times the slower of the unbroken run and the canary's, at least two seconds, so a break run that only started cold is judged by its run rather than called hung.
- a68af2c: `variance proves`: the canary's throw in a function the judged tests entered now waits until the test file has loaded, where the recording seam says so. A module that also called that function as it loaded, as a library builds a default from its own function, failed the whole file before any case ran, and the canary said nothing for every survivor.
- 63197ed: `variance index` keeps the code map when git rewrites its configuration without changing a setting attributes are read under, such as a branch set to track a remote. It folds the map whole when such a setting moved, and names it, as `folded whole, because core.ignorecase is not the one the last fold read`, as it still does when the files git reads attributes from moved. The first index after this update folds the map whole once, because the map before it did not note those settings.
- a31819c: `variance ask uses --name <name> --consumer <file>` reads the consumer's lines for a declaration kept to its package or its file — a Java type without `public`, named by a file of its package with no import, or a name its file declares and does not export, read in that file. Before, it refused: "A consumer selects uses of an exported binding". A consumer with no indexed line naming it is told so, with who can name the declaration. A member or a binding is still asked without a consumer.
- c72438c: `variance proves` reads a Vitest run many tests share that exits on its own under a break, as a worker out of memory does, as it reads one that goes quiet: that break gets a run of its own, and the breaks the run had not reached are judged by another shared run.
- 53d8b41: `variance grow --function` names the classes no case handed to a prop or an option a function destructured and a callback or a returned function tests. A local destructured from a parameter and never written, as `const { returnFocus: r = false } = props` or `const { limit } = options`, is that parameter's path wherever it is tested: `typeof r === 'function'` inside a callback is a guard of `props.returnFocus`, listed under the component with the classes its cases' stories noted there, and a destructuring's default is a guard of the path `=== undefined`. Before, such a test was a guard of nothing, so the Values section showed the axis as handed in full or not at all. Stories recorded after upgrading note the path at the function's entry; a story recorded before names the path's classes as not known rather than not handed. A local written after it is destructured, one destructured from what a call returned, a rest and a pattern nested deeper hold no path.
- c1dd5e2: `variance proves` keeps the verdicts of a fine break when one of its tests cannot be judged in the shared Vitest runs. That happens when the test failed after its last attempt closed, for example in the teardown of a hook around it, or when its closing attempt went otherwise than its first. Every test the runs judged keeps its verdict, and the one they could not is counted as not judged.
- 5bd5fbe: `variance proves`: a fine break that the shared runs gave no verdict gets a run of its own, as before, and that run now names a passing test as surviving it when the test's first clean attempt reached the break. It said `not judged`. This happens when the module calls the function as it loads, or when a case's later clean attempt ends otherwise than its first. A `not judged` verdict is no longer kept between asks, so the next ask judges the break again, one kept by an older release included.
- bb69fe5: `variance grow --function` lists a local a guard tests that a call's result is declared into, `const parts = split(value)`, after the function's parameters: the classes its calls returned, and those no call returned that its guards tell apart. A story notes each such value on the step of the function's last entry, `returned parts=ref3 Array(2)`.
- e8b0888: `variance proves` does not read a Vitest run as quiet while the runner is waiting out its own timeout on a break attempt the seam already stopped: the seam says how long that wait lasts and when it is over, and the run's quiet deadline is held until then, so the breaks after it are judged in the same run.
- f4b44db: A Java class that extends a type of its own name, written by its package (`class Config extends p.sub.Config`), keeps its own `ask uses` answer: a name written by its package no longer counts as an import of its last part, so the class is still its file's export.
- 22d2bbd: A Java file now depends only on the files of its own package whose types its code names, not on every file in the package. A class no longer counts as importing each class beside it, so `ask uses`, `ask discover --to` and `select` stop reporting a whole package as the dependents of one file in it. A Kotlin file still depends on its whole package, since a top-level function it calls may live in any file there. Records stored by an earlier release are read again, so an unchanged file gets the new edges too.
- d2b442b: `ask uses --name B` now lists a Java or Kotlin file that imports a member of `B`: a static import, `import static a.B.m;`, or a nested type, `import a.B.Inner;`. Before, such an import counted only for the member it names, so `B` showed fewer consumers than it has. A nested type's lines are the lines its name is used on; when none is recorded, as for a static member, `--consumer` says the index holds no use lines for it rather than calling the import unused.
- 5681bdb: A Java on-demand import of a type's members, `import static a.B.*;` or `import a.B.*;` where `B` is a class rather than a package, now reaches `B`'s file: `ask discover` follows it and `ask uses --name B` lists the importer. Before, such an import was read as a package that no source root holds, and reached nothing. A package import on demand, `import a.*;`, still reaches the package's files.
- c9fe8ec: `variance ask orient`'s map now layers a package above the packages its Python, Rust, Java, Kotlin or Swift files import, as it already did for JavaScript and TypeScript. Before, an import whose target was not a JavaScript or TypeScript file added no edge, so a multi-module Maven repository showed nearly every module in layer 1. An import of a stylesheet still adds none.
- 768da59: `variance ask uses` over a Java type declared in another, `Limits.Paged`, now lists the files that import it by its own name, `import p.Limits.Paged;`, with the lines there that use it, under a heading that names the declaration they reach, and each line that writes it through its outer type, `Limits.Paged field` or `new Limits.Paged()`, as a read. Before, only a member read through the outer type's name was listed, and the import that names the nested type was not. A longer name, `p.Limits.Paged`, is not read for it, since its first part may be a package.
- aa5c446: A Java file that imports a package on demand, `import p.*;`, is now listed by `variance ask uses --name <Type>` for each type of `p` its body names, where it was listed for none. A file is listed only for the types it names, and a name it declares or imports by name keeps that meaning. A name that both its own package and a package on demand hold as a file is listed for both, though Java takes its own package's.
- 4906391: `ask uses` lists a Java file that statically imports a member of a nested type, `import static p.Limits.Paged.MAX;`, as a use of `Limits.Paged` on its import line, as `import p.Limits.Paged;` already was.
- bfb0bea: A Java file that names a type by its package with no import, `new com.example.util.Counter()` or `com.example.util.Numbers.one()`, now imports it: `variance ask uses` and `ask discover` list the file, and `ask uses --consumer` lists the first line that names the type. A name a field, a parameter, a local or an imported type heads is read as before. A member reached through such a name, and the same spelling in a Kotlin file, are not read.
- 72039d5: A top-level Java type without `public` is no longer called exported. `variance ask uses --name <Type>` says it is declared, not exported, and that only its package can name it, and still lists each line of its package that names it, under `Named in N places` rather than `Imported in N places`; `ask symbol` says the same, where it used to say the type was exported without being published, and `ask search` lists it among the names declared without being exported. A `public` type keeps its answer.
- 0d576bd: `variance index` no longer grows to tens of gigabytes on a JVM repository with thousands of source roots. Before, when a name a Java or Kotlin file uses matched no file, the index kept every path it had looked in, across every source root. Now it looks, and keeps a path, only in the roots whose directory for the name's package already holds a JVM file. So a lookup costs as many places as there are copies of the package, however many roots the repository has. A file added later in one of those directories still updates the edge.
- 5b27d22: A Java or Kotlin import of a name that two source roots both declare now lands where the build would compile it, not on whichever root is shortest. A file under `src/main` no longer lands on a test stub of the same class in another module while the real class exists, so `ask discover --to` and `ask uses` on the real class list its importers. A copy in the importer's own source root comes first, then one in its own module — the directory a `pom.xml` or `build.gradle` makes one — then a main copy before a test copy, and copies nothing tells apart are each an edge. Records stored by an earlier release are read again, so an unchanged file gets the new edges too.
- 3c41d54: A Java or Kotlin import in main code whose only files named for the class sit in test roots no longer lands on them: its import now reaches no file in the workspace, as an import of a name the workspace does not declare does. A build never puts a test root on main code's classpath. A test stub of a library type no longer shows up in `ask discover --to` and `ask uses` as a hub that main code imports. A test file still lands on the stub, since a test may depend on another module's tests. A test root is a folder named `test` or `tests`, so a source set named otherwise, such as `src/integrationTest` or `src/androidTest`, counts as main code. A wildcard import, and a Kotlin name found in a file of its package not named for it, keep their old answer. Records stored by an earlier release are read again, so an unchanged file gets the new answer too.
- fafc2ed: A Java or Kotlin file in main code no longer depends on files in test roots through a package: a wildcard import, `import org.vendor.web.*;`, and the own package every Kotlin file reads land only on the package's files in main roots, and a main file's name that is no file no longer reaches the Kotlin files of its package in test roots. A build never puts a test root on main code's classpath, so a main Kotlin file no longer lists its package's tests as files it imports, and a test stub of a library package no longer shows up in `ask discover --to` and `ask uses` as imported by main code. A test file still reaches every root. Stored records are read again, so an unchanged file gets the new answer too.
- 5addfba: A story says what a named function's own `return` gave back when it is a number, string, boolean, `null`, `undefined` or bigint, as `gave Router/add=2`, and what its own `throw` threw, as `threw Router/add=RangeError 'no *'`. Each value is said once a case, up to eight a function, and the rest are counted as unnoted. `variance story --compare` reads them as it reads every line, so two runs that took the same path and gave back something else are told apart. A run that records no story evaluates each returned value once, as before.
- 4177384: `variance covering --file` names the cases of a test file whose run loaded the module, as the record keeps it, on a range that ran only while the module evaluated. A Playwright spec that reached a module through the page it opened, never through an import, was named by no walk of the file graph, so an e2e answer read `0 named tests` for a module the suite had loaded. Text, json and refs now count and list those cases as they do a unit file's: `1 case in 1 test file ran it only while their file imported the module`. Where the record names the test files that loaded a module, those are its loaders, and a file that imports it but whose run did not load it is no longer named, nor is a file that mocks the module, nor does such a file hide them; a region names the files its own loaded set holds, and the module's set only where it holds none; the file graph names the importers only where the record names none, as of a journey file handed in by `--execution`. `distill` reads a module the record keeps more than one row for, one per build, as loaded by a test file that loaded it in any of them, where it read the last row alone. The new `testFilesLoadingFromView` in `@variance-authority/sense/test-selection` reads those test files from a coverage record, of the module or of one region, and `CoveringOptions.loadedIn` takes a region's.
- 232388e: `variance index` resolves a source record again only when a path comes or goes under a name its requests could have landed on, rather than anywhere in a directory they looked in. A file of another stem added beside `button.ts`, such as `card.ts`, no longer resolves again every importer of `./button`; a file added as `button.tsx`, `button.test.ts`, `button/index.ts` or `Button.ts` still does. A stylesheet request watches its Sass partial too, a directory whose `package.json` names its entry watches each path the resolver tried there, and a Java package, a Swift target and a request naming the repository root are still watched whole. A record an earlier version wrote keeps watching whole directories until something resolves it again.
- d0937c2: `variance`, `variance-authority-help` and `variance-authority-mcp` now each watch their own memory, so a defect that grows without bound fails one command and leaves the machine running. This covers the standalone binary, its index worker, the Node entry and each process the Node entry relaunches. Past 10 GiB a process prints one warning on stderr, naming the command and the memory it holds. At 20 GiB it stops itself with exit 2, and the error names the limit and the memory it reached. `VARIANCE_AUTHORITY_MEMORY_LIMIT`, in MiB, moves the limit, and the warning moves with it at half. On macOS the guard counts compressed memory, on Linux resident and swapped memory, and on Windows it measures nothing yet.
- 5fae091: A TypeScript type parameter or inner type that shares a name with an imported or top-level type no longer has the member uses it types listed under that type.
- fa895b1: `variance proves` does not run a slow Vitest test's finished attempts again each time the test stalls on a break. The test also runs with nothing broken after each group of breaks, and that attempt vouches for the group, so a stall costs at most the attempts since the last one.
- c6dac0e: `variance proves` judges a Vitest case's later breaks after one that hangs it inside an awaited assertion, such as `await expect(promise).resolves.toBe(value)`. Vitest would otherwise wait for that assertion at the end of every later attempt of the case, and read attempts that passed as hung.
- 39d661c: `variance proves` does not read a Vitest break as proven because of an assertion made by a break attempt it had already stopped. The stopped test function keeps running. When it wakes during a later attempt and makes an async assertion (`await expect(…).resolves`), that assertion belongs to the attempt that made it: no later attempt waits for it, and its failure is taken where it lands.
- 487dde4: `variance proves` does not wait out Vitest's own timeout after it stops a break attempt as hung. The seam ends the limit Vitest set on that attempt as it stops it, so the case's next attempt starts at once. Where the seam did not see that limit, the attempt waits out the case's test timeout, 5 seconds by default.
- a2e56c9: `variance ask uses` lists a Java type nested two deep or more on each line that writes it through a type it is nested in: `Outer.Middle.Inner` through `import p.Outer;` or the file's own package, and `Middle.Inner` through `import p.Outer.Middle;`, as a type, with `new` and as the receiver of a member.
- 6039eeb: `variance grow --function` reads the moves between states for a plain function too: two calls in a row in one case handed one object, at the first parameter a guard reads a path below, are a move from the first call's state to the second's, and the moves no case made are listed as they are for a component. A guard on a path below a parameter is an axis of the states.
- 7f21e6b: `variance proves` takes a branch always by rewriting the condition of the `if` it is a side of, as the recording placed it, rather than parsing the file again to find the `if`.
- 8f56c32: `variance proves`: the canary now sounds for a test that reaches a planned function only through work its file does as it loads, such as a value a `describe` body computes. Where the runner records cases one by one, the function still returns as written while the file loads, so the file loads, and each case that met no canary throw of its own fails at its end. Before, the canary said such a test "still ended without stopping", and no survivor of its file was vouched for.
- 4d8c8e9: Cargo case coverage now names tests whose recorded counters reached a Rust region. Compile-time inputs still select their test files. Record existing Cargo suites again with `variance cargo` to refresh their case coverage.
- bd13c32: `variance index` updates the code map in part when a `tsconfig.json`, or another file the packages' entries are resolved from outside git's listing, changes, rather than folding it whole. The entries are resolved again, the packages whose entries moved are derived again, and what was read is noted for the next run, so the map holds the bytes a fresh fold of the same tree writes. A change to the files git reads its attributes from still folds the map whole.

  An update that counts files new to the map asks git which of them are generated or vendored with one `git check-attr` over those files, rather than an attribute pathspec per file, whose cost grows with the number of files git tracks times the number of files asked: on a checkout of 555k files, 512 files asked took longer than 280 s, and `check-attr` answers them in 0.05 s.
- 5b26f79: When `variance index` updates the code map in part, it resolves again only the entries of the packages whose entries could have moved: a package holding a file that came, went, or was marked or unmarked as output; a package that came, went or changed what it offers, and the nearest package above it; and a package whose entries read something off the disk or out of git's listing that answers otherwise now. Every other package keeps its entries. The map notes what each package's entries read, so a map written by an earlier build is folded once more, to note them.
- b0878c2: `variance index` updates the code map in part when a file is added to a package or deleted from one, rather than folding it whole. The files counted are numbered again around the file that came or went; only that file and the files whose records import it are read again, and only the packages they sit in are derived again. A file moved from one package to another derives both. A file added that git marks generated or vendored is not counted, as a fold would not count it, and a package whose `package.json` offers files resolves its entries again. The state kept beside the map now names the files git marks generated, so the first `variance index` after upgrading folds the map once.
- a92570c: `variance index` updates the code map from what moved rather than folding it again. An edit to files the map already counts reads only those files again and derives again only the packages they sit in; the steps over the whole package graph run, over packages, only when a package's sums or a manifest's declared dependencies moved. An edit that moves nothing the map reads, such as a body edit with the same lines and imports, keeps the map; a `package.json` field the map does not read, or a workspace glob, rewrites only the basis and the head. The map is one file, so a page or a package's closure that changed rewrites it whole. The index line says how much was done: `updated from what moved: packages derived again: 1, pages changed: 0, files rewritten: map, state, basis, head`. A changed `.gitattributes`, git starting or stopping listing a file the index holds, and a working layer folded into the index's base still fold the map whole, and the line says which: `folded whole, because a .gitattributes moved`. The update starts from a state kept beside the map, `source-index.bin.map.state`, and a basis, `source-index.bin.map.basis`, that holds what a keep compares; a head, `source-index.bin.map.head`, names which payloads are current and holds no list, so a question reads no more than its page. The map's format version moves, so the first `variance index` after upgrading folds it once.
- a536997: `variance index` updates the code map in part when a package is added, deleted or renamed, or a `package.json` changes what it offers, rather than folding it whole. The packages are numbered again from the manifests that moved; the files under a package that came or went, the files that import one there, and the files that request a name that came or went are read again, and only the packages they sit in, or that lost a file to another, are derived again. A package added inside another takes the files under it, and deleting it gives them back. The map holds the same bytes a fresh fold of the same tree writes. Only a `.gitattributes` added, removed or changed still folds the map whole among manifest-side changes.
- 2d53635: `variance index` writes a package's `undeclared` in the code map as a fresh fold does when it updates the map in part and only that package's entries moved. Before, if a `package.json`'s `main` came to resolve to a file that is not counted, with no edit to the manifest, the package's row kept `"undeclared": false` where a fresh fold writes `true`, until the map was folded whole. The update now takes the value from the entries it resolved again, and the map holds the bytes a fresh fold of the same tree writes.
- f23f7e7: `variance index` keeps less of what the code map's fold read. When the entries ask what git lists at a path and git lists nothing there nor any file above it, or ask whether git vouches for a path it lists nothing at, the fold now keeps an eight-byte digest of the path instead of a row, and a digest of each path above it. When the paths git lists have moved since, a later index checks whether git now lists anything at one of those paths, or a file above one, and updates the map when it does. On a checkout of 555k files, measured on an Apple M4 Pro laptop, the basis file fell from 693 MB to 298 MB, an update after a four-hour move spent under half as long writing and reading it, and the map stage's peak memory fell from 5.4 GB to 4.3 GB. The first index after upgrading folds the map once, because a map written before this change records those paths in another shape.
- ddd8dd3: `variance index` keeps less of what the code map's fold read. When git lists nothing at a spelling the entries tried, the fold now keeps an eight-byte digest of that spelling instead of a row for it. When the paths git lists have moved since, a later index checks whether git now lists a file or a directory at any of those digests, and updates the map when it does. A listed path that shares a spelling's digest costs an update on each such index, never a missed one. On a checkout of 555k files, measured on an Apple M4 Pro laptop with 48 GB, the map stage's live memory fell from 17.4 GB to 5.8 GB. Its basis file fell from 2.9 GB to 0.7 GB, and an index with nothing changed now keeps the map in 1.5 s instead of 5.4 s. The first index after upgrading folds the map once, because a map written before this change records those spellings in another shape.
- d087c2d: `variance covering` given a test file says that it is one, how many cases the record holds of it, and the question to ask instead, where it said the run never loaded the file. `--format json` refuses it as `test`. `variance grow` names the same question when it refuses a test file.
- 85c0f54: Decoding a case record builds the crossings of each pair of sets its regions hold once, and every region holding that pair reads the same array, rather than one object per case for every region. On this repository's records, `variance coverage` takes about 0.5 s less wall time and peaks about 0.4 GB lower, with the same output.
- 025a6df: Keep shared parse and grep signature stores available when a checkout contains Git-filtered source files.
- 65d413b: The follow-ups of `variance index` make the code map and its journeys first, then the dependency lexicon and the questions side by side, so the map's peak memory no longer adds to theirs. The report lines are unchanged and come in the same order.
- 963e214: `variance index` after a small edit no longer walks the whole Watchman watch to prepare the grep index. Before, it asked Watchman which of the moved files are regular files using only a name expression, and Watchman tests such an expression against every file it watches. Now the answer that said a file moved also says whether it is a regular file, so an edit to files Watchman names makes no second query. Only files reached through a moved directory are looked up again, by path, and with no cap on how many. On this repository, the questions stage after a one-line edit goes from about 0.3 s to about 0.09 s, and the answers are the same as from a cold index.
- eb327a0: `variance index` does less work on a large checkout, and the index it writes holds the same bytes: a cold build decodes each committed blob once, keeps one copy of a line's text however many declarations share it, and hashes each segment as it writes it; the code map splits each part from its parent's connections alone; and the walk's parse runs, the map's notes and the package layouts are read across the cores. The workspace value reads who imports each published name, how often, and in what order an entry point lists them from the count every `ask` answer uses, rather than counting them a second time; `joinedQuestionsRows` in `@variance-authority/sense` returns those figures for one store segment.
- 758d048: `variance index` hands the process that makes the code map, the journeys, the dependency lexicon and the questions the listing it indexed, so that process no longer asks git to list the checkout and refreshes the source index only once. On a checkout of 555k files, that is 3.4–7.2 s less per re-index. The follow-ups are made over the same tree and index the command wrote.
- b23e42b: `variance index` hands the process that makes the code map, the journeys, the dependency lexicon and the questions the workspace manifests it read, so that process no longer reads every `package.json` again. On a generated monorepo of 4,000 packages, a run with nothing changed takes 1.3 s instead of 2.0 s.
- a1b5e2d: `variance index` writes the parse store before it encodes the index generation, so the two encodings no longer stack: a cold index of a large checkout peaks lower, for a few seconds of wall time.
- 9ef0247: `variance index` checks the parses it keeps against the files' bytes on its file readers, rather than one file after another, so an update that reads many files again spends less time reading them. A kept parse whose file's bytes moved is still read again.
- 0d57119: `variance index` keeps the dependency lexicon when a `node_modules` it resolves through differs only by entries whose names begin with `.`, such as a tool's `.cache` or a package manager's state file. A package name a manifest can declare never begins with `.`, so such an entry is no dependency. A `node_modules` holding no package counts as no `node_modules` at all, so a fresh worktree without one keeps the lexicon of a checkout whose `node_modules` holds only a tool's cache. A package added, removed or relinked still makes the lexicon again. The lexicon's format version moves, so the first `variance index` after upgrading makes it once.
- 024ae24: A question to the dependency lexicon, such as `variance ask search`, is answered faster: it notes each package it reads once, rather than once for every entry the package offers, and keys its lookups with a faster hash. Its answers are unchanged.
- d19764c: `variance index` no longer resolves every workspace dependency again when a `package.json` edit changes no workspace's name or declared dependencies, such as a description, a version or a dependency's version range. The dependency lexicon reads only the manifests that moved and compares each with the workspace row it holds for it. When every one matches and no reading used it, the catalogue's bytes are written again with only those manifests' stamps renewed, equal to the catalogue a refresh from nothing writes. A manifest an installed entry or the resolver read, and one any failed resolution looked in (a dependency's, one of its subpaths' or an imported specifier's), and an edit that adds, removes or renames a dependency or a workspace, still make the catalogue again. The lexicon line says which happened: `dependency lexicon: kept: …` when the catalogue was kept, and `dependency lexicon: kept, 1 edited manifest stamped again: …` when an edit was taken in. `refreshDependencyLexiconNative` returns `restamped`, the number of such manifests, `outcome`, one of `unchanged`, `kept`, `restamped` or `made`, and `line`, the line `variance index` prints, which both the native and the Node command print as they get it. The `unchanged` boolean it returned is removed: compare `outcome` with `unchanged` instead. The catalogue's format moves to version 10, so the first refresh after the update makes it again once.
- 3d9be60: `variance index` updates the code map in part when a package whose manifest names an entry is deleted, or that entry file is: the update asks git's listing again what the entries ask of it, and the map equals a fresh fold. When the map is folded whole over one that reads, the line says why, and names the file that moved when the last fold read it outside git's listing.
- 0ff379e: The source index's segments are mapped read-only rather than copied onto the heap, so the process `variance index` leaves to make the code map, the journeys, the lexicon and the questions no longer holds a copy of the index. A publish keeps a segment already on disk under its digest.
- c2dbda2: `variance ask symbol`, `ask uses`, `ask search` and `ask discover` take each file's package from the packages the code map read at `variance index`, once per question, so a question reads no `package.json` and looks for none above the files it names. A checkout whose map is missing or was folded for another index reads the manifests above its indexed files once per question, where each reader used to read them again. A manifest added or edited since the last `variance index` is seen by the next one, as every other answer the index gives is.
- 797abd0: A `variance proves` row that swaps a logical operator quotes the expression before and after with its grouping, as `(a || b)` for the first `&&` of `a && b && c`, so a surviving break can be replayed.
- d0eb762: `variance index` reads each workspace nested beneath the root once per run. Before, when several packages asked for one nested workspace's members at the same moment, as the code map's check that it still stands does on every run, each asking thread read the workspace's member list and every member's `package.json` itself. Now the first thread to ask reads them, and the others wait for its answer. The answers are unchanged.
- 01210ee: The Node recorder attributes compiled workspace modules to the authored source
  their source maps name, as the Vitest and Jest seams do. A `node:test` suite
  that imports emitted JavaScript now records named cases on the original
  TypeScript lines. On every seam, a build whose map embeds an older text of its
  source is recorded under its own name, which the default `include` leaves out.
- f642d10: When Git can list a checkout, `variance index` now reads each package's `tsconfig.json`, `exports` targets and their sources from the files Git lists. Imports already resolve through that same listing. Where a package's `tsconfig.json` extends a base config Git does not list, `ask packages` and `ask search` no longer take that base's `customConditions`. Editing or deleting a file Git does not list no longer moves an entry `ask packages` opens. Where Git cannot list the checkout, the files on the disk are read, as before.
- 8658b13: An app whose Vite config holds `testSelectionProbes()` renders and is recorded when a browser opens it from the dev server, and renders when the dev server runs it on the server. With the default placement each probed module imported the collector by a name only a bundler resolves, so the page stayed blank or the server answered 500. On Vite 5, an app rendered on the server under a `base` other than `/` still needs `placement: 'before-transforms'`.
- 4f167eb: `variance proves` counts a test as `noticed by code`, not as proof, when a fine break makes one of the test's own lines crash before any check reads the value: a stop on a `TypeError`, `SyntaxError`, `ReferenceError` or `RangeError`, wherever it was thrown.
- 0110534: `variance proves` breaks a branch to be always taken under every test that reaches its condition, not only the tests that entered its body. A test that reaches the condition and never takes it is asked too, so an assertion that would notice the branch forced on is judged.
- 4b7c4ff: `variance proves` uses the recorded cases of the nearest identifiable enclosing region when forcing a branch to be taken. A case that reaches the condition through a loop can show that it catches the break, and one of that region that never reaches the condition reads as not reached in the shared runs. The `variance-testing` skill says so.
- 934be02: `variance proves` prints its answer alone: the runs of the command it starts, four unbroken at once and one per break, do not pass the runner's output through to stderr, once per run.
- 684f8da: `variance proves` plans its breaks from the suites that recorded coverage, judges each run by the suite records it can read, and names the suites that recorded cases without coverage.
- 6d6f4ae: `variance proves` reads a break from every test that has the asked name: two tests of one name in a file, or one test that two projects run. The test counts as failed when any of them failed, and as survived only when each is known to have passed. Under Jest, whose report does not say which of them failed, one whose body ran to its end reads `not judged`.
- 2db365e: `variance proves`: a `.js`, `.mjs` or `.cjs` source that holds JSX is read with JSX on, as the region walk reads it, so its functions get their breaks. It crashed with `Cannot read properties of undefined (reading 'body')`.
- 6e325a7: `variance proves` reads whether a test failed under a break from its runner, where the recording keeps the runner's word. A test Jest fails after its body ran to the end, on a snapshot that does not match or on an `expect` in `afterEach`, counts as failed. A test expected to fail, such as `it.failing`, is judged.
- e994591: `variance proves` reports unjudged Rust regions with their recorded case names and points to a plain Cargo replay.
- 713393b: `variance proves` runs its command one run at a time where its runs at once collide, as on a web server's fixed port or one build folder, and one run alone does not, so it judges those breaks rather than refusing them.
- 117a053: `variance proves` stops every process a run started when it stops the run, a web server that leads a process group of its own included, so none is left serving a broken build.
- 67b6554: `variance proves` serves code that finds the switch for its breaks once per module, rather than looking it up every time it passes a break, so a test that loops through a break runs close to its own speed.
- b0baf61: `variance index` keeps the code map, the dependency lexicon and the questions when an update rewrote only the index's metadata, such as a compaction or a file touched without a change, and binds the code map and the questions to the new index. Each is still made again when a file it read outside the index changes, and a kept code map opens no segment of the index. The dependency lexicon now also asks git which manifests it tracks on every update, so a manifest git starts tracking is read without a change to the index.
- a8c788d: After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` answers over the two as it would over questions published whole, and merges nothing: every question, `symbol`, `uses`, `search`, `packages`, `entrypoint` and `gaps`, looks each row up in the layer, then in the questions under it. On that workspace each answers within about 5 ms of the time it takes with no layer. `variance ask gaps` is now answered by the `variance` binary, as the other questions are, and the `docs_gaps` tool gives the same answer through the addon, read from the published snapshot. Once the layer grows to a tenth of the questions under it, they are published whole again. A store written by an earlier version is written again once.
- 1e826a3: `variance index` keeps the questions it published without reading a package manifest when nothing they were read from moved: the manifests git lists, with their blob ids, stand for the members and their contents, and every other look the reading took at the disk — a tsconfig and its `extends` chain, a file an entry is probed at, a directory a wildcard export lists, where a member resolves — is asked again by its stamp. On a workspace of twelve thousand members the follow-up no longer holds the JavaScript thread for seconds before it decides to keep. Without a git listing, or with a manifest git gave no blob id, it reads the manifests as before.
- fea8ca4: `variance index` keeps the questions over an index written again with the same content by writing only the small record of which index they answer for: the questions themselves, every export of the repository, are no longer written again. The questions store beside the index is now a manifest naming two files, the questions and that record, so a store published by an earlier version is published again once.

  `openQuestionsStore` and `publishedHead` return promises: the store is opened by the index's own reader, which follows a manifest that writers keep moving as far as the index does, rather than giving up after three reads.
- c13ace6: The questions store no longer keeps who imports a published name, how often, or the order a package's entry point lists its names in: `ask symbol`, `ask uses`, `ask search` and `ask packages` count them off the import sites when they answer, and answer as before. Every row the store keeps now belongs to one file, and the store is about 3% smaller. A store written by an earlier version is written again once.
- a4d7fa5: A recorded attempt keeps the name of the error it failed with, where the runner reports one apart from its message; Jest's other reporters find it on the first of a test's `failureDetails`. Under Vitest 4 and earlier, whose test cases report no attempts, the record keeps the one attempt of a test that ran once, with its state, error and duration; a test run again by a retry or a repeat keeps none, since its earlier attempts are not reported. A Jest `test.concurrent` case is recorded with no assertion count, since Jest counts the one `expect` the cases beside it share, and inside a `describe` it is recorded under its full name, as Jest reports it.
- 5ddee2d: `variance proves` keeps a finished Jest failure when another case holds a standalone break run past its deadline. A case with a retry pending still reads as hung.
- a47753b: Rstest global setup can import instrumented project source. Variance records the instrumented checkout modules that global setup loads as preconditions for that configuration's tests.
- 7d7104b: `variance ask symbol` and `docs_symbol` find a Rust item written in a macro call's arguments where an item may stand, as `self_cell!( … pub(crate) struct Opened … )` and `thread_local! { static … }` write one, on its own line and with the doc written above it inside the call. A `pub` one at the file's top level is exported, so `variance ask uses` lists the files that import it and the other lines of its own file that use it, and a `mod` or `use` written there is read as one written in the call's place. Only arguments that parse cleanly as Rust, at least one of them an item, count: a call such as `println!` or `paste!` declares nothing, and neither does one with any piece that is not Rust, as `self_cell!`'s `impl {Debug}` is. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
- 75cc8f4: `variance ask uses` and `docs_uses` list the lines a Rust file names what a `use` imports on, at any depth: in a function body, a closure, a macro argument, a type and a pattern whose name starts upper case, as a `const` in a `match` arm does, and in an inline module that imports it with its own `use` or with `use super::*`. A `--consumer` answer quotes those lines rather than saying `Import on line <n> has no indexed local use.`, and a line where a parameter or a local of the same name is another name is not listed. Inside a macro's arguments a name before `:` is listed, whether a bound, `Key: Send`, or a struct literal's key. Lines are kept by name, so when an item and a `use`, or `use`s in two scopes, bind one name, each lists the lines of all of them rather than miss its own. Not read: a name formatted in a string, `"{name}"`, an attribute such as `#[napi]` or a `derive` list, a name a glob `use m::*` brings in, and a name, the file's own or one it imports, reached by `use super::*` from a module two levels in; for those, `variance ask grep --query <name> --from <file>` lists the lines whose text names it. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
- 717964e: `variance proves`: a TypeScript file served for a break now opens with `// @ts-nocheck`, so a runner that type-checks the source it loads, as ts-jest does with its diagnostics on, runs the break instead of failing the test file. Under ts-jest with a strict tsconfig, the canary said nothing, every fine break read `not tried: the runner repeats no case in place`, and a typed function emptied by a break read `not judged`. A stop in a served file still names the line the checkout holds, and answers kept by an earlier ask are read as none.
- 76a4e03: In a sparse checkout, a tracked file the cone leaves out of the working tree is read from the blob Git's index names for it, or under a sparse index from its directory's tree, rather than recorded as unreadable. The source scan reads it the same way whatever number of files a run reads, and so do the package manifests that name a file's owner, the resolver, `ask uses --consumer`, `ask grep` and `ask orient`: a repository whose cone leaves out code another directory imports answers as a full checkout of the same commit does. A workspace member the cone leaves out is not listed as a package of its own. Where checkout would rewrite such a blob (a smudge filter, `working-tree-encoding`, `ident` or a CRLF line ending, including `core.eol`'s native default on Windows, as `git check-attr` reports it), the file is not read, and its record says why; so is a git-LFS pointer, which `ask orient` names as such rather than as a file the checkout lacks. A symbolic link the cone leaves out is not read from its blob, which holds the path it points to. In a `blob:none` partial clone that holds no blob for such a file, nothing is fetched: its record says it is not held, in its `unknown` and as `notHeld: true`, `ask grep` and `ask orient` say so, and `ask symbol` or `ask uses` that finds nothing names it. A file left out whose blob is over the size the scan opens is not inflated by `ask grep` or `readTexts` either, and both say so in the scan's words; `ask grep` reads the blobs it does take a batch at a time. On Windows, a path asked with its own separators reads the same file left out; elsewhere a `\` is part of a file's name. The source index's format version moves to 60, for the record's `notHeld`, so the first `variance index` after upgrading rebuilds it once. `ask grep` takes the same per-file answer for the files it reads out of Git's objects in place of the disk, so one attributes file that names a filter, an encoding or `ident` no longer sends every file of the question to the disk; the files it and `readTexts` find missing from the disk are asked of Git together, in one `git check-attr`. A full checkout whose configuration and attributes files name nothing that rewrites a checkout asks it nothing, so its search costs what it did. `readTexts` takes a checkout's root and reads files' texts as the checkout holds it.
- c5dad6e: `variance index` writes the parses its walk encodes to a temporary file beside the index, which it maps when the walk ends, rather than holding them in memory for the whole walk, so the walk's process peaks lower on a large checkout. The file is gone when the update ends, however it ends.
- 63db020: `variance story --compare` no longer lists the regions of a file edited between the readings as differences when the record cannot name that file's regions on one of its texts: they ran on both sides, under two texts no region can be matched across. The comparison names each file it leaves out this way, in `leftOut` and on the line `left out of the comparison: …`.
- 4ce596b: The whole `variance story` answer stays under 5,000 characters, its header and key included. Fewer of the lines said before the first step are listed when that keeps the route in finer detail, and the coarsest level is cut when it does not fit, each with a count of what is left out. `--whole` still prints every step.
- f73ebf4: A story names a proxy a function was handed, or a module holds, as `proxy`, and runs none of its traps to do so. Naming it used to run its `getPrototypeOf` trap, so the story taped the trap's visits, noted what the trap was handed on the stop of the function being read, and recorded a presence the run without a story did not. A browser page, which cannot tell a proxy apart, still runs the trap.
- 32536f4: An update no longer waits for git to list the checkout before it opens the source index, and `variance index` no longer waits before it opens the parse stores. They open while git lists, and the update takes them opened. With `VARIANCE_AUTHORITY_INDEX_STAGES=1`, that open writes its own `open beside listing` line.
- 0ecb119: When `node` is not on `PATH`, a `variance` command the native launcher hands to Node now says so: it names `node` and `PATH` and exits 127, instead of printing `variance: No such file or directory (os error 2)`.
- 5b544e2: `variance grow --function` gives each value class in its Values section the fast-check arbitrary that generates that class and no other. The text shows it beside each class no case handed. `--format json` carries it on every class as `arbitrary`.
- 87cecb0: `variance grow --function` lists the empty length among the classes no case handed where a function orders a length against a bound that varies by case, such as `index >= second.length - 1`: `Array(0)` for a value of arrays, `''` for one of strings. A parameter's row, a guard in a nested function included, stands on the function it is handed to; a local's, such as `lines` in `lines.length > maxLines`, on the row of what was returned or held where the guard reads it. Its row reads `not handed, empty at line 85 (second.length - 1 <= index): Array(0)`; the entry in `--format json` carries `empty: true`. Such a comparison adds no state axis, an infinity such as `Infinity` or `Number.POSITIVE_INFINITY` is no such bound, and a length compared with a literal is named as a length at its own line.
- c48a632: `variance grow --function` names a length no case handed. Where every case went one way at a guard that compares a string's or an array's `.length` with a number, such as `name.length > 100`, the "Values" section lists a length that goes the other way, `length 101`, with the guard and its line. The states no call reached include the one that length leads to. No length is listed where the cases went both ways, or where a story cut a handed string short.
- 3f27783: `variance grow --function` lists `NaN` among the classes no case handed at a guard that orders a number against a numeric literal, such as `if (n <= 0)`, though it goes the way a handed number went: `NaN` fails the comparison and its opposite both, so a branch written for the opposite takes it. The line reads `not handed, unordered at line 150 (n <= 0): NaN`, and the entry in `--format json` carries `unordered: true`. A guard anywhere in the function that sends `NaN` where no handed number went is named instead, without `unordered`. A comparison of a length or of a string lists no `NaN`.
- 3262002: Vitest global setup and teardown can import instrumented application code. The collector starts in the Vitest controller before setup, and workers still record which cases ran each module.

  Selection keeps recorded tests when their setup entry or a module of the checkout the Vitest controller loaded changes. Configurations that run setup in the same controller share those modules.
- aa30557: A worktree's first `variance index` starts the code map, the dependency lexicon and the questions from the ones beside the index it started from, as it already did the index, rather than making each again from nothing. Each is then kept when nothing differs. Otherwise the code map and the lexicon are updated from what differs, and the questions are published again. Each line says which. A publication the worktree holds already is never replaced. A worktree whose git reads attributes from other files than the checkout it started from, such as its own `core.attributesFile` set with `git config --worktree`, makes its code map from nothing, so its generated and vendored marks are its own. A project file the lexicon's resolver read now holds while its bytes are the same, even if it was written later or in another checkout. The code map and the questions spell where a path resolves inside the checkout relative to the checkout, so another checkout of the same files holds them too. A worktree index that read no file again carries the source identity of the one it started from, so the questions kept beside that one stay kept. The lexicon is made once more after upgrading, as its stamps change.
- 67fb098: A worktree's first `variance index` that starts from another checkout's index proves that checkout's records against the parse store that checkout fills, where this run would find it, and takes from that store, read and never written, the parses of the files it resolves again. A worktree started from another linked worktree that keeps its cache inside itself, as every checkout with no cache setting does, read and parsed every file again, since only its own store and the primary checkout's were consulted; it now parses only the files whose blobs that store does not hold. The worktree records that store beside its own, so its later updates and `variance ask grep` read it after their own, never writing it, and `ask grep` still skips the files its signatures rule out; a worktree started from one that was itself started this way, the primary checkout included, reuses the parses too; checkouts that share a cache and start from different checkouts each keep theirs.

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

### Patch Changes

- b8b7a56: `variance index` uses less memory to cache import resolutions in checkouts with many source directories.
- 7fb5643: Skip a redundant TypeScript project lookup when the dependency catalogue already has a fixed set of declaration export conditions.
- 7163fca: Build the dependency catalogue faster for modules with many direct exports.
- fcd376d: `variance index` reads each workspace manifest once when rebuilding the dependency lexicon’s owners and internal package names.
- 862ac6a: Speed up `variance ask uses` on large workspaces by looking up one indexed parse at a time during re-export resolution.
- 5d2ba1f: `variance index` skips Git attribute scans and sibling worktree discovery when the filesystem watch confirms the source index is current.
- f49df23: `variance index` builds code maps faster by stopping relative runtime lookups below absent parent directories and overlapping independent preparation and cleanup work. Publishing dependency catalogues also avoids repeated filesystem checks for shared declaration files.
- 40c7176: Runtime imports follow files and package manifests

  In automatic mode a runtime import keeps its ordinary package or file target. With the native addon, an unresolved package can use custom export conditions from the checkout's root `tsconfig.json`, then a matching `paths` entry from that project if the package still has no target. The portable resolver stops at the ordinary package miss. Both settings can be inherited. If your harness gives a project's mappings priority, name it in `typescript.tsconfig` in the root `variance.config.json`.

  A declaration alone supplies no runtime file edge. With the native addon, a declaration-valued package entry can still lead to an executable alternative. Type imports and requests written inside declarations keep their type relationships.

  The next index refresh rebuilds older source records and dependency catalogues so their runtime targets use these rules. A warm scan notices when the source of a missing emitted entry appears. The dependency catalogue refreshes its providers when a project mapping changes, including mappings inherited from another configuration.

  An inline type import or re-export keeps its declaration target even when the same statement loads a different runtime file. Published API names follow the target of the binding they re-export.
- 454ae5b: `variance index` builds the dependency catalogue faster for packages that re-export many named declarations from the same module.
- 0d830d6: Speed up cold indexing when many imports check for missing entries in the same linked workspace packages.
- d1a5f77: `variance index` collects the strings in large source indexes across up to four workers.

## 0.37.0

### Minor Changes

- 9182f1a: `covering --since <ref> --cases <test file>` lists only the changed regions the chosen cases reached, each file with the commits since the ref that changed it, and counts the rest in one closing line (`unreached` under `--format json`): the changed files the record says they did not reach, and those it cannot say of — a file with no row, a changed line outside every recorded region, or a region that ran while its module loaded with no graph naming who loaded it. A listed file says how many of its own changes the record cannot place. A region the cases ran only in the text an edit replaced is listed as a suspect, `stood: 'overwritten'`, apart from the regions they entered (`stood: 'entered'`). The summary counts the regions it lists, the overwritten ones apart. When the cases reached none of the change one line says so, and it says no change the record saw explains the failure only when the record measured every changed file. `CommitChange` carries the commit's subject.
- 21850bf: `janus` rolls back a file the change added or deleted

  `variance janus --file` used to refuse a file only one side held, so a commit
  that added or deleted a module could not be rolled back. Now a file the
  checkout deleted is served at its base text, so `fs`, `require` and `import`
  find it, read it, stat it and list it in its folder. A file the checkout added
  is hidden, so a lookup, a listing or an open of it finds nothing and a
  `require` passes over it to what the base would have found. Jest 30 and Vite 8
  resolve imports below both, so under them a deleted module is named unread. A served
  deletion that no process read fails the run, like any other unread served file.
  The run names each file one side lacks, and says for a hidden one whether any
  process looked it up. A file neither side holds is still refused, and so is a
  deleted file whose folder was deleted with it.

## 0.36.0

### Minor Changes

- 7823f2b: `testCompositions` names the tests alike instead of counting them: `alike` is
  now each other test that ran the same regions, structure aside, as a
  `JourneyCase`, in recording order; a test that ran only structure is alike
  every other test that ran only structure. `docs_test_composition` lists them under
  "Alike". Each region
  `testsRan` returns now says how many other tests entered it (`others`) and the
  smallest of those journeys (`smallest`). A region the test entered that no
  other test entered is its alone, and a region it passed by that no other test
  entered is one no test takes.
- e8ef5cb: `variance view`'s History tab shows what surrounded each kept run: the highest load and resident memory any line of its cases ended at, and the machines the runs record the share kept with it names, with how many test files each ran. A run that kept none of them shows blanks. `machinesIn` is exported from `@variance-authority/sense`: `machinesBeside` of a runs record's text, as a share keeps it beside a record.
- 8ccd90f: `@variance-authority/sense/node-test` records a `node:test` suite and leaves out what a change did not reach. `runNodeTest({ files })` runs the files with `node:test`'s own `run()`, one process per file, records each case under its `describe` path, and reads `VARIANCE_AUTHORITY_SINCE`: a file the record proves the change did not reach is not started, the run prints `selected N of M`, and a file that failed is recorded as incomplete and kept by the next selection. It needs Node 22.15 or newer. Bun has no `module.registerHooks`, so `bun test` is not recorded.
- e03b29b: `ask orient --files <path>:<line>` and `docs_orient` name the declarations the line is in, from the source index, whether or not a recorded case ran it. A new part, `Lines asked about`, comes after the files asked about, with one row per line: `src/cart.ts:13  in class Basket > method total (lines 12–14)`, outermost first, with the lines of the innermost declaration. Declarations that share the line are side by side, `in function a, function b (line 2)`, and one is within another only as the parse records it. A line in no declaration is `at the top level of the module`. In a language whose members the index does not read, such as Python or Rust, a line in a class, a type or no declaration says it may be in a member. A file the index holds no parse of says so, and a file changed since `variance index` parsed it is not answered from that parse. Before, only the recording answered a line, so a line in an interface, a type or a function no case ran was not named. The list of files asked about keeps the `:<line>` as asked, and the journeys head names the kind of the function it narrows to: `in function total (lines 4–9), which 3 cases ran`.

  `variance index` rebuilds the source index once: its format version is 54, which stores the last line of each top-level declaration, member and nested function, and the kind of each member: `property`, `method`, `getter`, `setter` or `accessor`. `MemberDeclaration`, `NestedDeclaration` and `SourceSymbol` carry `endLine`, and `MemberDeclaration` carries `kind`. `orientAround` takes the lines asked about and returns `lines`, each holder with its `depth` and each line with whether its file `changed`.
- 1687111: `variance python` runs a pytest suite with a recorder built on CPython's
  `sys.monitoring` and records which functions each test ran, so `select` and
  `covering` answer a Python change as they answer a Node or Rust one. It needs
  CPython 3.12 or newer.
- f4fc9dd: `share --publish --from-queue` publishes the pull request's run when the merge queue's run kept no record

  A merge queue's run that ran no shard, or failed and was retried, kept no record, and the push that landed its commit published nothing until the whole run finished. The push now reads the latest green `pull_request` run of the same workflow at the landed merge's second parent, the pull request's head. That run tested the head merged with the record's commit, as `carry merge` makes it. Its records are published at the landed commit, marked partial as the queue's are, only when the head merged with the landed merge's first parent is the landed commit's own tree, and when the records name the merge `carry merge` makes of those two commits. A different tree, another merge, no green run or no record publishes nothing, and the line says which. The line `read from pull request run <id>, …` opens a publish that read it.

  `restateRecord` in `@variance-authority/sense/test-selection` states a record made at one commit at another commit of the same tree.
- c792538: `search`'s file set says when a suite's recorded cases could not be read. A suite whose record is there and does not read, and a root config that cannot name its suites, now put `No recorded case … was read: <why>.` in the file set's `unread`, beside any matches as well as beside none, and `intersection` carries it. A suite with no record, or a record that kept no cases, leaves the set complete, as before. The text prints that line where it did, under an answer that found nothing.

  A record whose header does not read is named unread with the reader's own reason, in `search` and in `orient`'s recorded cases, where it was reported as `no run kept its cases there`, the words for a suite that never recorded. A header reads when a record reader would open it, so one that parses but lays out sections the reader refuses does not. `keepsCases` now answers `undefined` for that file, and `false` where no record is there or its header lists no case index: a caller that stored its answer as a `boolean` takes `boolean | undefined`, and a caller that only branches on it takes the branch `false` took. `keepsEyes` and `withoutCoverage` answer `false` for that file, as the reader refuses it. Such a suite is marked `unreadable: true` in `recordedCaseNames` and `recordedCases`, and in `search --format json`'s `tests.unread`.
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
- d2f9caa: `variance ask ran --story` says when each step of a live execution ran

  A head started with `VARIANCE_AUTHORITY_STORY=1` stamps each step with its
  machine's clock. The execution's first row says when it began and how long it
  took, or how far it was recorded where the end of any head listed was not seen. Each step says how
  far into it the step ran, the time to the next recorded step and that time's
  share. Every head of an execution, and every later telling of it, is placed
  from the same beginning, and `told again` says how long after the list above
  ended it began, or after the last recorded of it where its end was not seen. The
  time includes code the build put no probe in and waiting; it is not the
  function's own time. Two executions whose steps differ only in time still
  compare equal. A test's story has no times.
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
- bcfcd3a: The Timeline groups test files by worker lane

  The Playwright recorder keeps, per test file, the worker lane
  (`parallelIndex`) of its earliest attempt, in a new `tests.lane` column
  (record format 14). `variance view` draws one row group per lane; a record
  with no lane is drawn as before.
- d781755: `variance trace` prints a recorded run as OTLP spans

  A recorded Playwright run now carries the epoch millisecond each file started
  at, and `variance trace --format otlp` renders the run as OpenTelemetry spans —
  run, file, phase, case — that any trace viewer opens on the runner's own clock.
  A file whose runner gave no start has no span. Records written before this open
  with every file unstarted.
- a30f5ee: `variance view` gains a History tab: every record the share keeps of the
  mainline in the window, one row per commit and suite with its time, test
  files, the source files its tests reached, cases, retried cases and the time their earlier attempts cost; each test
  file's mean over the window; every retried case; and the commits whose suite
  time moved most, over the test files both runs timed, with the files that
  moved it, each commit measured from the one before it on the mainline's
  first-parent history, and none measured across a record it could not read; a
  suite time is drawn only where every file was timed; a record it does not draw is named with why, and a
  commit the clone's fetched mainline does not reach is drawn and said to move
  nothing. `--since <n>d` or `<n>w`
  sets the window, 14 days by default. Each record is read whole once and its
  summary kept in the cache, so a second open of the same commits fetches
  nothing but the share's listing; a cold read reports its progress on stderr,
  and `prune-cache` clears a summary not opened for 14 days.

  `@variance-authority/sense` publishes `retriedIn`, a record's retried cases
  with every attempt, and `fileTimes`, each test file's recorded time, the one
  `recordedTimes` reads; `@variance-authority/sense/test-selection` publishes
  `pool`, the bounded worker pool the tab reads the share through.
- bf3106d: `variance view` shows what surrounded a run. A case's Time by line lists each line's load average, resident memory, free memory and nodes added; the Cases table adds the highest load and resident memory each case's lines ended at; and where the runs record beside the record names machines, the Test files table names the machine each file ran on and the Overview lists the machines with how many test files each ran. Where a runs record is there and names none at the record's commit, the Overview says why. `machinesBeside` is exported from `@variance-authority/sense`: the machine each test file ran on, as the runs beside a record name it at its commit, or why none is named.

### Patch Changes

- 151f428: `variance ask packages` and `docs_packages` take `--limit` and `--offset` (`limit` and `offset` over `serve` and MCP), and show 20 rows of each list when neither is said. A list cut short ends with how many rows it left and the offset of the next page, `1168 more not shown; --offset 20 shows the next 20.`; one offset skips the same number of rows at the top of every list. On a workspace of over a thousand packages the first answer was every row of every list. In every paged answer, `discover` and `covering` included, an offset past a list of one row says ``past the last of 1 row.``, not `1 rows`.
- 6c262c1: A name a file only binds is no longer reported as declared there. `symbol` and `uses` said "declared, not exported" of a name a file destructures out of a value, such as `const { A } = require('./a')`, and of one set to a whole module, `const a = require('./a')`. They now say "bound, not declared", after the files that declare the name and without counting among them, and when nothing else answers the name, the answer says that no file declares it and lists the files that bind it. A file that both binds a name and declares it, such as a type beside a destructured value, is answered at the declaration. The file set `symbol` gives to `intersection` no longer holds a file that only binds the name. `classify` names no such file as the one that declares it, whether or not the file exports the name. `symbol` and `uses` answer an exported name as exported, as before; one set to a whole required module has kind `binding`, where it had `const`.

  `variance index` rebuilds the source index once: its format version is 51, in which a top-level name set to a `require` of a constant specifier has kind `binding`.
- e9b069b: `ask classify` and `docs_classify` look up the files a request spells: a path
  from the workspace's root, and a file's name with its extension, each listed
  with what the file declares. A path that names nothing is read as the words in
  it, as before.
- fa600c4: Classification skips unused declaration word totals

  `ask classify` checks whether files have searchable declared names without
  constructing vocabulary totals that ranking does not use. Area scores,
  eligibility and ordering are unchanged.
- eccc809: Make `ask classify` read the published source snapshot for file-name matches,
  declarations and area ranking. Classification no longer lists live Git paths
  or rereads manifests for discarded metadata, and never refreshes the index.
  Run `variance index` explicitly when a new snapshot is needed.

  Mark identifiers whose snapshot lookup was unavailable as not looked up, rather
  than claiming they name nothing.
- 1a4b6d9: `commonDirectory` names the deepest directory that holds every one of a list of repository-relative paths, for callers that group files by folder.
- 7dd301a: The coverage page (`variance coverage --format html`) opens on what the change
  did since the base: the whole ratio before and after, each suite's ratio before
  and after with the regions that started and stopped running, the test files
  whose reach moved and the source files where regions started and stopped
  running. `coverageChange` in `@variance-authority/sense/test-selection` names
  that per file, in `files`, so each side sums what the suite's parts sum. What no suite loads
  is one line under it. Packages are ordered by regions not run, and the Kinds
  tables are folded. On a phone the page no longer scrolls sideways: tables become
  stacked rows, the header scrolls away, and no text is under 12 px.
- e73b27d: Sort matched declarations after exact name lookup to reduce the time spent ordering files in a large index.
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
- 0bdfc04: `ask symbol` and `ask search` read only the installed packages that can answer the question. The dependency catalogue now carries lookup tables for names, the words in names and docs, and purpose stems, so a question decodes the entries that hold what it asks rather than every entry. A package that ships no declarations is returned for a name only when it has a README to answer from, or when the question names the package. On Kibana, `ask symbol --name Button` went from 470 ms to 353 ms and `ask search --query recalculation` from 415 ms to 372 ms, with the same answers to the questions measured. The native lexicon question no longer returns a package that ships no declarations and has no readable README for a name it was not asked about; the CLI already left those out, so its output does not change. The catalogue format moves to version 4, and the next index rewrites it.
- 0254b81: A fetched mainline record is named only in its own commit's directory. The
  name beside those directories now means only a read a run handed this checkout.
  One walk in the native addon finds the kept records behind a commit, nearest
  first, and stops at the last of them, for the pick, the fetch, the history view
  and `ask symbol --line` alike, where two walks and two orders did before. A
  leftover name beside the directories no longer keeps its record from the prune.
- 822e144: Reuse export-file row grouping during native symbol and uses questions, avoiding repeated scans of unrelated exports when a name has many declarations.
- cb233df: The `variance` executable answers `ask symbol --name` and `ask uses --name` itself for a name files export and no entry publishes, where it started Node before: one export or several, an export passed on from another file, a renamed import, a type-only export, the members of a class, an export nothing imports, and a file imported by path that exports more than the name asked. Over 600 questions asked of a large monorepo (300 names, each asked of `symbol` and `uses`), it answers all 600 itself, where it answered 322. `ask uses --name Button` there takes 0.12 s, where handing it to Node took 0.34 s.

  Its answer is the one Node gave, but for an import by path that reaches no one declaration: one whose file exports no declaration of the name, and one the source index resolved to no file, as in a checkout whose packages are not installed. Both are listed apart, credited to no declaration, where Node credited the first to the first declaration it read and the second to the declaration its package name led to. `ask uses --file` on a file whose export the source index binds to no declaration says so and exits 2.

  `docs_symbol` and `docs_uses`, asked through `variance ask` or over MCP, answer from the same Rust code as the executable. They read the source index of the checkout they are asked about: a host that names no checkout, holds no snapshot, or has no source index is refused, where it got an answer read from the TypeScript the host held; on such a host, start the MCP server with a root and run `variance index` there. An answer the index cannot give says why, in the same words through either entry, and the executable never hands `symbol` or `uses` to Node for it: a store published for another checkout or that does not read, `GIT_DIR` or `GIT_WORK_TREE` set, a configuration that does not parse, and a checkout path that is not UTF-8 are refused with exit 2.
- 0133d43: Run source queries and index publication from the Rust `variance` executable. The npm install selects the executable for macOS arm64, Linux glibc arm64 or x64, and Windows x64.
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
- 58e354b: A recorded run exits sooner after its last test: the end-of-run fold of a run's crossings, the case lay and the coverage record's encode run in the native addon, on every core and off the JavaScript thread. The record they write is byte for byte the one written before. On this repository's 14,000-test suite, the run exits 1.4 s after Vitest's `Duration`, down from 7.4 s.
- eaeeb20: A region of a journey answer names the function the record says it is written
  in, not the smallest function on its first line: a branch of `submit` that
  begins on the line of a callback `submit` passes is `submit`'s, where it was the
  callback's. Each region of a record names the region that holds it, and
  its function is the nearest function up those owners. A record written before
  regions named their owners leaves the regions inside a function in none, and
  each module of a `testsRan` answer says in `ownersNamed` whether its record
  names them, so `docs_test_claims` says what a test passed by there is not
  known rather than that it passed by nothing. On such a record `pathsThrough`,
  `forksBetween` and a composition's `own` and `reached` show its functions with
  no inner regions. There a one-line guard and its function are both innermost
  on their line, so `passedAt` returns `unowned`, the region not entered, and
  `beside`, the function entered, when the test entered the function and not the
  guard: `ask grep --test` lists that line under "Not known". `resonance` refuses
  such a line when the cases of the guard and its function differ.
  `encodeAsSetExecutionIndex` takes those owners as its second argument.
  `pathsThrough`, `forksBetween`, `testsRan`, `docs_test_claims`, the `passedAt`
  of a story and `ask grep --test` read it.
- 785d38e: A worktree's fetch of the mainline's record keeps it in the primary checkout's
  cache, so every other checkout of the repository reads it, and removing the
  worktree keeps it. Each checkout reads the nearest kept record its `HEAD`
  contains, not the newest one on the machine, so a newer fetch elsewhere never
  hands it a record of commits it lacks; a directory or HTTP share keeps only
  the newest, and every checkout reads that. A worktree that cannot write there keeps
  it in its own and says why, and a record a run handed on stays in the checkout that
  received it.
- c92692b: The last line of a `variance ask` or `docs_` answer that was read without looking at the files now says what that means for the answer. It was "Snapshot <time>, not compared with the checkout: run `variance index` if files changed since." and is "Snapshot <time> may miss later changes: run `variance index`.", with the reason in parentheses where the files were to be looked at and could not be.
- 2305369: Map search candidate files before opening names

  Use `variance ask search --query "retry payment" --map root` to group every
  candidate file by code-map area and dependency layer. Follow emitted group
  drills through areas and packages to files, retaining near-match qualifications
  and unread frontiers. `--format json` includes the map as `candidateMap`.
  The optional view leaves default detailed search unchanged.
- 2b1f275: `ask symbol --name` lists at most `--limit` imports by path, 5 when not said, under each file they name and under each kind that reaches no declaration, where it listed every one. The rest are counted on one line that names the `ask uses --name <name>` question listing them, nearest to a file you name first, with `--file` and the declaring file where there is one. On a large monorepo, `ask symbol --name useKibana` answers in about 25 kB, where it took about 197 kB.
- 26eb811: `variance ask symbol` answers about a fifth sooner on a large workspace: a name's declarations are looked up without a map of every file's newest record, each file is joined to its parse by ids rather than by its spelled key, and the rows of the published-name table are matched by the name's id rather than by decoding each row's text. The answer is unchanged.
- e456cf2: `uses` and `discover --imports` follow a variable the file writes again. `let m = await import('./a')`, then `m = createStub()`, then `m.foo()` listed `foo` as read off `./a`, though `m` no longer held it, and `if (offline) m = await import('./b')` before `m.foo()` listed `foo` off `./b` alone, though `m` may still hold `./a`. A read off such a variable is now listed for each module a write that may reach the read put there, and for none after a write of something else on every path. A write in a branch, on the right of `&&`, `||` or `??`, in a `??=` or on its right, in an optional call's arguments, or inside a loop, a `switch`, a label or a `try`, which a jump or a throw may leave from anywhere, adds its module beside the one held before; a write inside a function may run at any time, so its module stays held from that write on; and a read inside a function, or a type query, reads each module the variable was given above it. The same holds for a variable a `require` loads.

  `variance index` rebuilds the source index once: its format version is 53, in which a read off a variable the file writes again carries the modules the writes that may reach it put there.
- 08b2485: `ask uses --name` answers one declaration of a name in full, the one most places import, among the published ones when any is, and names each other declaration a file exports on one line, with how many places import it, where it answered every one with its own imports. `--file` with the file one is declared in answers that one alone, as before. Declarations a file keeps to itself and members are still answered after the imports. On a large monorepo, `ask uses --name useKibana`, with 60 other declarations, answers in about 18 kB, where it took about 111 kB.
- 5919be7: `uses` and `discover --imports` list a name read off a module that CommonJS code loads with `require`. `const { A } = require('./a')`, renamed or not, `require('./a').A`, and `const a = require('./a')` with `a.A` read after it were no use of `A`, at the top level or in a function, so `uses` said that nothing imports a name whose only readers are such files. Each is now listed on the line that reads the name, as a read off an awaited `import()` is. A `typeof import()` cast written on a `require` no longer decides which module it reads: the `require` does. A `require` whose module goes on whole, held or in place, as in `module.exports = require('./a')`, is listed as passing the module on whole. A `require` of a computed specifier, and another object's `require`, still record no name.

  `variance index` rebuilds the source index once: its format version is 52, in which a request made with `require` carries the names read off it.

## 0.35.0

### Minor Changes

- 0fcfe8f: `variance ask classify --query <words>`, and `docs_classify` over MCP, say which words of a request are, whole, a package on the code map, an entrypoint or an exported name the workspace publishes, each with its package's area and dependency layer. A private package that publishes nothing is still named. The words that name nothing are listed on one line. Without a code map the answer names `variance index` and classifies nothing; a map folded from an earlier source index says so.

  `packageLayers` gives each package's `area`: the innermost area of the code map whose page lists it.
- 43a695d: `ask` brings the source index up to date and reads its records, rather than scanning the whole checkout before it answers. On a warm checkout, a question after a one-file edit reads that file again and nothing else. `--changed-file` still asks for a new generation now, and an empty list still keeps the one published, but a list no longer narrows the read: the index finds what moved from Git and reads those files again, listed or not.

  An MCP host's source tree is read the same way: the index is updated, then read, and a start point's names come from the parses it holds. Without `index` it now writes the checkout's own source index, and a tree whose index cannot be written is refused rather than answered from memory.

  `scanRelations` and its `ScanOptions` are removed from `@variance-authority/sense`, with the scan caches it took: `openSourceIndex`, `openParseCache`, `openRecordCache`, `memoryRecordCache` and their types. The update does not take the scanner's `tsconfig`, `conditionNames`, `largestFile`, `digests`, `parsed`, `indexed`, `stores` or `changed` options: it reads the tsconfig `variance.config.json` names, the default conditions and the files Git says moved. Read a checkout with `updateSourceIndex`, then `readPublishedSources`, and narrow its records to your directories with `sourcesWithin`. `readPublishedSources` now also returns `indexed`, each file's parse with the target of every request it makes.
- 8239881: `variance cargo` records a Cargo test suite by the functions each test ran

  It builds the tests once with rustc's `-C instrument-coverage`, in a `variance` directory under Cargo's target directory, runs each test alone, and writes the suite's record: one row per test target, such as a crate's unit tests or a file under `tests/`, one case per test by its libtest path; an `#[ignore]`d test is not run. A target with its own `main` (`harness = false`) runs once as `cargo test` runs it; it, or one with a test whose process or a process it started left no counters to read, is recorded incomplete, so any change selects it; the counters are written as they count, so a process that aborts or calls `_exit` is recorded. What runs as a crate compiles, a `const fn` or a `macro_rules!` macro, is charged to every test of each target that compiled its file. A change to a manifest, the lockfile, Cargo's configuration, the toolchain file, a build script, a file it names by `rerun-if-changed`, every file of its package when it names none, a file the source includes by `include_str!` or `include_bytes!`, or a path dependency under the repository root the workspace leaves out selects every target. A test that starts a workspace binary through `CARGO_BIN_EXE_*` is charged with what that process ran. A Cargo `runner` is not used. `variance select` and `variance covering` answer a Rust change from it. What follows `--` goes to `cargo test`, and a test filter, or a libtest flag after a second `--`, is refused; doctests are not run. The command exits `0` when every test passed and `101` otherwise.

  `@variance-authority/sense` exports `recordCargo`, and its native addon reads `.rs` files as modules whose regions are their functions, and reads the profiles with no `llvm-cov`.
- d8fc22e: `ask classify` ends with the source files the request names, each with up to eight functions and classes it declares, exported first, under a line saying they are the answer, or the answer to their own words when other words are left; an exported name is looked up for the files it names too; a word naming only tests or stories gives way to its declaring source file; under `--from` or `--to` only the files the start point reaches are named; a file with nothing to list gets a row saying why. The block reads the source index alone, so it holds in a checkout git cannot list. A word that names a file is no longer asked `orient --files`. `@variance-authority/sense` exports `declarationsOf`, what files declare read from the source index without a listing of the tree.
- 62c74b1: `variance ask classify` names a word shaped as an identifier — `ModuleLoader`, `child_process`, `utf8` — that is no package, entrypoint or published export by the lines `variance ask symbol --name` names as declaring it, as `declared lib/internal/modules/esm/loader.js:110`, and by the tracked file whose name before its first dot it is, as `file lib/child_process.js`. Ordinary source comes before tests, then the file more files import; three of each are shown and the rest counted, each in the package on the code map nearest above it, or in no package. A checkout with no manifest is no longer answered with the map alone. A plain lowercase word is never looked up so. The workspace tree gains `importers`, how many files import each of a list of paths, and `@variance-authority/sense` exports `filesNamed`, the tracked files named by a base name.
- 3f156b3: `ask classify` ranks its areas, and `ask containment` finds the trees holding source, in the addon: the files `HEAD` holds are listed and kept in Rust, and only the ten areas, or the trees, cross to JavaScript. `@variance-authority/sense` exports `classifiedAreas` and `pathKinds` in place of `trackedFiles`, which handed every tracked path to the caller: `pathKinds(packages, extensions)` reads a path's package, tree, and whether it is a test or source by one rule in the addon, `.of(files)` for a commit's files and `.sourceTrees(root)` for the trees `HEAD` holds source in. `packageOwner` and `isTestPath` read that same rule. When git cannot answer, the refusal names the command the addon ran and what git said, as `` `git ls-tree -r -z --name-only HEAD` said: fatal: … ``. `Tree` in `@variance-authority/mcp/tools` gains `walk`, the addon-held walk a question over every file it reached is handed.

  `rarity` and `saturation` are defined once, in the addon. The area ranking uses them there, and `@variance-authority/mcp`'s functions of those names call them through sense's new `rarityNative` and `saturationNative`.
- 70ef974: `discover --imports`, `--declares` and their `--except-` sets are answered by one pass over the source index's parses, on every core, rather than by building every file's names for JavaScript to filter. A file is turned into a row only when it matches. A `--declares` pattern is now read in the syntax of Rust's `regex` crate, which has no lookaround or backreferences; a pattern it cannot read is refused with its reason.

  An MCP host that hands `discover` the tree and the checkout now gets its name sets answered, and so do `variance serve` and the help server, which hand it the published index their generation was read off through `serve`'s new `sourceIndex` option; before, they were refused because no names were read with the tree. A tree read under some directories answers its name sets from its own files only.

  `namesFilterOf` is added to `@variance-authority/sense`, and `readSourceParses` with `IndexedParse` is removed. `@variance-authority/mcp` no longer exports `readIndexedNames`, `namesOf`, `DeclaredName`, `FileNames`, `ImportedName` or `SourceNames`, and a tool invocation carries `sourceIndex` — the index the tree was read from — in place of `names`, and a `Tree` read by `readTree` names that index as `index`. `@variance-authority/help` replaces `readGenerationNames` with `generationSourceIndex`, and `readNamedTree` no longer takes the question's input.
- cafa7c9: `variance ask not-run` names each check a Playwright test declared and an attempt passed without executing: `expected check <id> did not execute in case <name>`, with the file and line of the case and its project, so a test that passed without its check is told apart from one that checked. A test declares a check with the annotation `variance:check` and runs it as a step of the same title. The reporter records the checks each attempt entered and the scope the run was asked for — projects, `grep`, shard — and a run stopped before Playwright ended it names no check missing.
- 6309f47: `variance ask orient --files <file>` lists what each file declares at its top level, from the source index: the line, the kind, the name, and `exported` when an export of the file binds it. A class's, an interface's or a type's members follow it, one row per line that declares them. Members are read from JavaScript and TypeScript only, and a file in another language says so. A file shows at most 40 declaration and member rows, and one line counts the declarations and member lines it left out. A file the index holds without its declarations says so, rather than reading as one that declares nothing. The MCP `orient` tool gives the same answer, and `orientAround` in `@variance-authority/sense` returns the declarations beside the packages and external dependencies.
- 03a11a1: A path question walks the published source tree in the addon, and no file list crosses into JavaScript

  `ask discover`, `ask grep` and `ask search` with `--from` or `--to`, and the MCP `locate` start point, read the published source tree through `SourceTree`, a native handle the addon opens over the segment it writes. The walk, its distances and chains, the files a start point names and the unresolved files are answered there; JavaScript receives only what was reached. `openSourceTree` and `sourceTreeOf` are new in `@variance-authority/sense`.

  In `@variance-authority/mcp/tools`, a `Tree` no longer holds `files` as a set: it answers `size`, `has`, `files()` and `entries`, and `unknownFiles()` names its unresolved files. `decodeSourceTree`, `treeAtWorkspace` and `treeFromRelations` are gone: `publishedTreeOf(bytes, root, workspace)` opens published bytes, and `treeOf(records, root, workspace)` takes the workspace itself. The half-hop cost, `hopsFrom`, `hopsTo` and the `hops` field of a scope, is removed; nothing read it. Answers are unchanged.
- 3f156b3: Count private top-level declaration names in `ask classify` vocabulary lengths,
  including names unrelated to the request, so changing export visibility alone
  does not favor an area with the same declaration names.
- 82b3404: `variance select` charges a test that last ran at an earlier commit only what changed from that commit to the tree. A branch that merges the commit a test last ran at, after a later run on the branch, used to select that test for every file the merge brought in, and to charge a change the test had already run again when the branch edited the same file after the merge. A file the checkout holds exactly as the test ran it now charges nothing. Every change is read to one tree of the working state, written once per selection, and that tree now holds an edit of the same size made in the second the file was staged, which it used to take for the committed text. The tree's objects are written to a scratch store that goes when the selection ends, so a selection leaves nothing in `.git/objects`, while a blob a partial clone fetches for it stays, and when git cannot write the tree, the note quotes what git said, naming the path it stopped at.

  When a newer mainline snapshot drops a checkout's last run, which ran off its line, the record now names the snapshot's commit, where its rows were cut, in place of that run's, which none of them ran at; a test kept from an earlier run stands where that run left it.

  The checkout's read-out says a run was made with uncommitted edits without the id of the tree it named, which git cannot open.
- 2880c9a: `withTestSelection` takes `record: false` on Vitest: the run selects and places its files from the record as a recorded run would, and instruments, writes and lands nothing, so a second configuration, such as one that shares modules between files, runs the same selection without a second record of it. A file whose cases the selection cuts runs whole.
- d0864cd: The questions are published by the native addon, with no name or use passing through JavaScript

  `variance index` publishes the questions in one native call, `HelpReading.publish`. It joins each opening's names with the uses that reach them, reads every README a mention needs once and in parallel, and encodes the store from what it already holds. Before, the addon handed every use and every declaration over to JavaScript to be joined, and JavaScript handed the result back to be encoded. `HelpReading.usage`, `names` and `encode` are gone, along with the `HelpEncode` type; `PublishedName` and `ReachedDeclaration` stay in `@variance-authority/sense` as the shapes the walk hands to the join. The published store is byte-identical. The `reading the signatures and comments of the exported names` step is now part of `publishing the questions`.

  The walk with no index, `readHelp`, moves from `@variance-authority/package/help` to `@variance-authority/help` and runs the same native join, so the rule is written once. The addon encodes the walk's whole store in that call, imports past an entry and export list included, and a search is opened only from a store, so no second encoder remains in JavaScript. `assembleHelp`, `reachedFrom`, `passedOn`, `readMention` and `readmes` leave `@variance-authority/package/help`; a README mention is read by `readmeMention` in `@variance-authority/sense`.
- 434f09f: `unenteredSaid` says once what a file holds that no case entered: a region on several ranges is named once, the unwalked ones share one sentence by kind, and each hole keeps its own with the cases that stopped short of it. It replaces `unenteredSentence`, whose one region per sentence repeated a function on its opening and closing lines.

### Patch Changes

- 0707f13: A first `variance index` on a large checkout holds less memory at its peak. On macOS and Linux the native scanner allocates its small blocks with jemalloc, which gives back a page as soon as everything on it is freed, where the system allocator kept the pages the scan's first pass freed while the later passes allocated more. On generated monorepos of about 96,000 source files on macOS, peak resident memory fell from 4.4–4.6 GB to 2.3 GB and from 5.3 GB to 2.5 GB, and the index took no longer; Linux runs the same allocator and has not been measured yet. Windows is unchanged.
- 749c5b2: `variance ask classify` no longer discounts an area's words by its length. An area is long because it holds more files and names, so a source directory that declares many names and holds a request's rarest words now ranks above short test and fixture areas whose file names repeat its common words. On nodejs/node, `lib` ranks first for an ESM loader request and second for `child_process spawn exec`, where it ranked tenth and outside the ten shown.
- bc5b496: `variance ask discover`, `grep` and `intersection` take `--offset` (`offset` over `serve` and MCP). When an answer has more rows than its page, it ends with how many remain and the offset that shows the next page, ``2023 more not shown; `--offset` 50 shows the next 50.``, instead of pointing to a higher `--limit`, which showed the whole list again. A page that does not start at the first row says which rows it shows, `Rows 51–100 of 2073.`, and an offset past the last row says so. `ask grep --test` pages each suite's ran, not taken and written lines as one list. `ask stack` writes the same lines, so over `serve` and MCP it names `offset` rather than `--offset`. Questions whose answer holds several lists, such as `symbol`, `uses` and `search`, keep `--limit`.
- 0a67b22: Exclude binary payloads from `ask grep` and `ask discover --text` results, including matches collected before binary data is detected. Keep BOM-encoded text searchable and apply the same rule to files read from disk or Git objects.
- fcdde76: `ask classify` names the file that defines a declared word, not a file that only destructures it from another: `symbol` reports such a top-level name with kind `[binding]`, and classify's named-file block leaves those lines out. A word only bound, and defined nowhere, gets no declared file. A parse read back from a kept index no longer drops a JavaScript file that declares a top-level `let`, `var`, `using` or binding.
- 7d125e2: A doc comment's inline tag name — `code` in `{@code x}`, `link` in `{@link x}` — is no longer read as a word of the doc, so `variance ask search --query "code layers"` no longer answers with a Javadoc that only writes `{@code <layer>}`.
- d04b9c6: `filesNamed` refuses a base that holds a dot, as it refuses a slash or a glob character: no file's base holds one, so git is not asked for it.
- 41b43a5: The questions' store that a first `variance index --wait` writes is built with less memory held at once. The addon joins and encodes the published names a run of packages at a time and drops each run once it is written, where it joined every package's names before encoding any; it no longer copies each entry's list of published names, and it holds README mentions only for the names a README mentions. The store is written byte for byte as before. On generated monorepos on macOS the follow-up's live peak fell from about 1.2 GB to 0.9 GB and from about 2.2 GB to 1.85 GB, the first run's peak resident memory fell from about 1.8 GB to 1.5 GB on the one with 16,000 packages, and the index's wall time stayed within its run-to-run noise.
- 18c19db: Reduce cold code-map preparation time by carrying the index update's file inventory into the existing resolver and grouping wildcard candidates by their owning package. In a directory Git lists, the map now finds a package's `tsconfig.json` the way the index update does: a config Git ignores there no longer declares outputs or paths for the map.
- 81b3c56: A checkout whose path runs through a symbolic link, such as a macOS temporary directory under `/var`, now lands its imports on the same files as the canonical path does. The resolver follows links and answers with canonical paths, and those paths were compared with the path as the caller spelled it, so every import the resolver answered was recorded as resolving nowhere.
- 58234cd: Publishing the questions holds each search term once

  `variance index` publishes the questions' store with each search term's text held once and every row's terms as ids, cut and lowered a batch of rows at a time. Before, it held every row's terms and lowered doc as strings at once. On an M4 Max, a cold `variance index --wait` over the corpus `packages/sense/scripts/monorepo-corpus.mjs` generates with `--packages 16000 --files 4` peaks at 3.8 GB resident where it peaked at 4.5 GB, and with `--packages 1000 --files 94` at 4.0 GB where it peaked at 5.3 GB; the publish step took up to 0.3 s longer on the second. The store is byte-identical.
- 91b8ee1: Reduce dependency-lexicon preparation time by reading and parsing each installed declaration file once per refresh, where every entrypoint of an install used to read it again. One thread reads all of an install's importing manifests in turn and drops its readings when it moves on, so the extra memory is at most one install's declarations per thread. Digests use the same bytes that were parsed.
- 45c1ba6: The code map no longer walks the import graph once per package

  `variance index` now works out how much code each package pulls in with one pass over the import graph per 64 packages. Before, it walked the graph once for every package. It also used to scan every package edge for every area of the map; now each area reads only the edges that touch it. On a generated monorepo of 12,000 layered packages and 264,000 files, `writing the code map` drops from about 26 s to about 3 s. The map it writes is byte-identical, and Kibana and Firefox are unchanged.

## 0.34.0

### Minor Changes

- 16b1d59: A release that changes the source index's format can start from CI's index

  A share takes `sourceIndex`, off by default. When it is `true`, `variance share --suite` on a mainline also publishes the source index CI built, as the entry `source-index-v<format>` beside the record, each segment cut into pieces of 32 MiB that are the entry's images. The share stores an image once, so a commit sends only the pieces no commit before it sent: the segments its update wrote. The names of a segment's pieces are kept beside the index, so a commit hashes only the segments its update wrote too: on Firefox, a commit after the first carries its index in 3 ms rather than 0.8 s. No segment is too large to publish. An update over an index a release in another format wrote fetches that index as it starts, while it lists the checkout; the mainline's record never waits for it, and when another checkout's index of this release opens, the update starts from that one and drops the download without waiting for it, even when the share never answers. The update then reads only the files that differ from it. Every command that updates the index says on stderr when it starts that download, and why it placed none when the share holds no index in this format or it does not check out; `variance index` names the index it fetched. `updateSourceIndex` and `publishedSources` take a `fetch` callback for this, and the update's result has the fetched index as `fetched`. `carriedSourceIndex`, `placeSourceIndex`, `SOURCE_INDEX_PIECE`, `fetchedSourceIndexPath`, `processAlive`, `sourceIndexChain` and `sourceIndexWrittenIn` are exported; `fetch` is given a `signal` that aborts when another checkout's index fits. The index is about the size of the parsed checkout: on Firefox, about 200,000 files, it is about 2 GB, or 0.7 GB compressed.

  A `LineCell` says with `imagesShared` that an image stored for one line is there for every line, as the directory, HTTP and memory cells do; a mainline's commit is then kept without its images sent again.
- cf0c8e8: A page's story names the navigation that loaded each document after the first

  Where a page went to another document of the same origin, or reloaded itself, during a case, its story now says so on the step it happened during, before what the new document ran: `page navigated http://shop.test/checkout`, or `page reloaded http://reloading.test/` where the browser reports a reload. `navigationNote` in `@variance-authority/core/format` writes that note, for any runner that names a page's navigation. The address is the one the top document was loaded at, without its query or fragment. A navigation to another origin carries no tape across, so it is not named. A `PageStory` carries the address as `url`, and `reload` where the browser says so; a frame carries neither.
- 9ea65e9: `variance janus --since <ref> --file <path>... -- <command>` runs a command with each named file rolled back to its text at the ref, in place, so the old tests run on the new code with nothing checked out. Each file must exist in the checkout and at the ref: janus rolls back changes in existing files, and neither adds nor hides one. A run that never read a file it was served fails and names it.

### Patch Changes

- f6258f2: A configuration file is a file: an edit to a `package.json`, a lock file or a `tsconfig*.json` rebuilds no other file's record. Before, any byte in any of them rebuilt the whole index, so adding a `description` to one manifest cost what a cold scan does.

  A configuration edit reaches other files through the edits that come with it: a new `paths` entry or `exports` subpath arrives with the files refactored to import through it, a moved target is a moved file, a new workspace package is new files imported by edited files, and a dependency bump moves no answer in your workspace. Each of these lands on the answers a cold index gives. Editing a mapping alone, to redirect code nobody edited, is not followed until that code is edited.

  A `tsconfig` the scan cannot follow no longer makes every run cold whenever a file is added: it rebuilds nothing beyond its own record, and an import through a mapping it declared keeps its answer until the importing file is edited. The first update after upgrading reads every file once.
- a882c35: A checkout with no source index it can stand on — none yet, as in a fresh worktree, a damaged one, or one another release wrote — starts from another checkout's index of the same repository and reads only the files that differ from it, rather than reading every file. `variance index` names the index it started from, and the update's result carries it as `from`. A record from the other index stands only where nothing in it was parsed, or where the parse store holds the same parse of that blob. The other checkout may have parsed bytes it edited after git named them, so any other record is read again. With no index in any checkout, every file is read as before.
- 4dc1335: `variance index` keeps the tree `HEAD` names beside the index, by the tree id of
  every package in it. A run whose `HEAD` tree is unchanged reads no tree from
  git's object store. After a commit, a pull or a branch switch it compares each
  changed package's old tree with its new one in the object store and reads only
  the trees on the changed paths, and it reads a package whole only when git has
  pruned its old tree; the working tree is compared on every run, as
  before. The tree part of an unchanged run falls from about 80 ms to about 20 ms
  on Kibana, and from about 1.1 s to about 50 ms on Firefox; the run's wall time
  does not move on either, because the tree is read while the working tree is
  walked. A Watchman watch that ignores directories, such as `node_modules` or
  `dist`, now vouches for the held listing too, since what it ignores is out of
  the source:
  on Firefox, whose own watch ignores its build directories, an unchanged run
  falls from about 6.2 s to about 1.2 s.
  Under a watch, a branch switch, a reset or a commit compares only the files
  Watchman reports moved, and the kept listing answers for the rest: a switch one
  commit away and back takes the listing from about 0.66 s to about 0.23 s on
  Kibana, and from about 2.2 s to about 0.67 s on Firefox, where the run falls
  from about 5.9 s to about 4.4 s.
- 9b46668: Read the working inventory from Git's index instead of traversing HEAD's object trees. Reuse the loaded index to detect local changes, and retain Git's handling of filesystem monitors, untracked caches and sparse checkouts. Indexing no longer opens the object store or maintains a separate committed-tree cache just to list files.
- 9eed8c9: Each question `variance index` asks Watchman waits about a second at most, and
  the update lists with git when the watch has not answered by then. A watch still crawling a fresh
  worktree, or still catching up after a large branch switch, no longer holds the
  update: the clock is taken without a sync, and whether the watch has caught up
  is asked beside git's listing, so only a watch that has caught up gives the next
  update its clock. Under a crawling watch, Watchman's part of a fresh index falls
  from about 0.8 s to about 0.13 s on Kibana and from about 1.8 s to about 0.13 s
  on Firefox, the same as with no watch. A switch 200 commits away on Kibana
  falls from about 9.9 s to about 5.9 s for the run. A settled watch still
  vouches for an unchanged checkout with no git listing.
- b921267: Bound each indexed file’s alias dependencies to the TypeScript configuration its resolver selects. Large monorepos no longer multiply every import’s directory witnesses by unrelated configurations, preventing the resulting memory exhaustion with default settings. Scans, cold indexes and incremental updates share the same resolver-owned candidates; disabled TypeScript configuration contributes none.
- f1f2ba1: The source index is read by the native addon alone, and a row of it is decoded only when a caller asks for that row.

  Reading the index now needs the addon, as writing it already did: without it, a read fails and names why the addon did not load.

  A segment is checked whole when it is opened, so an index that read before may now be found damaged. On a workstation it is updated from the segments that read; in CI the step that publishes it runs again.
- 5aca4e9: The source index keeps each signature, doc and line once, however many declarations name it. A checkout that holds minified bundles, whose one line every declaration on it named, gets an index a fraction of the size: on Firefox a segment falls from about 2 GB to about 0.35 GB. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.

## 0.33.0

### Minor Changes

- 8d67263: A runner's seam can cut its selection to a ceiling of recorded test time, taking the changed files' own tests first and the importers in order only when a distance is asked. It only ever skips more, names what it left, and cuts nothing from a selection that declined to narrow. This repository's edit loop sets it; it is not yet offered to adopters.
- 90114df: A case times its statements under Vitest, Jest and Rstest: every line of the
  test its body ran keeps its time in microseconds on the real clock, with a
  loop's runs summed and hooks left out. `variance ask slowest-tests` prints the
  slowest of them under each case it lists, with its share of the case.
  `cadence: false` turns it off, and a record written before it reads every case
  as untimed.
- d1cd0c7: A selected Jest run transforms, before its workers start, the files the record
  says its selected tests load late: inside a case or a hook, after their first
  case began, as a `require` in a test body or SWC's `module.lazy` does. It runs
  them through the project's own transformer, in parallel across `maxWorkers`, so
  the case that requires one reads it from Jest's cache instead of transforming it
  on its own time. A file a test loads at import is left alone, and a run whose
  tests load nothing late starts no worker. A project that treats files as ES
  modules, an `.mjs` test, coverage over only the changed files, a run with no
  selection or no record, and a file the record does not name are transformed as
  Jest transforms them.
- ae9262c: `ask symbol --line <file>:<line>` ranks the declarations of a name by how closely the tests that entered each match the tests that ran the line. The ranking is overlap of recorded tests and does not establish which declaration the line called. Declarations entered by the same tests are marked tied. A line no recorded test ran, and a recording that cannot place the lines at the commit it ran at, say so and answer as without `--line`.
- 2dbcebe: A story recorded under a document says what each test line did to the page

  With `VARIANCE_AUTHORITY_STORY=1` and a `document`, as under jsdom, in the browser modes of Vitest and Rstest, or in the page a Playwright spec drives, the story watches the page and writes one note on each test line that changed it: `page +1 −0 nodes, 2 attributes, 0 text`, counted since the line opened. A line that changed nothing has no note, so a `findBy` or `waitFor` that passed on such a line waited on no change to the markup, unless it waited on a property such as an input's `value`. React commits stay with Eyes, which already writes each one under its step. A hook's line and the end of the test close the watch until the next test line, so what hooks and a testing library's cleanup change has no note. A run without a document, and any run that records no story, starts no watch. Under Playwright, a hook declared in a helper file closes the watch too, a fixture's teardown after `use` lands on the last line, and a document a statement loads is counted from the statement after it.
- 08f6331: `variance ask ran --story` shows what each function of a live execution was handed

  A server head started with `VARIANCE_AUTHORITY_STORY=1`, beside `VARIANCE_AUTHORITY_JOURNEYS` and a watcher, now tapes each execution it reports to the watcher and sends its story with the account: the functions entered in order, their branches, and `» handed name=value` for the arguments each was handed, spelled as a test story spells them. It shows arguments only, never a local or module variable. Two requests that run at once are taped apart, and a request whose promises run on after it settled is told again with only what it ran since. Without the variable nothing is taped and nothing changes.

  `variance ask ran --story` (`variance_ran` with `story: true`) prints those stories in place of each execution's regions, a step drawn as `variance story` draws it, with what the tape lost said above it. Asked of heads that told none, it says no head was started with `VARIANCE_AUTHORITY_STORY=1` and lists the regions as before.

  `variance ask` takes a true-or-false tool argument as a bare flag. The watcher keeps the first 8 stories a head sent of an execution, up to 1 MiB, as `stories` on that head, and counts the rest as `untold`. `@variance-authority/sense/story` exports the reading `variance story` draws a route by, so both draw a step the same way.
- f2ae917: A page that calls `reportPage` tells its story under Vantage when its build ran with `VARIANCE_AUTHORITY_STORY=1`: the Vite plugin and the webpack and Rspack rule read the variable as they are made and serve the collector with the page's tape and a teller beside it. Each load, click or submit is told once the page runs nothing more for it, at the next click, or as the page leaves, and told again with what it ran since if it runs on before the next click, so `variance ask ran --story` prints a `head page` with the functions it entered, what each was handed, its `console` lines and the notes a browser test's story carries. A story told as a click or leaving ends it holds what a beacon carries, about 32 KiB, and counts the rest. The requests it sent are not in it. Without the variable the collector is served as before.

  The probes loader then answers the collector later, so `ProbesLoaderContext` requires `async`, which webpack and Rspack provide; a context built by hand adds it. The Vite plugin's `load` may return a promise, which Vite awaits.
- 615030d: `select --ran-at` runs a test a change the mainline landed and took back reaches

  A pull request's check ran on its head merged with the mainline of its day, which may have held a change the mainline landed after the fork. When the mainline then reverted a change, in whole or in part, the net diff from the fork no longer showed it, so a test both the pull request and that change reached was skipped as one only the pull request reached. The mainline's side now also reads every file two or more of its commits since the fork changed as it stood after each of those commits, by its lines or, for an install file, by its packages.

  `firstParentChangesBetween(root, from, to)` lists what each commit on `to`'s first-parent line that `from` does not hold changed.
- 6fcac83: `variance coverage --session <name>=<path>` sets V8 coverage you exported from your own browser or Node run beside the record, function by function, and lists the functions a session ran that no recorded case entered. `--served <dir>` places a page's scripts.
- a51c08d: `variance carry restore --transform jest [--shard <k>/<n>]` also names Jest's transform cache for each declared suite whose project resolves `jest-config`: `transform-<suite>-path` is Jest's default `cacheDirectory`, and the key holds the suite, the shard and the ISO week, so a new week starts from an empty cache. A restore without `--transform` prints what it did before. `Variance-Authority/action/jest-cache` is that restore as one step before a shard's tests, and the cache action saves it on the week's first green run of that shard.
- 5147428: A story run keeps each change a test line made to the page as one line of text: the node added, removed or changed, with its role, id and name, the component that rendered it and the React commit that wrote it. `variance story --page <text>` answers when something appeared or went with one row per change that holds the text, however large the page, and `--compare` sets apart a change that lands at another commit on the failing runs. What a field holds is never written.
- 5425c82: A story recorded in a Chromium page says what the browser painted, held and moved

  With `VARIANCE_AUTHORITY_STORY=1`, a page Chromium runs, under Playwright, Storybook or the browser modes of Vitest and Rstest, notes what the browser reported of its frames after the step it followed: `first paint`, `largest paint: h1.title`, `held a frame (121 ms)` for a frame a script held past 50 ms, and `layout moved 0.25`. Each is placed by the time the browser gives it, after the step running then; only a report delivered after that line's story was already read is told on the next line. A browser that reports some of these types but not others names the rest once, as `unseen here: long-animation-frame`. The notes are for reading: `variance story --compare` leaves them out, since their timings and place change from run to run.
- f48cf4c: `variance story --name` explains a test no story was recorded for from the
  record every run keeps: each line of its body in the order first reached, with
  its source, its time and its share of the test, and the functions it was the
  first to run, grouped by package, a hook's apart. It says when the test file
  changed since the record was written. A test with a story recorded still
  prints the story, as does an ask that names a `--project`.

  `ask slowest-tests` gives a statement's share of its case as `variance story`
  does, from the statement's microseconds, and prints its time to the nearest
  millisecond.
- 9d0c27e: `variance select --format explain` prints the selection by import hops, nearest first: each hop count's test files, their recorded seconds, the trail from the changed file to each, and the `--at-distance` command that runs that block; beside a leg, the hops it left are laid out too, marked as left. A selection that runs the whole suite says why, naming the `before` entry a changed file matched, and counts the suite, saying how many of its test files the record holds no time for. A changed file nothing reaches is named, with where to declare it: `/// <depends>` or `before`. `recordedTimes` now lists the test files it holds no time for as `untimed`.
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
- 80bea52: The edit loop's budget takes a changed file's own tests first, and a test is now a file's own only when it enters it: a test that imports the file beside another module that imports it too is ranked as an importer. `TestDistance` names the changed files a test enters as `enters`, and `select --json` carries it.
- a6b7aea: The record keeps how each attempt of a retried case ended. A runner that retries a failing case reports the last attempt, so a case that failed and then passed read as a pass. A recorded run under Vitest, Jest, Rstest or Playwright now writes one row per attempt of every case its runner reported more than one attempt of: how the attempt ended, in the runner's own word, and where the runner says them how long it ran and, for one that did not pass, the failure's message and its frame inside the checkout. Vitest 4.1 and Playwright say all of it; Jest and Rstest time no single attempt, and Jest names what an earlier attempt failed with only under `logErrorsBeforeRetry`. A case that ran once adds nothing, and its `stopped`, duration and limit are unchanged.

  `variance ask retried-tests` (`docs_retried_tests`) lists the cases whose attempts ended differently in the recorded run, each with its attempts and its limit, under the record's origin, commit and age. A record whose run kept no attempts says that they were not kept, not that no case was retried.

  A build older than this one refuses a record that holds the new `cases.attempts` section, as it refuses any section it does not know. No selection reads the section.
- cd199ee: Rstest leaves out the test files a change did not reach

  `withTestSelection` from `@variance-authority/sense/rstest` now reads `VARIANCE_AUTHORITY_SINCE` and `VARIANCE_AUTHORITY_AT_DISTANCE` as the Vitest and Jest wraps do: the files the selection skips join the project's `exclude` before Rstest plans its entries, stderr says `selected N of M`, and a selection that keeps no file runs none and passes. `VARIANCE_AUTHORITY_GRAIN=case` fails the run, since Rstest runs a kept file whole.
- be24c9e: `ask symbol` reads who imports a name once for all the files that declare it
  and that no entry publishes, default exports included, rather than once per
  declaration, with the same answer.

  `importersOf` in `@variance-authority/sense` now takes groups of
  `{ file, name }` pairs in place of files and one name, and follows each group
  as one question: its `uses` and `through` are in `groups`, one entry per group
  in the order asked, where they were at the top of the answer. A caller that
  passed `(root, files, name)` passes `(root, [files.map((file) => ({ file, name }))])`
  and reads `groups[0]`.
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

- 8c0e649: `variance index` reads a `tsconfig`'s `extends` base whatever it is named and wherever it lies — `./generated/tspaths.json`, a package config such as `@tsconfig/node22` under `node_modules` — and uses the `paths` it declares. Adding or removing an unrelated file no longer re-resolves every stored record in such a repository, so a branch switch rebuilds only the records the change can reach. A base that is not there yet — a `.nuxt/tsconfig.json` a build generates, a package not installed — declares nothing until it arrives. Editing a base, generating one or a reinstall that changes one still re-resolves every record. Only a configuration that is not JSON, or a base the resolver cannot answer, leaves the aliases unknown.
- 13ce34a: A cold index encodes its segment once, with its listing, rather than encoding it and then carrying the listing into a copy. A listing carried into a segment keeps the segment's column order, so the same segment carried twice is the same bytes. The listing names the symlinked directories it could not hash in code-unit order, so two listings of the same tree write the same bytes.
- adb1fc8: A source index segment holding a flag byte other than 0 or 1, or a symbol reach the format does not know, is now refused by the native reader as the TypeScript reader refuses it, so a damaged index is rebuilt instead of read with its dependencies silently dropped.
- 792fd53: `variance select --local`, and `VARIANCE_AUTHORITY_LOCAL=1` at a runner's seam,
  no longer run every test file, or every test file in a package, when the record
  cannot narrow. They run only the test files that import a changed file, by the
  source index, and name the doubt on the first line; a changed file the index
  does not hold, such as a lockfile, selects none and is named. A test file the runner
  finds that neither the index nor the record holds does not run; `--format json`
  names the files that run under `only`. With no diff from
  any base, `--local` exits non-zero. A change to a file the suite declares in
  `before` runs the whole suite. Without `--local`, every doubt still runs every
  test file.
- c30c345: `variance ask symbol` lists the members of an interface or class by looking its
  one file up in each layer of the source index, where it merged every file record
  of the index first, and looks up the files a member's uses may sit in the same
  way. Finding a member's declarations, and the extensions beside them, still
  merges the index. On a workspace of 107,000 files, the ten member lookups of
  `ask symbol --name mount --just-answer` took about 75 ms and now take under
  1 ms. No answer changes.
- 3728688: A recorded test file starts faster. An instrumented module no longer carries
  its own copy of the probe: the header asks the recording for the probes of its
  row on the first call, so a fresh realm compiles and warms one probe for all of
  its modules, and each module's header shrinks from 618 bytes to 278.
- dde7805: `variance ask search` and `ask symbol` now find a declaration by its name, or
  by the words of its doc comment, without reading every file. The source index
  now stores each declaration's name and the words of its doc comment. On Kibana,
  `ask search --query mount` drops from 2.4 s to 1.1 s, the declarations it finds
  from 1.8 s to 0.14 s of it. The larger index costs every question about 14 ms
  more to open on Kibana, so `ask symbol` on a name with many declarations, which
  opens it once per declaration, is about 10% slower.

  A doc comment now matches even when its file has been deleted since the last
  `variance index`. An index written by an earlier version is built again on
  first use.
- 90503d7: A relative import is resolved from git's listing, and a failed tsconfig no longer drops imports

  A cold index resolves a relative import, such as `./button` or `../util.js`, by looking up its candidates in the listing the walk already holds, in the order the module resolver tries them. The resolver now runs only for what the listing cannot settle: built output, a directory with a `package.json`, a symbolic link, or a request no listed file answers. Files that share a directory and a governing `tsconfig.json` share their answers, so a request is resolved once per directory.

  A `tsconfig.json` that failed to load, for example one that extends a package not yet installed, made every relative import in the files it governed resolve to nothing. Those files now resolve with no tsconfig: their relative imports are found, though the failed file's `paths` still are not, and a tsconfig further up is not read in its place. On a large monorepo, tens of thousands of imports came back.
- 50ff742: A Rust file is read with less work per node: the reader looks a node's kind up by its id, walks children with cursors it reuses, finds paths in one pass over one cursor, and converts spans to UTF-16 once per file. What the index records is unchanged.
- 4dca025: An index or an update opens git's object store once, when the files its scans
  have read reach 3,000, and every later file it reads comes from the store. It
  used to open the store again for every wave of 160 files or more, about 15 ms
  each time on Kibana, and read every smaller wave from disk.
- a4007df: A cold index of a large tree holds about 2.4 GB less while it encodes, and encodes faster. The text heap that signatures, docs and line texts are written into is kept in the parts its runs wrote and copied once, into the segment, instead of being joined into one buffer and copied again. Each part is freed as soon as it is copied, so the segment and its columns are never both held whole. The bytes written are unchanged. The whole run's peak is now set by the steps after the write, so it drops by less.
- ecb67d4: A Python, Rust, Swift, Java or Kotlin file the reader has something to say about is named once in its record's reason, as `<file> — <reason>`, rather than twice. The parse, which every file holding the same bytes shares, now names none of them, so two byte-identical files no longer report each other's path, and indexing the same tree twice writes the same index. An index written by an earlier version is read afresh rather than reused, so the reasons it stored are replaced too.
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
- b1c0730: A branch switch builds the indexes imports resolve through — the Rust module
  tree and crates, the Java and Kotlin source roots, and the Python and Swift
  indexes — at the same time, and the Rust and JVM ones on every core, with the
  same answers. On a large Rust and Java checkout the walk of a switch takes
  about 40% of the time it did. With `VARIANCE_AUTHORITY_INDEX_STAGES=1` set,
  the walk's line now ends with `wall: index`, the time spent building those
  indexes, which no stage named before.
- 2d3d067: A warm `variance index` stays native when a change reaches a stylesheet, Python, Rust, Swift, Java or Kotlin file

  The addon's warm update used to hand the whole update back to the slower JavaScript path whenever a changed file was not JavaScript or TypeScript. It now reads those files and resolves their imports itself, and the index it publishes is the same, record for record, as the one the JavaScript update writes.

  `variance index` now builds every index in the addon, cold or warm. The JavaScript path that took over when the addon declined is gone. A damaged index, or one written by another version, is rebuilt from scratch. A directory git does not track is indexed from a walk of the disk, and each update reads all its files again, as before. The parses an update reads are kept for the next checkout as they are read, not encoded a second time after the save.

  `scanRelations` now reads and resolves every language in the addon as well, so a scan and an update give one answer from one implementation. Where the two used to differ, the addon's answer is kept: a Python import that only guessed at a file and missed is no longer reported as unresolved, and a request that reaches more than one file records an edge to each.

  A cold `variance index` takes about half the time it did on a large TypeScript monorepo: parsing and resolving use every core, a file's existence is answered from git's listing where git lists it, and from one read of each other directory, and a `tsconfig` that fails to load is read once rather than once per file.
- 62ceab9: `variance index` resolves the files it has read while it reads the rest

  The walk that builds the source index read and parsed every file of a wave before it resolved any of their imports, so a cold index waited for the whole read and then for the whole resolution. It now reads a wave in slices and resolves each slice while it reads the next. The index it publishes is unchanged, byte for byte. On Kibana, a cold `variance index` (115k files) is about a second sooner, 9.1 s against 10.2 s at the median of eight interleaved runs, with the same peak memory.
- 5e7c162: With `VARIANCE_AUTHORITY_INDEX_STAGES=1` set, a native index run writes one
  line per stage to stderr — listing, open, walk, records, encode and write — each
  with its wall time and the process's peak resident memory. The walk's line adds
  the thread time spent reading, parsing and resolving, summed over every core.
  The listing's line names each of its parts that ran, in a fixed order — head,
  held, tree, worktree, compare, overlay, hash-object, merge, seeds and assemble,
  and ls-tree or git status when git does the work — each with its wall time.
  Unset, nothing is timed or printed.
- 0b1fd87: Opening the source index no longer hashes every segment: a segment is checked
  against the length its manifest names, and the digest is computed once, when it
  is written. On Kibana an open falls from 79 ms to 24; a question that
  refreshes the index pays about 14 ms of that back in syncs. The writer now
  syncs each segment, the segments' directory and the manifest to disk before the
  rename that publishes them, so a power loss cannot leave a manifest naming bytes
  the disk did not keep.
  A segment of the right length whose bytes were damaged is refused with an error
  naming the index, never a crash of the process, and the next update rebuilds it.
- 4417f78: `variance index` says when it kept the code map and the questions because the index and the manifests did not move, as it already did for the journeys and the dependency lexicon: `questions: kept at <time>, because …`. Each keep is checked before the read it would spare: the code map against the index's manifest alone, before any segment of the index is read, and the questions against the head of the store they were published to, before the store is opened. `publishWorkspaceFromIndex` returns `{ generation, kept }`, where it returned the generation. A store whose file is not the length its head declares, such as one cut short, is published again rather than kept. `publishedHead` takes the checkout's root before the index, and answers only for a store that root published and whose file is whole. An opened segment says the length its header declares.
- b457dec: A cold scan reads and parses each TypeScript configuration once. The native scan read a configuration again for every package that extends it and for every setting asked of it, so a monorepo whose packages share one base paid for the base thousands of times. On Kibana (about 107,000 files, 1,529 configurations) the scan's own reader made 20,755 reads and now makes 1,529; a cold `variance index` spends about 5 s less CPU and its `reading every file` step is about 1.4 s shorter. The index holds the same rows.
- b8eb2c1: The READMEs and the `variance-authority` skill say that the source index does
  not yet read framework file formats or bundler-only aliases: Vue and Svelte
  single-file components are not indexed, the files an Angular component names in
  `templateUrl` and `styleUrls` are not linked to it, and an import alias declared
  only in a bundler's configuration does not resolve, where one declared as
  `paths` in a `tsconfig` does.
- 3c762cf: `ask grep` and `ask discover` search their files at the read width, not on every core

  The search behind `ask grep --from/--to` and `ask discover` opened its files on every core of the machine. Opening a file costs the kernel more the more threads open files at once, so it now opens them with the same few threads `variance index` reads with. The answer is unchanged, line for line. On Kibana, a search over the 14,686 files one start point reaches spends about a third of the kernel time it did.
- 55522fa: `ask grep` reads tracked, unchanged files from git's object store

  `ask grep`, `docs_grep` and `ask discover --text` opened every file a start point reaches. A search over three thousand files or more now reads each tracked file that git's index holds as unchanged straight out of the object store, in the addon's own process, and opens only the rest. The answer is unchanged, line for line. On Kibana, a search over `x-pack`'s 94,000 files takes about 220 ms where it took about 990, and `rg` over the same folder takes about 1,030; over `src`'s 38,000 files it takes about 100 ms where it took 350. A smaller search is the one it was.

  A repository whose blobs may not be the bytes on disk is searched from disk whole: one with a replace ref, a clean, smudge or process filter other than git-lfs's, a `working-tree-encoding` in any attributes file, tracked or not, an untracked attributes file naming `ident`, an object format other than SHA-1, or more than fifty packs and no multi-pack index. A file whose checkout git rewrote to another length, by line endings or `ident`, is opened, and so is a file holding `$Id` where an attributes file names `ident`. A file an encoding or filter rewrote at its length, before that attribute was removed, is searched as its blob: `git status` calls it unchanged too, until it is checked out again.

  The scan reads committed blobs through the same in-process reader and starts no `git cat-file` process. In a repository with a replace ref, it parsed the replacement's bytes for a file whose checkout was the original; it now parses the file on disk.
- ed7665f: `variance ask symbol` and `ask uses` find the files importing a name from the
  imports `variance index` recorded backwards, by the file they import, rather
  than by reading every file's imports on every step of the walk; indexing takes
  as long as before. An index written by an earlier version is built again on
  first use.
- 9458c77: A Java, Kotlin or Python import is resolved against only the source roots that hold its top-level name, in the same order as before. On a cold index of Firefox, resolve takes about a fifth of the thread time it did, with the same answers.
- d1cd471: One question opens the source index once. `variance ask symbol` and `variance
  ask search` about a name declared in many files read, checked and opened every
  segment of the index again for each declaration they followed; they now do so
  once per answer, however many readers the answer asks. On Kibana, `ask symbol
  --name mount` drops from 5.3 s to 2.9 s, `ask search --query mount` from 1.1 s
  to 0.56 s, and `docs_symbol` to a warm help server from 4.1 s to 2.0 s.
- 11d8458: The sense addon now lays a run's case readings over the record in one native call, and the JavaScript lay is gone. On TanStack Query's suite, the lay took about 1.5 s of the main process's time and now takes about 130 ms. A machine without the addon now gets an error naming why the addon is missing, where before it fell back to the slower JavaScript lay.
- 2cd359b: The listing of every tracked path compares the working tree in-process instead of asking `git status`. It reads HEAD's tree from the object store and compares the index with HEAD and with the disk, then walks the untracked files on four threads under the repository's ignore rules. On Kibana (about 135,000 paths) the listing takes about 0.6 s where it took about 1.05 s. The answer is the one `status` gave. A repository that uses `core.fsmonitor` or a sparse index, holds a submodule or a skip-worktree path under the root, as a sparse checkout does, or is not SHA-1 is still asked through `git status`, and so is an index holding git's untracked cache, which `status` reads faster than a fresh walk; `feature.manyFiles` turns that cache on, so most large repositories that set it keep `git status`.
- 3c350c9: The case index a run lays into its record is folded by the native addon: the
  addon reads the run's case journals, joins a case written twice, and lays each
  case's regions, lines, statement times, durations and limits in one pass. On a
  4,500-case Vitest run the fold falls from about 300 ms to 140, so the process
  exits that much sooner after the run summary. The JavaScript fold is gone:
  without the addon, recording a run's cases throws and names why the addon is
  absent.
- 9e1857d: A run's case index is laid over the record's by the native addon: the addon
  replaces the files the run finished, retires the ones the checkout lost, lands
  every other case on the regions an edit left alone, and lays what the run
  replaced over what earlier runs at the commit retired. A module's text is read
  only when a held case lands through it. On a 4,500-case Vitest run the process
  exits about 200 ms sooner after the run summary, about 780 ms where it took
  about 1,000. The JavaScript layering is gone: without the addon, recording a
  run throws and names why the addon is absent.

## 0.32.1

### Patch Changes

- 12f59a7: A record keeps a case's newest reading as what it read otherwise than the record's case index holds the case, as it already keeps each earlier reading against the newest, rather than as every region it crossed. A test file that did not finish, laid over the case's earlier crossings, now costs the regions it did not cross instead of its whole reading. A reading the index holds as it ran still costs its count alone, and one whose difference would cost more than its regions keeps its regions. Combining shards lays a newest reading again over the combined index where that index holds the case's regions otherwise than the shard's did, so it reads back intact. Two regions a case crossed under the same name, path and lines, such as a callback's entry and its body, now both read back from an earlier reading.

  Upgrade every checkout that reads a record together with the CI that writes it: 0.32.0 reads a newest reading kept as a difference as the regions the index holds.

## 0.32.0

### Minor Changes

- 28723fc: A page used by hand reports what it ran. `reportPage(address)` from the new
  `@variance-authority/sense/page` entry sends a probed page's executed regions to
  the watcher `variance watch` started, as a head called `page`. Each load, click
  and submit is one execution, and a server whose handler runs inside
  `collectJourneys().enter` reports under the same one, so `variance ask ran`
  lists a click with the page and the server together. Given no address, or one
  that is not `http` on this machine, it installs nothing.

  A page a test drives stays the test's: the Playwright recording claims each
  page before it loads, `drainExecution` claims the page it drains, and a driver
  of your own installs `claimPageSource()` from `@variance-authority/sense/journal`.
- f621404: A push to a mainline can publish its merge queue's record of the same commit as soon as it lands. `variance share --publish --from-queue <artifact pattern>` finds the latest green `merge_group` run of the running workflow that tested `HEAD`, downloads its matching artifacts, folds them over the mainline's record and publishes the result marked partial. The whole run's publish at the same commit replaces a partial entry, and a partial publish keeps a whole one, saying so. A checkout that read a partial record asks the line again, and moves its own record onto the whole one when it lands.
- 6ad2a9a: A merge queue's group of one now skips what its pull request already ran. `variance select --ran-at` skips every test file when HEAD's clean tree is the tree the tested commit ran, where it used to decline a pull request already up to date with the mainline. `variance shards --ran-at` counts shards from the same selection, and the runner seam reads `VARIANCE_AUTHORITY_RAN_AT` beside `VARIANCE_AUTHORITY_SINCE`.
- 8bf0826: An application whose framework owns the request can be watched without wrapping a handler. A head handed the application's tracing as `trace` (`sentry(Sentry)` or `openTelemetry(api)`) and started with a watcher's address reports each traced flow to the watcher under its trace id, so `variance ask ran` lists it with no `enter` call. The listing is one execution per trace: where a browser SDK propagates its trace, that is one per page view. An id `enter` named still outranks the trace, and a head handed `trace` with neither a watcher's address nor a parts target still refuses to start.
- 12e277d: `variance ask ran --at <address>` and the MCP tool `variance_ran` list what an application used by hand ran: one execution per request no test drove, each with the regions it ran as `file:line name`.

  An application reports when its build places the probes, its request handler runs inside `collectJourneys().enter`, and it is started with `VARIANCE_AUTHORITY_JOURNEYS=1` and the watcher's address in `VARIANCE_AUTHORITY_VANTAGE`. A head given an address that is not an http address on this machine refuses to start; an empty address is read as none. `--name` and `--limit` narrow the listing, and `variance ask self` counts the executions a watcher holds.

  A question only a watcher answers (`self`, `run-signals`, `test-signals`, `waiting`, `ran`) no longer reads `variance.config.json`, so it can be asked where no visual suite was configured.

### Patch Changes

- e57fdfb: A record keeps its cases' earlier readings as bytes rather than JSON: each module, name and path is written once per case, every number as a varint, each case id and test file path as what it shares with the one before it, and each inputs digest as its bytes. A record an earlier build wrote reads as holding no earlier readings, and the next run writes them again.
- 7ba42c2: A case's readings now hold the regions its index names by the first set in the pool. A natively folded index can give id 0 to a set that holds cases, and those regions were dropped, so a rerun that read alike was stored in full and the record outgrew GitHub's 100 MB limit.
- 9a011de: A checkout repinned to a newer mainline record keeps each test where that record's runs say it stands, rather than at the record's commit, so a record that did not run every test there can be laid without losing what changed since a test last ran.

## 0.31.0

### Minor Changes

- b795b34: `VARIANCE_AUTHORITY_LOCAL=1` asks the runner integrations for `variance select --local`; any value other than `1` or `0` fails the run. The `selected none of M, so none of them runs` headline now says whether the change reached none of them, or how many test files a leg or `--local` left for a later run.

### Patch Changes

- c23010f: A module that loads through a function Node's `createRequire(import.meta.url)` made has that load read whatever the function is called: bound to a `const` of any name, or called where it is made. A literal specifier is an edge, so `ask discover` and test selection reach the loaded file, and a computed one is counted as a `require()` this cannot read. A function made for another file resolves from a place this cannot name, so its loads are counted the same way, even when it is named `require`.
- 9d7fd93: `variance select --since <mainline> --ran-at <commit>` selects a merge queue's group of one by what both sides of its merge reach: a test file only the pull request's change or only the mainline's change reaches is skipped and named with the side that ran it, a lockfile change on either side runs what it reaches, and anything but a HEAD whose tree is that clean merge, by a merge commit or a squash, from one merge base and with a clean working tree, selects as without `--ran-at`, with a note saying why. A side reaches a test through the record's lines and through HEAD's imports; a side that changes a file the record holds nothing about or cannot place, reaches a file whose imports HEAD's graph cannot all read, or changes a file the merge holds under another path, selects as without `--ran-at`, as does a run whose source index cannot be brought up to HEAD. When the selection without it reads no record or already runs every test file, a note says `--ran-at` did nothing. `readByInstall` from `@variance-authority/sense/test-selection` says whether a path is a lockfile or a manifest.
- e752445: A Vitest or Jest shard of a selected run that was handed a record, by `carry receive` or `carry take --as-base`, now records the test files it ran and nothing else, as a shard of a whole run does: it lays no base under its run, selects from the record it was handed, and a shard that runs no file leaves no record. A selected shard handed none records over the record its checkout holds, as before, and records for itself rather than for the share. A handed shard that runs in passes, such as near tests and then far ones, selects and places each pass from the record it was handed, beneath what its earlier passes ran, so a later pass neither re-runs nor skips what the first one decided. A run is a shard by the runner's resolved `shard`, whether `--shard` or the runner's API, such as `startVitest` or Jest's `runCLI`, set it. A later pass runs only the files the record placed in its range: a test new since the recording, and every file of a selection that declined to narrow, runs in the first pass alone, so no file runs in two passes or lands in two shards. A seam reads that set from the new `only` field of `SuiteSelection`, which `kept` honours. `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE` names the hops of every pass a shard runs, such as `0-`: each pass then places the files of all of them as one and runs its own of that shard's part, so its passes together take the part the plan priced rather than the heaviest part of each pass. Unset, a pass is placed alone. A seam reads that placement from the new `placing` field of `SuiteSelection` through `placed`, and `selectSuite` takes it as `placeAtDistance`. `variance share` folds the parts over that record, and a test file or case no shard ran keeps the row it had. Before, a selected shard laid its run over the base it was seeded with, so two shards each carried the other's base rows and the fold refused them.

  `variance carry take <dir> --as-base` lays a pull request's last push where `carry receive` laid the mainline's read, for a shard: it selects from the record the plan counted, and its own record still holds only what it runs. It refuses to run before `carry receive`. `carry take <dir>` without it now re-bases each record it takes on a mainline published since the push, as reading it would, and writes those bytes back to `<dir>`, so a shard that takes the same directory reads the record the plan priced.

  An upgrader whose shards carry a pull request's last push adds `--as-base` to the shards' `carry take`. A run that is not sharded records as before, and a `share` that folds shards reads the new records as it reads a whole run's.

## 0.30.0

### Minor Changes

- fd43167: `variance coverage --packages` gives each package one row of coverage over its own regions, parted into what its own tests ran within one import hop, what only its own tests further away ran, what only other packages' tests ran, and what nothing ran, with a column per kind of suite of what its own tests ran, an `all` row over every package, and a line counting the regions that ran before reach, which are in the coverage and in no part. A package's coverage no longer counts its test files as its code. `coverageByOwner` takes the walked hops and counts `kinds` and `near` per file over the file's own package's tests, and `kinds` is absent when a counted suite has no kind; `withoutTests` leaves out the modules a suite runs as tests.

### Patch Changes

- 4c3d5a5: A `/// <depends path>` now selects its declarer for a change to anything the named file loads, at any depth, however the record answers that change. A test that runs a program in another process declares the program's entry, and a change inside the program selects it.
- def2003: A source index read while other processes write it is no longer reported as damaged. A reader that finds a segment missing follows the manifest the writer left; when writers keep moving it, the reader answers from the older whole generation it read instead of rebuilding. Only a segment missing under a manifest that stayed put counts as damage.
- 6382f07: An index of a directory or a worktree no longer parses again the modules another root in the same cache has already read. The cache keeps one parse store, keyed by a module's bytes and how they are read, that every root reads before it parses, and the cache prune reclaims the parses no root names.
- d3f353a: A parse of a tracked file enters the shared parse store only when the bytes it was made from are the blob git named for that file. A checkout whose file differs from its blob without git saying so — edited under `git update-index --assume-unchanged` or `--skip-worktree`, or changed after the listing was read — keeps that parse in its own index, so another checkout of the same blob no longer takes imports the blob does not have. A blob one checkout read as other bytes at any of its paths is not offered from that checkout at all, and a module read with `packs: false` is not offered. Parses read off disk whose bytes are the blob are still shared.

  A worktree's source index is built from nothing instead of from a copy of its primary checkout's index, which carried records of bytes that were not the blob into a clean worktree. Its first update reads every file and still parses none the primary checkout's update put in the parse store. `updateSourceIndex` no longer takes `primary` or answers `from`, `primarySourceIndexPath` is removed, and `variance index` in a worktree prints `source index built:` as in any checkout. An index named in the checkout's own cache directory, such as the one `variance docs` keeps for a workspace whose member list reaches beside its root, now reads the parse store too.
- 35d6599: An index of a directory inside a worktree reads its primary checkout's parse store under the default cache locations, as the worktree's top already did. A checkout where git writes a module as other bytes than its blob — a filter, `ident`, `working-tree-encoding`, `eol=crlf`, `core.autocrlf=true`, or `core.eol=crlf` over a `text` file (`native` on Windows) — reads no parse store and adds to none, so it never takes a parse of bytes it does not hold.
- 7ee12a1: A checkout that is renamed or moved with its cache inside it keeps its recording: `variance covering` and `variance select` still read it there, and a prune leaves it. A worktree keeps its own when its primary checkout is still where it was as seen from the worktree, moved together with it or renamed beside it. The cache names a checkout by its path as seen from the cache directory, where it named it by its absolute path. A recording written before this release is not carried over, so the first run after the upgrade records afresh, and the directory the old recording sits in stays until you delete it or its checkout is gone.

## 0.29.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.28.0

### Minor Changes

- 5d576bc: `variance doctor` names each suite the root `variance.config.json` declares, with its kind, and says whether a run has recorded it: this checkout's own record, the mainline's as last fetched, or the primary checkout's, with the file. A suite no run has recorded says what writes its first record. The exit code does not change, and nothing is fetched. `@variance-authority/sense/test-selection` exports `nearestRecord`, which says whose record a reader opens.

## 0.27.0

### Minor Changes

- 7e7d00e: `variance` loads a command's modules only when that command runs. `variance --version` now loads 43 modules, down from 440. `comment --marker` loads 432, down from 915, and none of `distill`, `report` or `vantage`. `index --no-git` loads 274, down from 445.

  Two new subpaths let the flag parser load without its package roots: `@variance-authority/core/nearest` exports `didYouMean` and `nearest`, and `@variance-authority/sense/checkout-path` exports `checkoutPath`.
- 540a584: `variance job --suite <name> -- <command>...` runs a command under `strace` and
  records what it read and wrote, in any language, for a suite of the new kind `job`.
  `variance select --suite <name>`
  selects the whole job from that record: a change to a file it read selects it, and
  a change to a file it only wrote does not. A job with no record, an incomplete one
  or a failed command runs. `--complete-on <exit>` names an exit that still means the
  command ran whole.
- 7c87f4e: `variance ask containment` counts how far the commits of a window reached across
  package boundaries: the share that touched one package, and the share that
  edited a test in another package or in a test-only tree. Each figure is a count
  over its denominator, and `--format json` holds them all. MCP clients get the
  same answer as `docs_containment`.
- 789023a: `variance review --fail-on-lost` exits `1` when a suite no longer runs regions its base ran, so a project can require that a pull request keeps running what its mainline ran. It reads the comparison `--coverage` prints; a suite with no base is said on stderr and does not fail. A file the suite stopped loading counts when the checkout still holds it and the mainline ran it, which `SuiteChange.departed.ran` names.

### Patch Changes

- 9b9a6ee: `variance select` names a file read without importing it as one for a `/// <depends>` in the module that reads it, where it used to send that file to `preconditions`. A `preconditions` entry is declared by every test the run records, so a change to a fixture listed there ran every test. The note on a file the suite's `ignore` matches now says what each declaration runs. The `variance-authority` skill's selection references say the same.
- c6af945: A Jest run that instruments no module no longer tells you to check `include` or
  the plugin, which Jest's wrap does not have. The `instrumented 0 modules` warning
  now sends you to the failures Jest printed above it, and, with no failures, to
  your `transform` patterns.
- facbe1c: `withTestSelection` for Jest, Vitest and Rstest refuses an entry in `preconditions` that cannot be read as a file when the run starts, before any test. The refusal names the path each entry resolved to, and says each entry is the path of one file. A glob, a directory or a missing file used to fail the run in the reporter after its tests passed. A command that runs no test, such as `jest --listTests`, `vitest list`, `rstest list` or `vite build`, is not refused, and neither is a run with no test file. A project's entries are read only when a test file of that project is in the run, so a project `--project` left out, or one with no matching test file, blocks no other. What the configuration listing the projects declares is read when any project has a test file in the run. Under Vitest, a command-line `--reporter` replaces the reporter that refuses it, so it is refused through a wrapped project with a test file in the run; a run of no wrapped project records nothing, and reads nothing. Under Rstest it replaces that reporter in any run and in `rstest merge-reports`, which then write no record and refuse nothing. Rstest cannot tell a run with no test file in a page or in a watch session, so it refuses those, and it reads a project's entries in a page or a watch session whether or not it has a test file. Rstest reaches a project through its wrap or by finding it written inline in the wrapped `projects`, so a run of nothing but an unwrapped project named by a path is treated like a merge, and records no coverage either.

  A file only a test writes, absent when the run starts, is refused too, where that run used to pass: write the file before the runner starts. So is a file global setup writes under Vitest, and under Rstest in Node, which announce the first run before that setup; Jest, and Rstest in a page, announce it after global setup and still accept one, and every test declaring that file is recorded incomplete and runs again.

  Under Rstest, `rstest merge-reports` and a run of nothing but an unwrapped project named by a path make no compiler, so nothing can refuse before their tests: each fails when they end, naming an entry those tests rest on that cannot be read, and writes no record without it.
- 1732eab: `withTestSelection` and `withJourneyCoverage` wrap the `transform` of a Jest
  preset such as `ts-jest`, merged with the object's as Jest merges them. The
  wrap's own pattern used to match first, so the preset's transformer never ran and
  the first run failed on syntax, and a preset's other patterns beside an object's
  `transform` ran without probes.

  A transformer now loads from the project's `rootDir`, where Jest finds it, so one
  installed only under a nested package needs no `require.resolve`, and `<rootDir>`
  in its name is replaced as Jest replaces it.

  A preset Jest awaits, such as one with top-level await or one that exports a
  promise, is refused at config load, by name, because the wrap is synchronous.
  Under a relative `rootDir`, a preset spelled as a path, starting with `.` or
  `<rootDir>`, is refused the same way whether or not it is found, and so is a bare
  name that is not found. The refusal says to write an absolute `rootDir`: Jest
  reads a relative one from the config file, whose directory the wrap is never
  told, so a file found from elsewhere may not be the one Jest runs. Any `preset`,
  with or without a `transform`, is refused too when `jest-resolve` is not reachable
  from that directory.

  `transform: undefined` or `transform: null` beside a preset wraps Jest's default,
  because Jest reads either as shadowing the preset's `transform`.
- 632bc86: A run with nothing before reach names the file `before` is written in, and the Jest wrap's documentation gives the same answer for its config.
- a80cf38: `withTestSelection` and `withJourneyCoverage` now run a Jest project in whose
  process something `import`ed a JSON file, most often Babel 8 under `babel-jest`.
  Node leaves such a file in `require.cache` as `{ exports, loaded }`, with no
  `children` and no `filename`, and every test file used to fail before its first
  test with `Cannot read properties of undefined (reading 'includes')`. A custom
  environment that requires a file cached this way still counts it as an input,
  and one that then evicts the file is refused, since nothing is left to name it.
- d948104: A run that names no suite now records into the only declared suite, as
  `variance covering` already reads it, and a reader that names none opens it.
  Among several declared suites both still stop. `onlySuite` is exported from
  `@variance-authority/sense/test-selection` for readers of their own.
- 5a19cbe: `ask orient` keeps a root package on the map beside a package nested in it, and its file count covers the root's sources. A root joins when its manifest has a `name`, it holds source, and it declares no workspaces, in `workspaces` or in the `packages:` of a `pnpm-workspace.yaml`. A root that declares workspaces stays out, and that repository's map does not change. `@variance-authority/package` exports `declaresWorkspaces(root)`, which reads what `members` reads and never throws: a declaration `members` refuses counts as declared.

## 0.26.0

### Minor Changes

- 73a2b55: `variance ask search` finds what `ask symbol` finds: a member by its name, by `container.member` or by the doc above it, a function inside a function by its name, and an import's `as` name. A member's doc span is now in the source index, so the index format moves to 40 and rebuilds once. A search that finds nothing says what it read: ``No export, top-level declaration or member of a class, an interface or a type in this repository, nor the doc of one, nor a function inside a function, writes `x`.`` A script that matches the old `No name in this repository` sentence matches the new one instead. As JSON, the answer gains `held`, `aliases` and `membersUnread`.
- 5f412f2: `ask search` lists the recorded test cases whose full names hold every word of the question, as a word, the start of one or its stem, each with its file, so a test is found by its title however it was registered. The list is what each suite's last run wrote, and the answer says which suite's cases were not read and why.

### Patch Changes

- 7040678: `variance carry hand <dir>` reads the share once for a run, and `variance carry receive <dir>` lays that read down in the run's other jobs. Every reader in a job that received answers with that record, however far behind the merge base, and neither the share nor a worktree's primary checkout is asked, so a shard re-run after your mainline moved selects what it selected the first time. `receive` removes the checkout's own record, which would otherwise stand in front of it. `receive` stops the job rather than ask the share when the directory holds no manifest or a record that does not read.

  `readMissedMainline`, `writeMissedMainline` and `MissedMainline` are no longer exported: `carry hand` and `carry receive` move that answer themselves.
- 7715023: A Vite 8 build no longer stops with "the map back to the file carries a text for it that is not the file on disk" where a plugin ahead of the probes answered `map: null`, as Storybook's globals step does. The text a map carries is compared with your file on the lines your regions sit on, so a step that changed only other lines builds, and one that changed a region's line stops it as before.

  A map column past the end of its line stays on that line, so a line a step made
  longer than the file charges no region on the line below when the module loads.
- 439e41e: A named function or class handed out by `export =` or `module.exports =` is read as a declaration and the module's default export, so `ask symbol` and `ask uses` find it.
- b598133: A Jest run through `withTestSelection` that found test files and selected none of them exits 0, as a Vitest run does, where it exited 1 and failed a pull request that needed no test. A selected run where no project found a test file still fails as Jest fails, so a `testMatch` that matches nothing stays red. A run with no selection, or under `--watch`, `--filter` or `--skipFilter`, keeps Jest's own exit, and `--watch-all` and `--skip-filter` now count as those flags do.
- 4553d53: Runtime dependencies move to what npm publishes now: `oxc-parser` 0.157,
  `magic-string` 1.4 and `sharp` 0.35.

  `@variance-authority/sense` treats an exported object whose key holds a lone
  surrogate as it treats a spread or a computed key: the module's exports are not
  known, because no importer can spell that name. An import or an export whose
  specifier holds one is counted on the read as a specifier it cannot read.
- e9a86ac: A search row prints the sentence of its doc that holds the question, and a comment a blank line parts from a file's first statement is the file's banner, no longer read as that statement's doc.

## 0.25.0

### Minor Changes

- ea70ad3: `ask symbol` and `ask uses`, on `variance ask`, `variance serve`, `variance-authority-help` and its server, and `docs_search` over either server, look at the files their answer rests on: when one changed or went away after the generation, the question is read again before it is answered, so a renamed export is no longer given under its old name and a declaration, its members and each use `uses` lists are given at the lines the file holds today. The files are those that declare the name or pass it on, the entry that publishes it and each row `uses` lists, and for `docs_search` each row it prints with the entry and barrels that publish it, so a name a barrel stopped passing on is no longer called published. An answer whose files are unchanged keeps its `Snapshot <T>.`. When the checkout cannot be read again, or the read cannot be saved, or a file the answer rests on is saved during the read that answers it, the answer or the refusal stands and says it was not compared, and why, on its one date line. `serve` from `@variance-authority/mcp` takes `outlived`, which sends an answered call to `again`; `again` is given the call's arguments and may return `unseen`, which reaches the tool on `ToolInvocation`. `@variance-authority/help` exports `outlived` and `refusalFooter`, which gives a refusal the reason a look found. `variance-authority-help`'s server keeps no copy of a reading after a call, so a found answer's re-read fits the default heap. A generation now says when its read began, on `readStartedAt` beside `generatedAt`, and that is the time the files are compared with, so a file saved during the read counts as changed. `updateSourceIndex` answers it, `publishWorkspaceFromIndex` takes it, a refresh of `--changed-file` keeps the time of the read it refreshed and gives a listed file's names at the lines it holds now, with no generation to refresh the read is whole and the list is not used, and a value published before it is refused and read again once. A file written after the read gives no text of today's: a declaration and its members are listed by the names recorded, on every path including `--just-answer`. A read whose source index cannot be saved is dropped whole, so a value never pairs with the lines of the read before it. `refreshWorkspace` and `variance index` now keep a published name's entry only while what it was cut from is unchanged, so a declaration that moved or was rewritten, or an `export … from` that changed, the binding it imports included, is documented again; a generation records that on `forwardsDigest`, and `@variance-authority/sense` exports `forwardsDigest` and `HelpReading.exportedOf`. `Named` from `@variance-authority/package/help` gains `boundLine`.
- f0948b4: `variance review` reports where a run's loads drifted from the walk against the mainline's record: each load a test file's imports and the suite's `before` files do not reach, grown or shrunk since the baseline, with the test file and the loaded file. The baseline is the mainline's record read against the merge base's walk, from the `before` the merge base declares, and a record at another mainline commit stands in when the commits between touch nothing the walk reads, declare the same `before` and install the same packages. A change that edits a manifest, a workspace or a `tsconfig*.json`, or a checkout that moved a walked file after its runs, is named as not checked. A row is an observed load, not a failure. `unreachedLoads` is `driftFromWalk`, and a `__mocks__` file is no longer exempt by its path.
- e80c2c0: `variance index` no longer keeps its lock in the temporary directory, so a
  `$TMPDIR/variance-authority-<uid>` that others may write in stops it no more, and
  no `TMPDIR` needs setting. The lock is `.work/index-turn` in the primary
  checkout's cache, with `.work/index-turn.holder` beside it: the checkouts of one
  repository index one at a time, whatever cache each has, and two repositories may
  index at once, even in one cache. A worktree's index writes those two files into
  the primary checkout, so one that does not ignore `node_modules` shows it as
  untracked. A worktree of a bare or `--separate-git-dir`
  repository has no primary checkout to find, so it waits for none. A file system
  that refuses the lock no longer stops the index, which runs and prints why on
  stdout, after the index's own line. The old directory is left where it is, and
  nothing reads it.

  **Breaking:** `indexTurnPath(root)` in `@variance-authority/sense` takes the
  checkout whose turn it names, and `inIndexTurn(root, work, waiting, alone)`
  requires both callbacks: `waiting` is no longer optional, and `alone(path, reason)`
  is told when the file system refuses the turn. Neither keeps its old signature.

### Patch Changes

- 2886873: A selection that keeps none of the files the runner found now says what that
  means: `selected none of 340, so none of them runs`. Exit codes do not change. A
  script that matches the whole line matches its new end; the start of the line is
  as it was.
- 969b1e9: A run or `variance journeys` over a record in the checkout's cache written under
  other probes replaces it, stays green and prints one line naming the file and
  both sets of probes, so an upgrade no longer fails the first run after it. A
  record handed in by `coverageFile` or `--into` is still refused and left byte for
  byte. `prepareRecord(lock, root, instrumentation, { alone, cacheRoot })` is the
  new export from `@variance-authority/sense/test-selection`: it replaces such a
  record and then seeds the checkout's base, and says what it laid, so `noteSeeded`
  is no longer exported.

  Seeding now runs in the hold the run lands in: `seedTestCoverage` and
  `layFetchedMainline` take the `IndexLock` of `withIndexLock` in place of the file,
  so a run another writer landed is never copied over. A hold that finds the lock
  busy records nothing and says so.
- 26ddc75: `variance covering` reads the record `variance select` reads: in a checkout that has not recorded the suite, the mainline's at the merge base, fetched when this machine does not hold it, and the answer names that record with the same `record of "<suite>":` line, or `source` under `--format json`. When the share cannot be reached it answers from the record held here and says how far behind that is. `--since` lists what the change changed, from the merge base with `<ref>`, whatever the record holds of it: a change you committed and recorded is still your change, and `nothing has changed` means only that the merge base and the tree agree. The record's commit says how to read each file: a line stands on the line the record holds it at, a hunk from there is the change's where it meets one of the change's in the working tree, so one hunk both sides wrote is answered whole. A path the record's commit held no file by, added or renamed since, is listed with no row and says so, with `absentAt` under `--format json`, at one git process per batch of paths, a refusal in git's words when that commit does not read, and `--file` with the name that commit held reads what it recorded. A ref that does not read as a diff is one `undiffed` refusal at exit 2, before any record is read, including under `--execution`; such a ref used to be answered from the record's commit. A record made at a commit this clone lacks names what to fetch. A `--text` question, which an editor asks on every repaint, reads the records in the same order and does not fetch. A record fetched for another mainline is read by none of `covering`, `select`, `coverage`, `review`, `run`, `distill` and `journeys`, and laid by no `variance journeys` landing: each passes over that pointer to the next record this machine holds. `covering` and `select` ask the share first, and their `record of "<suite>":` line names the record they read, the primary checkout's included. `coverage` and `review` ask it only for the base they compare with, and name that base. What they read otherwise, and what `run`, `distill` and `journeys` read, is fetched by nothing and names no source. `variance ask` and the tools of `@variance-authority/mcp` do not judge by the selection, nor do `variance index`'s journey walk or a runner seam: they read through sense, which has no selection, so they take what was fetched, and `variance ask orient` can print a record `covering` refuses. The selection is a mainline's name, handed in through `selected` on `lastFetchedMainline`, `readableTestCoverage` and `prepareRecord`. `--format refs` says whose record it read on stderr. `@variance-authority/sense/test-selection` exports `cachedRecord`, `cachedSuite`, `changeInRecord`, `ChangeRead` and `absentText` and, from `@variance-authority/sense`, `existingAt`, and `CoveringChange` carries `absentAt`.

  `covering --since` reads the change in the checkout `--root` names, not the directory it was asked from.
- 764c65a: `variance ask uses --name` keeps naming every exported namesake of a published name after a second `variance index`, where it used to lose them on any run that found the same exported names. The snapshot's version moves, so a value a refresh wrote without them is read again.
- 5367411: `textAtRecording` stops starting a git process for a text it reads. A text, and a
  path the commit does not hold, come from one `git cat-file --batch` the addon
  leaves open, so a selection that asks the same paths in jumps, for hours on a
  branch far from the record's commit, starts no process for them, whichever order
  it asks in. A git-LFS pointer's content and a read git refuses start processes
  each time they reach git.

  A reader holds the answers asked most recently, a path the commit does not hold
  included, up to 8 MB of text, and nothing nobody asked for. The bound is on that
  text: the open process's memory is git's, and it stays until Node exits. While
  everything asked fits, a path at a commit reaches git once. Past it, an answer
  goes when it and what was held after it no longer fit 8 MB, and the next ask for
  it reaches git again. A text over 8 MB is never held: it reaches git at every
  ask, and lets go of nothing.

  A path git refused fails again when it is asked again, where a path from a
  refused window used to read as absent the second time.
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

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.24.0

### Minor Changes

- e10f8c8: `ask search` reads the words an exported declaration's signature writes: its parameter names, the type names they are written with, and its return type, a comment among them read as written, and nothing of a type alias, whose text after `=` is its body. They rank a declaration below the words of its name and its doc, so an undocumented `matchTrees(baseline: SemanticNode, candidate: SemanticNode)` answers "matching between baseline and candidate trees". A word only a signature holds reaches no declaration and shows none on its own. Each exported row of the Help value carries its `signature`; the Help snapshot moves to version 11 and the search index to version 5, so an older one is written again rather than answering without signatures.

### Patch Changes

- 894ba65: Jest: a test file that names its own environment with `@jest-environment` now runs under it, and that environment's entry and the repository files it loads are recorded as inputs of that test file alone. The environment is found the way Jest found it, and a project's own `runtime` still runs.

## 0.23.0

### Patch Changes

- 7a8fa91: `namedCommits` names the commits a selection reads from a record: where it was recorded, where its runs started, and where each test stands.

## 0.22.0

### Minor Changes

- 089973c: `variance index` exits 2 when git cannot read the commit a suite's latest recording ran at, once every line is printed, rather than printing `not prepared` and exiting clean. A recording that names no commit is still an absence and exits 0. `prepareJourneys` reports such a walk as `failed` rather than `unprepared`.

  A workstation `variance index` hands the walk to a detached process whose exit status reaches nobody, so that process keeps its lock marked with git's reason, and the next command that reads the follow-ups prints it and exits 2 once it has answered. `--wait` makes the walk before `index` exits, and that exit carries it. Follow-ups a command remakes for a process that ended early exit 2 the same way.
- a91d68c: `declaredDescribedOf` gives `named` on each declaration and each file as the positions, ascending, of the question's stems its name holds, where it gave how many. A caller that showed which words a name holds read them off the name a second time; it now reads `held` and `named` the same way.
- 76db46b: The whole-file answer names the region no case entered

  `variance covering --file <path>` painted a function's cases over every line of
  it, so a one-line branch no case took read as walked: its only line also charges
  the function, and the range folded into its neighbours. The range now stands on
  its own and says no case entered the branch, with its state — `unwalked`, or a
  hole naming the stopped case. `--format json` carries the regions under the
  range's `unentered`, `--format refs` adds `; unentered <kind> <lines>` to the
  range's line, and the MCP file answer says the same sentence, with the state.
  The opening line of a longer branch no case entered says it too.

  It holds in an answer `--in-package` or `--at-distance` narrowed, and on a file
  edited since the run, where the region is named at the line it stands on now
  and left out when the edit removed it. `coveringTestsInFile` takes `keep`, the
  cases it names, and folds its ranges over what is left.
  `@variance-authority/sense/test-selection` exports `unenteredSentence`,
  `whyUnentered` and the `Unentered` type, the sentence both surfaces print.
- b509c4f: A page story keeps its project, its documents and what it lost

  A Playwright case run under two projects writes a story for each, and `variance story` lists each with its project; `--project <name>` reads one, and a comparison refuses a case that ran under two until it names one. A story of a case that ran in more than one page document marks where the route moves into each, its refs are each document's own, and `--compare` no longer counts as a difference the order two documents' work arrived in under one test line. A page closed or replaced before what it ran was read is said in the header, rather than read as a complete story.
- 5e0171b: A Playwright run selects

  A Playwright configuration wrapped in `withTestSelection` now selects: with `VARIANCE_AUTHORITY_SINCE` set, the run drops the spec files the record shows the change did not reach, before Playwright loads one or places a shard, and prints `selected N of M`. A selection that keeps no spec file passes the run. Watch and UI mode and `--list` do not select, and say so. `@variance-authority/sense/test-selection` exports `askedSelection`, the selection a run asks for, which the Jest, Vitest and Playwright seams share.
- df53bb7: Selection reads the text a recording was cut from through the native addon, which it now requires, and the same reader the journeys walk uses. A file is missing at the recording's commit only when that commit's tree does not list it. When git cannot read it — the checkout does not hold the commit at all (a shallow clone, or `fetch-depth: 1`), no remote serves a blob a partial clone lacks, the object store lost a blob, the root is no checkout, git 2.43 refuses a lazy fetch — selection fails with git's own reason, or names the commit and how to fetch it, rather than reading every such file as missing and widening. A blob git holds as a git-LFS pointer is read as its content, or the read fails with git-lfs's reason, including when the checkout holds the pointer on disk too. In a partial clone only the blobs the clone lacks are fetched.

  The journeys walk reads a file unchanged since the recording from the checkout. A file git does not track, untracked or ignored, is one the recorded commit did not hold, and the walk reads it as absent rather than from disk. When the checkout holds a git-LFS pointer there, the walk fails with the scan's message and the commands that fetch the content, rather than parsing the pointer as an empty module.
- 9c7e15b: A region has one reach on every covering answer

  `variance covering --file`, `--line`, `--function` and the review handover
  read whether a region was entered, loaded, a hole, unwalked or unknown from one
  function, `reachOf`. Before this, three situations could read two ways:

  - A region whose only crossing was a mock evaluating the real module: the whole
    file and `--line` named the mocking case as its loader, while `--function` and
    selection disowned it. Every covering answer now disowns it, as selection
    always did.
  - A region that ran while its module evaluated, with no file graph to name who
    loaded it: `--function` called it unwalked and `--line` gave it no state. It
    is loaded.
  - A region a producer marked loaded on the crossing: the whole file and `--line`
    listed the case as a caller. It is a passenger.

  A case that both loaded a region and called into it is listed at the distance
  it called from, not the distance it loaded from, and no longer also as a
  passenger. A whole-file range that is loaded no longer prints "a hole" or its
  stopped cases beneath its `— loaded` header.

  With a file graph, a mock's own evaluation counts nowhere: a region that ran at
  module load only because the one file importing it mocks it is unwalked — unless
  another case runs an import the scan could not read, which may have loaded the
  real module, and then it stays loaded — and a stopped case whose only crossing
  was its mock's evaluation is not a case that could have reached the region, so
  it does not make the region a hole. The
  covering commands read the file graph whenever the record marks load time on
  the region, on a block or on a crossing, so the mock is told apart on every
  answer, not only on `--since`.

  `@variance-authority/sense/test-selection` exports `reachOf`, `regionRecord`,
  `marksLoadTime` and the `Reach` and `ReachRecord` types. `unenteredState` is removed; `reachOf`
  replaces it. A `CoveringRegion` carries `loaded` when its block ran while the
  module evaluated. `coveringTests`, `ranWhileLoading` and `stoppedBefore` read
  the blocks with a mock's own evaluation dropped when they are given the file
  graph; `variance covering --line` and `--function` give it.
- aa57dc9: A coverage record names the text each module row was cut from by the name git gives it, in a new `modules.blob` section of record format 12: the landing reads it from the commit for a file the working tree agrees with and from `git hash-object` for a changed one, so a file git cleans on the way in (`core.autocrlf`, a filter) is named as the source index names it. Format 11 records still open, with no text named. `variance coverage` compares that name with the one the source index gives the file now, hashing no text, and reads two texts only to diff them where their names differ. Outside CI `variance coverage` and `variance review` bring the source index up to the checkout before they read it, saying nothing unless that fails, and every other reader takes the index as it stands; when it fails, the index is read as it stands, one line names the failure, and every region run counts as not known with that failure as the reason, while the rest of the answer, the source section and `--from` among it, stands. `variance review` then says, with that failure, that which text the record ran over is not known, and reads its rows as the cases that stood on the changed lines. A file the source index would read and does not hold, which git does not ignore and the disk does not hold, is gone, so every region run in it counts over an older text; one the index does not read, one git ignores, and one still on disk count as not known, each with that reason. A file whose rows name no text — a record made before format 12, a JVM record, a file edited again before its run landed — counts its regions run as not known, with that reason. In CI it takes the source index as the pipeline published it and builds none; with no index to have, it reads no text, and every region run counts as not known because no source index names the checkout's texts. `variance covering` names the text it holds the same way: a text on disk by the source index's name, brought up to the checkout outside CI as `coverage` brings it, and one handed in with `--text` or from standard input by `git hash-object` at its path; it compares those names with the ones the record and each run's commit give, and reads a text only where two names differ. When the index cannot be brought up to the checkout, or holds no name for a file, which text each test file ran over that file is not known, with the reason. A row the build did not instrument names the text its run loaded, so the run that wrote a snapshot naming no commit is compared by it too. `ranOver` takes the held text by its names only (`HeldNames`), and `RanOverEvidence` carries the name of the text each file's rows were cut from (`rows`). `publishedNames` and `readPublishedNames` read the names the source index gives a few files' texts off its record rows of those files alone, under the policy `publishedSources` reads by; `variance covering` reads the asked files' names that way, without decoding the rest of the index.
- 2b17d52: Rstest browser mode writes test stories

  With `VARIANCE_AUTHORITY_STORY=1`, a case that runs in a page under Rstest's
  browser mode writes its story, and `variance story` reads it as it reads a
  case's in Node: the code the page ran in order, what it printed, and the test
  line each step started at. Each case is named as it is in Node, by its file and
  its describe path.
- 78daf10: An update of the source index over a checkout that a running Watchman already watches reads the listing the last update kept beside the index, and runs no git, when Watchman reports no change since that update and none of git's own files changed: 22 ms against 121 ms on Material UI's 41,171 paths. When all Watchman reports are paths git ignores, the update asks git only `check-ignore`. Anything else lists with git as before, 5–29 ms slower under a watch than without one. Under a watch, an update with nothing to publish still rewrites its working segment, to carry the listing. Nothing starts a Watchman server or adds a watch.
- 4e8e0b7: A case recorded again over the code it read before keeps its earlier readings in the record, in a `cases.readings` section: each distinct reading once, with how many runs read it so, up to 16. A reading is what the case crossed, the test line each region was charged to, and whether it stopped. A case read alike on every run keeps its count. The section also keeps what each test file ran over: the text of every module it entered or loaded, and its preconditions. A run of the file over other inputs, or over a module either reading entered at another text, drops its readings, and a case a shard carried from its seed without running keeps them as they were. `combineRecords` folds each shard's readings and inputs into the combined record, taking a case or a test file from the shard that ran it over a copy another shard carried from its seed, even where the shard that ran it kept nothing of it, and refuses one that two shards ran, or two only carried, differently. Selection reads nothing new.
- b05b85e: `variance coverage --packages` counts each package by whose tests ran it: its own, or only other packages'. A tree walks the packages with the most regions only other packages' tests reach down to their files, and `--format json` lists every file under `ownership`. `coverageByOwner` in `@variance-authority/sense/test-selection` makes the count from the case indexes.

  `variance coverage --at-distance <hops>` counts each region by the nearest test that ran it, across every suite, in the band `covering --at-distance` takes, so `--at-distance 2-` shows the code no test within one hop reaches, and the bands split what ran. It composes with `--packages` and `--from`. A test the import graph does not hold is left out and counted, with the regions no walk placed. `coverageAtDistance` makes the narrowed index.

  `variance coverage --packages` also counts each suite in and out over the same regions: in when a test of the region's own package ran it from at most one import hop, out when any other test did, and accidental when out and never in. The `review --coverage` comment carries the table under **Coverage by suite**, and `--format json` the counts under `earned`. `earnedCoverage` and `testHops` in `@variance-authority/sense/test-selection` make the count.
- 6981d99: `variance coverage` leads each row with what ran over the checkout's text, and prints what ran in any text beside it: a region whose every test ran it before an edit that touched it counts over an older text, and one no suite says the text of counts as not known. `--format json` carries `over.this` beside `run`, and the markdown breakdown's rows no longer overlap. In CI the published source index is brought up to the checkout before its texts are named. The part shows on each suite row, the `--from` scope and each `--packages` row; a region whose run's text cannot be found counts as not known, with the reason named once. The heading names the commit the record was made at when it differs from the checkout. `countCoverage` takes the per-region verdict from its caller (`textOf`), and `regionTouched` reads whether a chain of edits touched a region by the rule the record carries its cases by. `variance covering --line`, `--lines` and `--function` no longer call a region changed by an edit that does not reach its code, such as a comment written inside a function.
- 534d899: `variance coverage --fan-in` counts how many test files called into each region: the test files an edit to it would run, leaving out those that only loaded it. Per suite kind, it prints how many regions only one test file ran and the median, 90th percentile and maximum test files per region. Three lists of ten files follow: the most regions only one test file ran, the most test files called into the file (as a share of the suites' test files and of their time), and the files selected whole for the most test files beyond what their median region needs. `--format json` lists every file under `fanIn`, and `--format markdown` prints the same for a job summary. `coverageFanIn` in `@variance-authority/sense/test-selection` makes the count.
- 73b167c: `variance covering` names why git could not give a file's text where a run stood, in git's words: a commit this clone does not hold, with the `git fetch` that brings it, a blob it lost, or a git-LFS pointer with no content here. Only that file at that commit is left open; every other file at the commit is still judged. Motion under `--cases last` lists such a module as not compared, with git's reason, rather than failing. `readTextsAt` returns the texts git read and its reason for each one it could not, by commit and file, and `readBlobsAt` the same for blob names without reading the texts. `blobsAt` fails naming a commit this clone does not hold, rather than answering every path at it absent.

  When `variance select` runs every test because it cannot diff a commit tests last ran at, and the clone does not hold that commit, the note names the commit and the fetch that brings it, or `fetch-depth: 0` with `filter: tree:0`.
- 704c49d: `variance covering` says how fresh and how actual its answer is for the question you asked

  A partial run moves the record to its commit, and every test file it did not run keeps where it last ran, so one answer can name a test file that ran a minute ago over your text beside one that ran days ago over a text that was never committed. Every answer about a file, a line, a run of lines or a function now ends with where its line numbers stand in your text, then, for the test files it names, whether they ran over your text and when their runs landed, a group the record holds no time for first, then the oldest:

  ```
  The recorded lines of src/pay.ts are placed in its text as it is now.
  src/pay.test.ts ran over another text of src/pay.ts, in a run that landed 9 hours ago; `pay` is the same in both.
  src/pay.ts is the text the other test file named here ran over, in a run that landed 6 minutes ago.
  ```

  Each test file is placed by the run that last finished it, a run that ran it whole or one the record held no cases of, and each case the answer names is dated and compared by the run that last ran it: a later run in part under `-t`, a filter or a skip names the cases it ran, so a test file whose named cases last ran apart is said part by part, each part with its time and text; a run in part that kept no cases names none, so its cases are dated by the run before it and its lines by both; and a run that executed none of a file's cases, every one skipped or filtered out, runs it in part and names none of them either. A run that finishes a test file and keeps no cases drops the case index, as `variance journeys` does for such a shard, rather than date the cases an earlier run laid by it; and a run that keeps cases writes an index into a record that holds none only once it has finished every test file the record holds that the checkout still has, which `journeys` says when its shards did not. `variance select` reads the same place: a test file a run at a newer commit ran only in part is compared from the commit where a run last finished it, and counted among the test files that last ran before the journal's commit. Your text is the `--text` buffer, else the file on disk, compared by digest with the texts that run kept where they were not committed, else the committed one at its commit. For `--line`, `--lines` and `--function`, a test file that ran over another text is told whether the asked region is the same in both, gone from yours, or why that is not known. The time is when that run landed in the record; a commit's date is never used. A group the record holds no time or no texts for says what it does not hold, as a record seeded before landings does of its time, and a test file the record does not place, or every one when no runs record of the snapshot's commit lies beside it, is dated where it is assumed and its text is not known. A test file is compared only on the files its runs read: the asked file its cases entered or hold as a precondition, and under `--since` each changed file its cases are named for, entered or hold as a precondition, so a file its runs never loaded is neither another text nor one that did not exist. A file the commit a run stood at did not hold is said not to have existed where it ran, and every file a test file read is said, so no file's verdict hides another's. Runs outside a git checkout stand at one place, each dated by its landing, and a test file read from a newer mainline record is dated by the run that published it. Under `--execution`, a record that names its commit is read as the suite's own: the answer's `at` is that commit, its lines are framed against it, and it is dated by the runs record beside it. `--since` says the same under its regions and names a changed file not on disk instead of comparing it, and an answer that names no test file is dated by the test files that entered the file, and compared over it, else by every case it read, and compared over nothing.

  The frame line replaces the `, placed in the text as it is now` the file answer's heading ended with, and `frame` is now on `--function` answers too: under `mapped` a part no case ran that an edit touched prints as `edited`, and under `stale` the answer names the function's cases and no parts. In JSON, `at` is the record's commit on every answer whose record names one, `ran.stands` holds the groups the lines are read from (`commit`, `assumed`, `tests`, `cases`, `landed`, `partly`, `files`, `text`, `other`, `absent`, `held`, `unknown`, `region`) with `ran.assumed`, `ran.unheld` and `ran.named` beside them, `ran` is `{ tests, unread }` when where they ran cannot be read, `moved: true` marks a `--function` answer and each `unrun` part an edit touched, and `unheld: true` a file not on disk. A line a case ran over, where a run over another text has landed since, is named in `overwritten` instead of `written`, and said to be in a text a case ran over, so which case ran it is not known, whatever text the record's lines are numbered in: a line your text holds and the record's does not, which a case that entered the file ran over, every line of a region a run in part landed an edit over, which the cases that ran it before ran in another text, and every line of the module when that run cannot find the text they ran over, under `--line`, `--lines` and `--function` unless a case called into a region that holds the line, and of the range or region under the whole file and `--since`. A branch inside an asked function is read like the same line asked alone. `written` keeps the lines the record shows no case ran over: a line your text holds and the record's does not, where the record cannot say which text a case that crossed the file ran over, since its runs record names no texts or no commit there, or that text is not kept, is named in `unknown`, with `why`, and the answer prints that whether a case has run it is not known. Over the whole file, a range names those cases in its own `overwritten`, and `variance select` runs them for a change to the region. `variance review` says of a region no case is known to have run, in its comment, its text and its handover, that none is known to have run it, and counts it apart from the regions no case covered: its `reach` in JSON is `overwritten`, `changedPackages[].overwritten` counts the functions of a package that hold one and no code no case ran, and the comment marks it ❔ in its legend, its callout, a Where fold of its own, its diagram and a packages column shown when a package holds one. A region no case entered, where the record cannot say whether a case stopped first, stays `unknown` and still reads as one no case covered. `@variance-authority/distill` names a declaration a test's case ran only in another text neither among the regions the test `entered` nor among the ones it never reached (`unentered`).

  The runs record keeps one landing per run at its commit, with the test files it finished, the ones it ran in part and the cases of each it laid into the case index, none when it kept no cases, when it landed, its install and the texts it ran over where those were not committed, and a run at another commit leaves the test files of each landing standing where they ran, with that landing's time and texts. A test file a checkout takes from a newer mainline record keeps the time and texts of the run that published it, and one your checkout ran itself keeps the place its own runs record gave it, with that run's time, install and texts and the runs that ran it in part, or, where that record places it nowhere, is assumed to stand where those runs started. Beside the landings the record keeps `latest`, when a run last wrote it, and `runs`, how many did, and no longer stores the install or when its first run landed: the install is what the landings say together, and a record written before landings reads as one landing of its run, with its time. It still lists, as `files`, the test files the landings finished, which an earlier release reads as the test files that ran at its commit, so that release reads and lands on the record, and compares a test file a run there ran only in part from where it stands. A record whose list an earlier release rewrote beside the landings it carried unread is read as that release wrote it. `variance review`'s JSON `runs` reads its test files and install off the landings and no longer holds `first`. `@variance-authority/sense/test-selection` exports `commitRunsIn`, which reads a runs record's text, `whatLanded`, what its landings say together, `testPlaces`, where and when each test last ran and over which texts, `assumedOf`, how placing some of the tests one reading placed fell back where the record could not say, `lastRunsOf`, which of a place's runs last ran each named case, `ranOver`, over which text of a file a placed run ran, `readsTheSnapshot`, whether that is read from the snapshot's rows, `placeAcross`, which places a range of one text in another, `placeInTexts`, which frames many held texts against one snapshot, `casesRan`, the cases the run that last wrote a record's case index laid there, by test file, `overwrittenIn`, the cases flagged on a module's regions that called into none of them, `overwrittenOn`, the cases a target's regions hold that ran them in another text and called into none of them, `lostText`, the sentence that says which case ran such a line is not known, `shardsTexts`, and the `TestPlace`, `CasesLastRan`, `RanOver`, `NotHeld`, `RanOverEvidence`, `OverwrittenOn`, `KeptTexts`, `ShardRuns` and `WhatLanded` types.
- 31cd46d: A journey no longer places a call by its name. A method call on an object the source does not trace, and a `new` the source does not resolve, used to be drawn to the one function the case ran under that name, or to the first constructor it ran of a class so named. Both were namesakes, not targets: they now have no place, and `name-match` and `new` are gone from the ways a call is known. Journeys prepared before this are prepared again.
- bd71ac7: `variance story --name <name> --compare outcome` compares the runs the coverage record kept of a test when no story of it was recorded: the regions only the passing or only the failing runs reached, and each region charged to an earlier, later or no test line, or to a hook, on every failing run. A region the run kept no line for reads *no line recorded*: the record does not say whether the run had no cadence or a drain ran past its bound and left the case's later regions without a line. A run whose file did not finish keeps its own reading in the record, not the union the index lays over it.
- a899dfc: A case in a page writes a story, with the test line each statement ran at

  With `VARIANCE_AUTHORITY_STORY=1`, a Playwright case, and a Vitest or Rstest case in browser mode, now write a test story, as a Node case does: the code the page ran, in order, with each statement of the test opening what the page did next with its line. What a Playwright spec prints in its own process is said there too, under the statement that printed it. A document the case replaces by navigating keeps what it ran, in the story and in the record: the next document of the same origin in its frame hands it on, under the statement that navigated, and the spec is no longer recorded as incomplete for it. A Node story carries its test lines the same way. `variance story` shows each one as `test line N`, or `hook line N` for a `beforeEach` or `afterEach` statement, at the step where it began. A test body registered through `test.extend` or under an imported alias is cut too.
- 8485f7f: A Playwright case records what the code under test read, as a Vitest, Jest or Rstest case does. `varianceBreadcrumb` called in the worker lays its read on the running case, and one called in the page the case drives is carried home with the page's execution journal and laid on that case, misuses included; `variance covering` and `variance review` print them beside what the case said. A Playwright row now holds `read` and `misused`, empty for a case whose code read nothing, where before they were absent. The page reader is the recorder Node runs, sent with the execution collector, so a page records reads only when the collector is on it. `SAID_NOTHING` is gone from `@variance-authority/sense/journal`; a seam that listened for preconditions alone takes what the listener's `nothing` gives it.
- 9e1e684: The source tree reads the mocks, as `variance covering --since` does

  The source tree `readTree` reads, which `variance ask`, the `docs_*` tools and
  an MCP host walk, now reads `vi.mock`, `jest.mock` and `sb.mock` calls off what
  the parse recorded: a mock subtracts its target from the test file's edges, and
  a real module its factory loads adds one. `@variance-authority/sense` exports
  `runGraphOf`, the one fold that graph and `variance covering --since` are both
  built by: the mocks, then the taints you pass, and the records folded with
  their shadows.
- 972617b: `@variance-authority/sense/vitest` needs Vitest 4.1 or newer

  The peer range moves from `^2.1.9 || ^3.0.0 || ^4.0.0 || ^5.0.0` to
  `^4.1.0 || ^5.0.0`, the releases the seam is tested on. On Vitest 2, 3 or 4.0,
  stay on the previous release.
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
- a8f75d8: `@variance-authority/sense/test-selection` exports `unenteredState`, the state of a region no case entered by the stopped cases that could have reached it: `unwalked`, `hole`, or absent when that cannot be told. `stateOf` answers a range no case entered with it.

### Patch Changes

- 5252245: A Vitest run in a page writes its stories again. Vitest loads the configuration a second time for its browser server, and that load found per-case recording already switched off by the first, so it tapped no story.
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
- 2288807: A mock factory that loads its original keeps the edge, whatever it names the loader

  Vitest calls a `vi.mock` factory with a function that loads the original
  module, and the test names that parameter. The mock taint counted the
  factory as loading the original only when it spelled the word
  `importOriginal`. So `vi.mock('./api', async (original) => ({ ...(await
  original()) }))` cut the edge to `./api`, and a change to `api.ts` did not
  select a test that runs it. A factory now loads the original when it refers to
  its first parameter under any name, called, aliased or passed on. A `function`
  factory that reads `arguments` loads it as well. A property that is merely
  named `importOriginal` no longer keeps an edge the mock replaced.
- 11b87d2: `variance ask uses` follows a module held whole, `import * as ns` or `const ns = await import(…)`, into a function the same file declares when the module is handed to it, `f(ns)`, and lists the names that function reads off its parameter at the lines that read them. Such a call no longer marks every name of the module "passed on whole: may read it". That mark now names the line where the module leaves the file's sight, which may be inside the function. A read off the parameter is no longer called type-only because the parameter's type is `typeof import(…)`. The source index format moves to 36, so the next scan reads every file again.
- 629b311: The source index and journeys no longer read a git-LFS pointer as source. A file git holds as a pointer is read from the checkout that smudged it, and a checkout that holds the pointer itself fails the file with the reason and the commands that fetch it. Journeys read the text at the recorded commit through `git lfs smudge`, and fail with git-lfs's own words when it cannot give it. A pointer git-lfs hands back unsmudged, as it does under `GIT_LFS_SKIP_SMUDGE` or for a path `lfs.fetchexclude` or `lfs.fetchinclude` leaves out, is refused the same way, never read as the text.
- c29c14c: An importer the record holds no row of is read by the text the change leaves it when a moved value reaches it. It was read by its text at the record's commit, which a file the change adds does not have, so a new importer was answered whole and every test that loaded it was selected: a new export read by a new module that a widely imported file loads selected every test that loaded that file. It now charges only where its new text reads the moved value.
- 9b1f863: A hook's line is a hook's in every story

  A story written under Vitest, Rstest or Jest, in Node or in a page, now marks the
  line of a `beforeEach`, `afterEach`, `beforeAll` or `afterAll` statement as a
  hook's, so `variance story` prints it as `hook line N` rather than `test line N`.
- 9ec3804: A runner recorded through `@variance-authority/sense/runner`, such as `node:test` or Mocha, writes a story for each case under `VARIANCE_AUTHORITY_STORY=1`, as Vitest, Jest and Rstest do.
- 8047895: A Rust doc reaches its item across a plain comment

  A `///` doc with a `// TODO` or a `/* … */` between it and its item was
  recorded as no doc, so `ask symbol` printed the item bare and `ask search`
  could not find it by the words of its doc. rustdoc attaches that doc, because a
  plain comment is not a token, and the Rust reader now does the same. An inner
  `//!` doc between them still documents the module around it, not the item. The
  source index format moves to version 38, so the first scan after the upgrade
  reads every file again.
- 97cfb66: `ask symbol` counts a name's importers through `export *` the way ECMAScript resolves it

  `ask symbol` counts each export's importers by following the files that pass
  the name on. A bare `export *` now passes a name on only where the module's
  export resolves to it: the file's own export of the name, and its named
  `export … from` of it, come before its stars; two stars that reach different
  declarations pass the name on from neither; and `default` never passes through
  a star. A file with `export * from './base'` and
  `export { taxOf as levy } from './tax'` is now listed as an export of `levy`
  with its own importers, instead of being dropped and its importers counted
  under `base`. The importers `ask uses` lists through a barrel follow the same
  rule.
- b96c892: A test's story holds what its own `afterEach` called, under the hook's line, in Vitest, Jest and Rstest as in a page. It used to open the next test's story as `before the test`, and a test recorded alone lost it.
- eda373c: A test file the change edits is selected by its own source at zero hops, whether or not its record declared that source as a precondition or saw the test whole. Before, such a test was selected only through a precondition row naming its own file, so one recorded without it was skipped when whole and left for the open leg under `--at-distance` when not. A test seen whole that declared the text the change arrives at already ran it and stays skipped; a test the record did not see whole runs when its own file holds that text. `variance select` and `variance run --since` print a `read <file>:` line for every changed file, and `--format json` gives every changed file a reading under `readings`: what the reader made of it, or why no reader was asked of it — the record and the file graph hold nothing about it (`nothing`), it was recorded from a text nobody kept (`stale`), a suite declining relations did not measure it (`declined`), the suite's `ignore` matches it (`ignored`), or its rows, preconditions or importers answered for it (`answered`). Before, the first four were named only in a note that lists three, and the last nowhere. The notes now count each kind and say its remedy, and leave the names to the `read` lines.
- fe853b1: An index written at format 37 is rebuilt once

  Two changes each moved the source index to format 37, one for the lines an
  import is used on and the `implement` members, one for a Rust doc across a
  plain comment. An index written by a build that carried only one of them was
  read as current, so a Rust item could keep no doc or an import no lines. The
  format moves to 38, and the first scan after the upgrade reads every file
  again.
- 050e333: A git-LFS pointer is no longer read as the file it stands for. The text of a source file at a recorded commit, when git holds it as a pointer, is the content `git lfs smudge` gives, and the read fails with git-lfs's own words when it cannot give it. A baseline record that is a pointer is refused as one, by `find`, `describe` and `accept` alike, rather than called a truncated write or written over. `isLfsPointer` and `LFS_POINTER_HEAD_BYTES` now come from `@variance-authority/core`; `@variance-authority/store/lfs` no longer exports them.
- e655689: A Jest project with `automock: true` records coverage: the collector the selection setup file loads is no longer automocked, which left every instrumented setup file throwing at its first probe.
- 9e1e684: Which tests covered a place is asked one way

  `@variance-authority/mcp` no longer serves `variance_source_tests` and
  `variance_changed_tests`. It no longer exports the `SOURCE_TEST_TOOLS` set,
  `sourceTestToolByName` or the `SOURCE_TESTS` served set, `OBSERVABILITY` no
  longer carries the two tools, and `Tree` no longer holds `relations`, which only
  `variance_changed_tests` read. The pair answered `variance covering`'s question
  with a copy of their own that read the record without the commit it was written
  at and without asking whether each test file ran over the file as it is now, so
  one place could be answered two ways. `variance covering` is the answer, with
  `--file`, `--line`, `--function` and `--since`. `variance_distill` still reads
  the execution index over MCP. The skill's MCP, covering and producers
  references, and the `mcp` and `sense` READMEs, send a reader to `variance
  covering`.
- 41a9917: Under `VARIANCE_AUTHORITY_STORY=1`, Jest names the test's own line where a case printed, as it does without a story. The story hears the line where Jest's console writes it, not by wrapping `console.log`, so Jest no longer names the story's wrapper as the place it was printed.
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
- abe4a63: A leg read from `VARIANCE_AUTHORITY_AT_DISTANCE` names that variable in its notes. A test left for another leg now reads "the same run with `VARIANCE_AUTHORITY_AT_DISTANCE=2-` runs them", where it used to point to a `--at-distance` flag the run had no command line for.
- e2a0cac: `variance ask uses` lists a name a package passes on as `export * as ns` where a file imports `ns` by name and reads the name off it, `ns.name` or `const { name } = ns`, marked `(namespace, line <n>)` with the line of the import. The source index records the names read off each named import, so an index written by an earlier version is read again.
- 535b042: `ask symbol` answers a function or an arrow function declared inside another function's body, with the function that holds it — by its name, or by the line it is written at when it has none — and the members of the name beside it, and an export no entry publishes beside a published namesake. It writes out the declarations of the name nearest `--from` first and counts the rest. `ask search` weighs each word of a description by how rare it is among everything the description reached, an integer counted three times over in a name and twice in a doc of the mean length, more in a shorter doc and less in a longer one, never more than in a name, so a name holding the rare words is no longer outranked by every doc that also says a common one; it reads no declaration inside a function. The source index format moves to version 35, and the next scan rebuilds it.
- bfe6e32: `ask search` puts a name that is the question first — as written, then the same name in another case — ahead of names that only hold the word and however few packages import it. `ask symbol` answers a name a file exports and no entry publishes the way it answers a published one: with its kind, its signature and its doc, read off the declaration the export binds — under another name, or through any `export … from` that passes it on — not the raw line it is written on. `@variance-authority/sense` exports `declarationExported`, that declaration with its kind and the spans of its signature and doc, in place of `declarationPassedOn`.
- 575021e: A Vitest 5 run cancelled part-way through a file no longer records that file whole

  When `--bail` or an interrupted watch run cancels Vitest 5, the tests it had not
  reached are marked skipped in their results, not only in their modes. With a
  command-line `--reporter` in place of the seam's, those skips were counted as
  the file's own, so the file was recorded whole and lost the reach of the tests
  the cancel cut. A skip in a run the runner may have cut is no longer an outcome,
  wherever Vitest wrote it.
- eaf5d1d: Under `VARIANCE_AUTHORITY_STORY=1`, a Storybook run with `tests` on writes each story's test story: the code the preview ran for it, in order, with what it printed. A story read twice, in the shared world and alone, is one story.
- fde69ec: `variance ask uses` follows a namespace destructured off a namespace import, `const { ns } = lib` and then `ns.name`, and `const { ns: { name } } = lib`, as it follows `lib.ns.name`. A binding destructured off a module the file holds is that module's value under a local name, as an import binds one, so it is no longer listed as a `[const]` declaration of its own beside the name it takes.
- 446dbe6: A namespace a file imports and exports by its local name, `import * as ns from './x.js'; export { ns }`, is read as the `export * as ns from './x.js'` it is: `variance ask uses` lists `ns.name` read off it in a file that imports `{ ns }`, and `lib.ns.name` off `import * as lib`, and no longer lists the barrel itself as a place that may read the name.
- 72c045c: `variance ask uses` follows a name through a namespace inside a namespace, `lib.ns.name`, and through a namespace passed on as `default`, and says a name an entry publishes only inside `export * as ns` is published as `ns.name`. Every declaration of a name is answered with its own imports, kept apart; and `--file` naming a file that only passes the name on answers for the declaration it reaches.

## 0.21.0

### Patch Changes

- c67dd01: `sense` and `isolator` each carry their own copy of the code that loads a project's Jest transformer, and `@variance-authority/jest-transformer` is no longer a package.

## 0.20.0

### Minor Changes

- 1e5d9df: A case records what the code under test read, beside what the test said. `varianceBreadcrumb(dimension, key, value)` from `@variance-authority/event` returns its value and, under a Vitest, Jest or Rstest run in Node recorded with `@variance-authority/sense`, lays `dimension:key` and the value on the case that made the read; a read made while the test file loads lands on every case of the file. `variancePrecondition` now takes a dimension and a record, `variancePrecondition('flags', { discount: true })`, which records `flags:discount`, and holds any value JSON can hold; the one-name form and the `PreconditionValue` type are gone. `variance covering` prints `read flags:discount=false said true` beside each case and takes `--read <name>[=<value>]` to keep the cases by what the code read. `variance review` splits each changed region's cases by what they read, `flags:express read false by 1, true by 1, not by 6`, and `review.json` gives each case its `reads`. The review handover's breadcrumbs are now called pointers. `@variance-authority/distill` reads the new recorded form.
- 600c158: Add `variance journeys inspect <record> --format text|json` to report stored section sizes by reading only the record's directory. The `recordStorageAt` API exposes the same storage reading without loading section payloads.
- eed3410: `ask search` answers a description by any of its words. When no name or doc holds the query as written, the repository's own names and files that hold any of its stems come back, ranked as before: the most words held first, then the most in the name, then the phrase the doc writes. Before, a name had to hold at least half of them, so a three-word query whose best match held one word was reported as nothing. Their heading now reads "hold words of `<query>`" rather than "hold at least half the words of `<query>`". Installed packages still answer only when they hold half the words. A name holding fewer than half the stems, which this section did not hold before, is left to the loose reading when that reading reaches it by every word, as it was before. So `cache entriee magazie` still offers `cacheEntriesMagazine` loosely however many names holding `cache` this section shows. The rows this section shows hold every word any of its names holds, so `mermaid chart palette` shows the one name holding `mermaid` however many holding `chart` sort before it — the heading ends "a row holding each word is shown however it sorts" — and a doc is read for the phrase only when its name can be shown.

  When those names, or the ones the loose reading adds, follow, the answer opens with "No name in this repository, nor the doc of one, writes `<query>` as typed. The nearest follow." instead of "Nothing in this repository is named or documented with `<query>`". With `from`/`to` it opens with "No name in reach of that start point, nor the doc of one, writes `<query>` as typed", still says to ask again without `from`/`to`, then gives the nearest in reach. The *nothing* line still opens an answer that has nothing of the repository's own to show.

  `declaredDescribedOf` no longer takes `needed`: a declaration or file answers when it holds any of the stems asked.
- 4c63d9b: Each stage of test selection can be asked alone, over an open record and with its inputs as values: `testsLoadingFromView` answers a list of paths with every test that loaded them, `testsEnteringFromView` answers ranges at `region-use`, `function-use` or `file-use`, and `routesFromView`, `testsDeclaringFromView`, `graphReachFromView`, `importersFromView`, `dependsReachFromView` and `readRowlessFromView` answer the other stages. `changeOfFiles` and `changeOfDiff` build the change they read, `changeOfPaths` cuts it to some of its files, `ignoredChange` cuts it by a suite's `ignore`, and `narrowByChangeFromView` calls the same stages in order, as `narrowByExecution` does, so a stage asked alone answers as it does inside the whole. No stage reads git; the checkout is read only through `root`. A change that names lines and no hunks is charged by its lines: no parser reads it, and no declaring test counts as having run the text it arrives at. Asked by hand, the stages give the composition's answer when each takes the part of the change it reads there, cut by the suite's `ignore` first; each walking stage then reads the precondition table again, where the composition reads it once.
- 6e7a3a0: `withTestSelection` from `@variance-authority/sense/vitest` runs under Vitest 5, and the peer range now includes `^5.0.0`. The case runner reaches Vitest 5's `TestRunner` through `vitest` itself, and asks Vitest's own manifest whether it ships `@vitest/runner` rather than taking whichever copy resolves. A module the seam probes is kept out of Vitest's file-system module cache, which Vitest 5 turns on by default and Vitest 4.1 offers as `fsModuleCache`: a cached module skipped the probe and the record refused it as a module without a source identity.
- 2f7454c: `@variance-authority/sense/side-effects` answers which modules their package's `sideEffects` names, from the reader test selection uses: a pattern, a list or `true`, and a source matched as the output its `tsconfig` builds.
- 67d448a: A story names every declaration and branch it went through by its coordinate, `at`: `src/cart.ts#Cart/removeItem/if#0/then`, and `src/route.ts#handle~2/if#0/then` inside a second declaration of one name. A story now finds its modules' regions in the record beside it, so its places are no longer left as bare files, two declarations of one name stay two places, and a comparison meets one region across two texts of its file.
- c19599a: A suite in `variance.config.json` can list `ignore` globs. A changed file that matches selects none of that suite's tests by its regions, imports or `before` — only a test that declared it, as a precondition or through a `/// <depends>`, still runs — and `variance select` lists it as `ignored`. `variance run --since` reads the same list for the suite it runs for, and its notes name the file. A `!` glob takes a file back out. This lets a unit suite under jsdom skip changed stylesheets and images, such as `"ignore": ["**/*.css", "**/*.png"]`, while a visual suite over the same components still selects on them.

### Patch Changes

- 1712a85: A `varianceBreadcrumb` call whose dimension or key makes no `dimension:key` — not a non-empty string, or a dimension holding `:` — is recorded as a misuse, a fact of its own beside what the case said and what the code read, and never as a read. It was recorded as a read named `:<dimension>:<key>`, which `covering --read` and `review`'s split treated as a key. A misuse is kept once per argument and value given, at its first site, as a read is once per key and value. `covering` prints `misused varianceBreadcrumb at <site>: the key 7 is not a string` after the reads, `review` names it after a region's split by what the code read with the number of cases that met it, and `review --format json` gives the case `misused: [{argument, value, site, level}]`, an array or an object given by its kind alone.
- 7c927f3: `ask uses` finds more names read off a module object your code holds by an import or a written type. It now counts `typeof ns.x` and `ns.T` in a type, a read off a default import, `import type` ones included, and a read off a value a cast or an annotation types as `typeof import('./x')`, a cast written in place among them, directly or through a top-level alias, and `M['x']` off such a type. A bare `typeof import('./x')` no longer counts as using every name the module exports, and what a call returns is left to TypeScript, so a mock factory that spreads `await importOriginal<typeof import('./x')>()` no longer lists the test as reading every name: the reader does not tell which module that value came from. CommonJS is read on a best-effort basis: the static keys of the object `export =` or `module.exports =` assigns at the top level are exports when every key is spelled, naming a declaration there is no longer listed as a use of it, and a read of one through a default import is marked "through `default`".
- 027e408: Store last-run case membership as references to the record's case index, reducing records with long case names while preserving exact membership across partial runs and shard folds. Existing records remain readable.
- f0284c4: Include the configured loader chain in Rspack and Webpack source-map refusals, and explain how upstream transforms preserve their input maps.
- 54efbd1: New package `@variance-authority/jest-transformer` loads a project's own Jest transformer the way Jest does — resolved from the project or where `jest-config` finds it, required or imported, built by its `createTransformer` — and answers which files Jest calls tests, for a transformer that runs around it. The Jest transformers of `@variance-authority/sense` and `@variance-authority/isolator` both reach the project's transformer through it. Sense's now calls the wrapped transformer's methods bound to it, so a class-based transformer that reads `this` keeps it. Both hand the wrapped transformer the options its own entry gave, and `{}` when it gave none, never their own. Isolator tests a `testRegex` against the path as the runner spells it, as Jest does, rather than with its separators turned to `/`.
- aea8ff0: A changed file the record holds no row for, whose exports the reading cannot name — a CommonJS module's `module.exports` — is answered by its nearest measured importers instead of selecting nothing. `variance select` prints it as `unread (it names no export to follow)`.

## 0.19.0

### Minor Changes

- 16f48c1: `variance covering` no longer reads a case precondition against a `names.axes` axis. `--where` filters by what a case recorded and nothing else: a case that recorded nothing for a name is not read at the axis's base, a value the axis does not list is not reported, no twin is printed, and the JSON answer has no `twins` and no `where.outside`. `covering` no longer reads `names` from `variance.config.json`. `@variance-authority/sense/test-selection` no longer exports `caseTwins`, `outsideVocabulary`, `CaseTwin`, `OutsideVocabulary` or `CoveringCaseNote`, `formatCoveringChange` takes no note, and `heldValues` takes no grammar.

## 0.18.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.17.1

### Patch Changes

- a438b9a: Accept typed Playwright configurations without casts and preserve their custom fixture types. Return a mutable loader tuple from `testSelectionRule` so it can be used directly in Rspack rules.
- 5615026: Record configured custom Jest environments that import workspace modules before test setup. The host collector is installed before the environment loads, its CommonJS dependencies become test preconditions, and modules imported again inside a test retain their measured coverage. Environments without an observable dependency registry are refused instead of recording incomplete inputs as complete.

## 0.17.0

### Minor Changes

- 8c9a43c: A test file can record which files it loaded, with one line per module

  Set `mode: 'loads'` on any seam — Vitest, Jest, Rstest, the Node runner or
  `testSelectionProbes` — and no module is cut into regions or probed. Each one
  runs with one call added after its own text, `globalThis.__VA__.m("<id>")`,
  which imports nothing. The run keeps one entry per test file and no cases, and
  a change to a file selects every test file that loaded it. On a suite of 925
  test files that take 66.8 s, `loads` adds 1.9 s.

  A run digests the files its test files ran under once, in the native addon,
  rather than once per test file.
- 303bfa8: `kept(selection, discovered, name?)` from `@variance-authority/sense/test-selection` names the test files a seam runs: those the runner discovered, less those the selection skips. `name` says each of the runner's own handles as the selection names files, and the Vitest and Jest seams both keep files by it. A file the record never saw, or never held whole, is kept.

### Patch Changes

- ba37885: An edited test file is no longer selected again after it ran green

  A test file you edited was selected on every run until the edit was recorded over a clean tree, and a commit of edits that had already run green selected them all once more. Selection now compares the text each test recorded for its own file and its declared setup files with the text the diff arrives at, and skips a test that already ran that text. `variance select` reads such a file as `none (the record was taken over this text)`.

  The decision is per test: where two tests declare one setup file and only one of them ran the text there now, the other is selected alone. `testsGovernedBy` takes the digest each name arrives at as an optional third argument, leaves out a test whose row records it, and returns the names held only by such rows as `ranOver`.

  A run records a test incomplete when its test file or a declared setup file was written while the run ran, and a test whose declared setup file was written since the process started: a runner reads its configuration and what that imports once per process, before a run announces itself. The run reads those texts when it ends, so the text it would record may not be the one the test ran, and the next selection runs that test again rather than skip an edit nothing ran.

  A Jest or Rstest run with a name filter (`-t`) records a file whole only when every case in it passed: the filter reports the cases it left out as skipped, and one of them may be the edit. Rstest's filter is read as each cycle ends, so watch mode's `t` counts. Vitest already read its filter this way. Rstest judges a write from when the run was made rather than from the start it announces, which comes after its bundle has read the files.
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
- a55d6bc: A comment, type or formatting edit no longer drops the tests recorded for the file

  After an edit to a file that changes nothing that runs, such as a comment, a type or formatting, the record dropped every test that loaded the file, and `variance review` reported its regions as no longer run. Those tests are now kept. After an edit that changes only function bodies, the tests that loaded the file are kept at its top level, and the tests of the changed bodies are dropped as before.

  When a run of some tests updates the record, the tests that did not run keep their cases on the regions they ran:

  - Two callbacks with the same name, such as two `useEffect` callbacks, no longer swap cases when the two versions of the file have a different number of them. A callback that cannot be told apart takes the cases of the function around it.
  - Deleting a branch no longer drops the cases of the file's top level, even when it renumbers the branches after it.
  - When a run cut a file without a region the record held, a test that ran that region is owed a run, unless it also ran the region around it, which keeps its cases.

  When shards of one run cut a file two ways and are combined onto the build's cut, a region the build's cut cannot place in a shard's row, such as a callback that cannot be told apart from a same-named one or a branch numbered another way, takes none of that shard's cases, nor does any region inside it, and the shard's tests that ran it or the region around it are owed a run. A region the shard's writer did not cut takes that shard's cases from the region around it.

  `variance coverage` and `variance covering` no longer report a test file as no longer running a region when the test did not run since that region's file changed. They count such a region as unmeasured. A runs record beside the record that is there and cannot be read is refused, naming it, rather than read as if every test had run.
- 1f574c1: The selection skill and the docs now say which `precision` each recording `mode` can answer and what each mode adds to a run: `'loads'` answers `file-use`, `'entries'` answers `function-use`, and `'presence'` answers `region-use`. They also list `cadence`, `continuations`, `placement` and `unprobed` alongside them. Before this, the skill said recording was the same at every step.

## 0.16.0

### Minor Changes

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
- a09615a: A fresh CI checkout is not given a mainline record its runs cannot be laid over

  `layMainline` copied the mainline's record into a fresh checkout's own layer
  whenever this build could open it. A record written under other probes opens,
  but no run of this build can be laid over it, so in a pull request that changes
  the instrumentation, every run that landed on the copy failed with "this run
  cannot be laid over the record". Now `layMainline` takes the probes of the run
  that lands next and copies nothing when the record was written under other
  probes. It returns that record as `passed`, and `mainlinePassedOver` prints the
  record and both probes. The suite then has no base: it runs whole, and its
  coverage is printed without a comparison.

  `foreignProbes(record, run)` in `@variance-authority/sense/test-selection` makes
  the check the lay makes first. It returns the probes a record was written under
  when a run under `run` cannot be laid over it.

  **Breaking:** `layMainline(root, mainline, instrumentation, options?)` takes the
  run's probes as its third argument, before `options`. Pass `undefined` for a
  landing that lays no coverage. It returns `{ laid }` with the path it laid,
  `{ passed }` with the record it passed over, or `undefined`, where it returned
  the path or `undefined`.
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
- 09f60c8: A reach walks type-only imports unless you name the runtime edges

  `dependentsOf`, `dependenciesOf`, `affectedBy` and `carried` in
  `@variance-authority/core/relate` now walk every edge kind, `type` included,
  when you pass no `through`. A type-only import is still a dependency: a changed
  type can break the file that imports it, and the walk said nothing about that
  file. Test selection asks what a run loads, so every selection walk in Sense and
  the CLI passes `RUNTIME_EDGES`, and what it selects does not change.

  If you called one of these and relied on `type` edges being left out, pass
  `{ through: RUNTIME_EDGES }`.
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
- b94d0f7: A repository says which `tsconfig` governs resolution, or that none does

  `"typescript": { "tsconfig": … }` in the root `variance.config.json` takes
  `"auto"`, the default, which reads the config that governs each file; a path
  from the repository root, which reads that config and the projects it
  references; or `false`, which reads none, so a scan follows no `paths` and adds
  no `customConditions`. A scan, the source index and the taint graph all read
  it, and `tsconfig: false` is accepted by `scanRelations` and `resolversFor`
  too.

  `variance doctor` names the configs in the repository that ask for `paths`,
  `baseUrl` or conditions, those that can govern the directory it runs in first, and suggests
  `false` only when none in the repository does.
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
- f57cda9: A worktree is not seeded from a record its runs cannot be laid over

  A new worktree's first record of a suite was copied from the mainline record
  last fetched on this machine, or else from the primary checkout's, whenever this
  build could open it. A record written under other probes opens, but no run of
  this build can be laid over it. So every run in the worktree failed with "this
  run cannot be laid over the record", and deleting the copy did not help: the
  next run copied it again. Now a base written under other probes than the run's
  is passed over for the next one, and the run prints which record it skipped,
  the probes it was written under, and the probes the run records under. When
  every base is skipped, the run starts the worktree's record from nothing.

  **Breaking:** `seedTestCoverage(file, root, instrumentation, cacheRoot?)` takes
  the probes of the run about to land as its third argument, before `cacheRoot`.
  Pass `undefined` for a landing that lays no coverage, which can be laid over a
  base under any probes. `Seeded` gains `from: 'nothing'`, and the `primary`
  variant can carry `passed`, the mainline record it skipped. Each skipped record
  is a `PassedOver`: `{ file, instrumentation, run }`.
- 9b95dc1: A shard takes whole files in every runner, and is balanced by file count without times

  Under `--shard k/n`, a Playwright config wrapped by `withTestSelection` now
  places each spec file whole in one shard, by the time it took on the last
  recorded run, as Vitest and Jest shards are placed. Playwright's own split,
  which under `fullyParallel` divides a file's tests between shards, does not run.
  The reporter places the shard in `preprocess`, after `--project`, `--grep` and
  `.only`, and prints one line on stderr:
  `variance-authority: shard 1/2 by file count: 2 of 3 files; no times at …`.
  A file several projects run, or `repeatEach` repeats, goes with all its copies
  to one shard; setup and teardown projects are not placed, and a project with no
  file in the shard is left out whole. Playwright runs a setup project in every
  shard that needs it, so combining the shards' records refuses its files as run
  by two shards. `PWTEST_SHARD_WEIGHTS` is ignored for placement, though
  Playwright still validates it.

  This needs Playwright 1.62 or newer. `withTestSelection` refuses a run that asks
  for a shard, by `--shard` or by `shard` in the configuration, when the
  configuration is evaluated, before any test starts: on an older Playwright with
  `variance-authority: refusing shard k/n: Playwright <version> would split it
  test by test, …; placing whole files needs Playwright 1.62 or newer`, and when
  a `--reporter` on the command line replaces the configuration's reporters
  without naming `@variance-authority/playwright-test/reporter`, by that
  specifier or by a path that resolves to it. The version is the one the
  configuration's directory resolves, from `-c`/`--config` or the working
  directory. A configuration that names the reporter without `withTestSelection`
  is not refused. A run with no shard runs as before.

  When the record has no times, or none for the files collected, a Vitest, Jest
  or Playwright shard prices every file the same and places them by the same
  rule, so the shards are balanced by file count and none is left empty while
  there are as many files as shards. The line reads
  `shard k/n by file count: <m> of <n> files; <why>`, in place of
  `split by the runner, by count: <why>`. A file the runner hands in more than
  once, for each project that runs it, is placed once at its recorded time, which
  already sums every project, with every copy in one shard.

  `place` in `@variance-authority/core/shard` is where that rule lives: with
  nothing recorded, every group weighs one and is placed longest first on the
  least-loaded shard like a timed one, ties broken by key in code-unit order and
  then by the lowest shard. Its `by` reads `count` rather than `checksum`, and
  its `cost` and `load` are always present, one per group when placed by count.
  `variance run --shard` and `variance collect --shard` place stories and routes
  by the same rule, and a subject another shard owns reads
  `assigned to shard k/n by count, …`.

  A Jest or Vitest configuration wrapped by `withTestSelection` and evaluated
  under `--shard` gets `passWithNoTests: true` unless it sets `passWithNoTests`
  itself, so a shard left no file, because there are fewer files than shards,
  passes as it does under Playwright. Vitest 4 refused such a run before any file
  was placed. An unsharded run that finds no file still fails.

  `shardOf(files, shard, times)`, `landingTimes(record, options)` and
  `shardArgument(argv)`, which reads the `--shard k/n` a command line asks for, are exported
  from `@variance-authority/sense/test-selection`, for a seam that places a shard
  by the same rule.

  A Vitest, Jest or Playwright shard that cannot read the record its times come
  from now fails before any test runs, with
  `variance-authority: the times this shard is placed by could not be read, …`
  and the reason: a share that did not answer or answered with what does not
  read, a record that is there and does not decode, or a CLI that throws as it
  loads. It used to place by file count, beside shards that may have read the
  times. A record that is not there, a share that holds none or is not
  configured, and a CLI that is not installed still place by count. An unsharded
  run reads no times and runs as before. `variance shards` fails the same way.

  **Breaking:**

  - A Vitest or Jest shard with no times is placed by file count, in code-unit
    order of path, not by your sequencer's `shard`. Your sequencer still sorts
    each shard.
  - A Playwright run below 1.62 that asks for a shard is refused. Upgrade
    Playwright, or run without `--shard`.
  - A sharded Playwright run whose `--reporter` leaves out
    `@variance-authority/playwright-test/reporter` is refused. Name it in
    `--reporter` too.
  - `variance run --shard` and `variance collect --shard` with no recorded costs
    place each file by count, not by a checksum of the file and the shard. The
    shards are balanced, but adding a file can move others to another shard.
    A collection part's `assignment`, and the `assignment` in the provenance of
    the suite index merged from it, read `count` where they read `checksum`. An
    index that reads `checksum` still opens. `variance collect merge` refuses
    sharded parts an earlier version cut by checksum; collect every shard again.
  - A sharded run whose share does not answer fails rather than placing by
    file count. Run the job again, or hand every shard the record fetched once.
- 01f4166: Shards that describe one text two ways fold

  A shard that loaded a module cuts it under this build; one that did not
  carries the row from the record its run was laid over, cut by an older build.
  Over the same text the two could disagree on a region, and the fold refused
  the whole landing with `region N is described differently`. The fold now
  names those modules, cuts each again in the checkout's text, and carries every
  shard's crossings onto that cut by address. A test whose crossings have no
  place in the cut is owed a run. A module the checkout holds at another text,
  or not at all, is still refused, naming the file.

  **Breaking:** `combineRecords(shards, output, root)` takes the checkout to cut
  the disputed modules in.

  `landSuite(cwd, shards, suite)` lands a sharded suite's shards on its record
  as `variance journeys <shards> --suite` does and returns the landing summary
  alone, without the reading: what a CI fan-in prints.
- a68bd0f: A story names React objects by React's own word

  Add `@variance-authority/react/story` to a suite's setup files, and a story
  shows a context, a memo or an element it was handed as `react.context`,
  `react.memo` or `react.transitional.element`, read from the `$$typeof` mark
  React gave it. Without it, each is an `Object`.

  Sense's story tap knows no framework. It asks the functions a realm puts in
  its `Symbol.for('variance-authority.story.kind')` array what an object is, the
  first that answers a word names it, and one that throws is passed over.
- d7f8b72: A story's execution record now says where the browser spent it, timed by the page: `prepare` for the preview's load, paid by the first story read on a document and 0 for every later one; `collect` for importing the story's file and unmounting the story before it; `cases` for the render through `afterEach`. `collectStory` returns them as `timing`, and `watchStoryTiming` starts the page's watch; the collector's page agent runs it.
- 76b6afc: A story shows what each function was handed

  Every function step of a story now lists the values its parameters were bound
  to, as `» handed cents=500, quantity=1`, and every case that went through a
  module opens with what its top level declared when it loaded, as `» holds
  Theme=ref1 Object, Panel=ref2 function Panel`. A primitive is shown as it is, a string in quotes
  on one line and cut to 40 characters. An object is a ref and its kind —
  `Object`, `Array(3)`, `function Panel`, `class Till` — read
  without calling any of its getters, and never its contents. One ref is one
  object for the whole run, so an object handed down from one component to
  another carries the same ref at both. `--compare` compares a handed line as it
  compares a printed one, with each ref's number left out, since a run numbers
  objects in the order it meets them. These lines have a budget of their own and
  never crowd out what the code printed.

  The instrumenter emits one dormant call per function entry and one per module:
  `__vaL&&__vaL(region,"a,b",a,b)`. Only the story tap answers it; on any other
  run it is a read of a module variable and a branch not taken. Generators are
  left alone, and return values are not captured. Function directives such as
  `"use strict"` stay ahead of the call. Recordings are unchanged: blocks keep
  their identity, so the instrumentation id stays, and the probe recipe digest
  moves with the emitted code.
- a4a44cd: A suite declares how precisely selection skips its tests

  A suite in `variance.config.json` takes `precision`, one of `file`, `symbol`,
  `file-use`, `function-use` and `region-use`, coarsest first. At `file` a test
  runs when it imports a changed file through the graph; at `symbol`, when it
  imports an export the change moved; at `file-use`, when it loaded a changed
  file; at `function-use`, when it entered the function a changed line is in.
  `file` and `symbol` also run every test `file-use` runs, so each step runs
  every test a finer one does. The
  default, `region-use`, is the region reading every suite already had. Recording
  is the same at every step, so a team that starts coarse moves finer by editing
  one key.

  `file` and `symbol` read the import graph, so a suite declaring
  `"relations": false` cannot declare them and the config is refused, as is any
  other value. `narrowByExecution` takes the step as `precision`,
  `PRECISION_STEPS` lists them, and `byRelations` says whether one reads the graph.
- add7c98: A recording keeps where each test file's time went, and `variance distill` shows it

  Beside its duration, each test file now carries the time it spent in five
  phases: readying the file in its worker, the test environment, the setup
  files, collecting the file — importing it and everything it loads — and its
  cases. Vitest reports all five. Under Jest, `perfStats` times the environment
  and the setup files, and the setup module marks where collecting ended, so the
  rest splits into collect and cases.

  `variance distill` over a folder, a suite or the repository sums the phases of
  the test files it reads, gives each its share, and names the files whose
  loading took over ten times as long as their cases: the files where what a
  test imports, not what it checks, is what the run pays for.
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
- 7768493: `variance covering` answers a run of lines and a scope, and says when an answer is at file grain

  `--line 40-60` asks which cases entered a run of lines. It lands on the
  regions an edit to those lines charges, the same ones `variance select` reads.
  `--function Cart` asks about a class or any other scope: every case that entered
  a recorded function under it, such as `Cart/total`. The `variance_source_tests`
  MCP tool takes a scope the same way.

  An exact `--function X` now also answers the callbacks recorded under it, as
  `X/…`, since they run inside `X`.

  A line whose edit charges the module's own region is answered with the cases
  that loaded the file, and the answer now says it is at file grain: `At file
  grain` in text, `grain: "file"` in JSON. That is a module-level statement, and
  also the first or last line of a top-level function, which selection charges to
  the module as well. In a run of lines, the lines at file grain are listed in
  `fileGrain`, and the lines no recorded region holds, such as imports or types,
  in `outside`. In a run asked against edited text, the lines written since the
  recording are listed in `written` and left out.

  `--hops` measures a run of lines and every `--function`, exact name or scope,
  from the file: a hop runs from the file to a test file.
- 1741299: Distill reads its records in the native addon

  `variance distill` over a whole suite read every test file's coverage rows and
  case index as objects, which a suite of tens of thousands of test files cannot
  afford: one of about 30k test files ran for most of a minute and several
  gigabytes of memory, and a larger one did not finish. The sense addon now reads
  each record once into what the question needs — per test file the modules it
  loaded, per module how many of its cases entered it — and answers the scope,
  one test file, and the import behind each module no case entered, in columns.
  On a synthetic suite of that shape a whole-suite reading takes a few seconds
  in place of most of a minute, and every output there is the same, byte for
  byte. Outputs change only where a function is run while its module loads, as
  the fix below says. `--file` still opens the whole record, a fifth of a second there, and reads the
  file graph, about a second more, only when a module no case entered needs its
  import named.

  Breaking: `distillFile` and `distillScope` take the record's bytes as `record`
  and the file graph as `relations`, in place of the decoded `coverage` and
  `execution` and the `imports`, `lazy` and `republishes` callbacks; drop
  `execution`, since the cases and the regions a charge reads come from `record`.
  `scopeRows` reads the scope, and refuses one it cannot read, when it is called,
  and makes each row as it is reached. They require the addon, and throw naming
  why where it did not install.

  Fixed: an import referenced in a function the importer calls while it loads
  is read as one used at load, and never proposed as a `jest.mock`. Over a record
  whose case index is in the set spelling, such a function was charged as if no
  case ran it, since that spelling keeps a run at load as a flag that names no
  case, and distill could propose a mock that breaks the test; the same held
  over the row spelling where only another test file's case ran it while
  loading. A run at load is now read as this test file's, whichever file's case
  made it.

  A record whose case index is in the row spelling, which no current writer
  emits, is converted to the set spelling as it is read, and needs nothing from
  you. Which spelling is written does not change. A record whose module says it was instrumented and has no regions, or
  the other way round, is refused, as reading its coverage already refused it.

  `readDistillRecords` and `rankDistillCauses` are exported from
  `@variance-authority/sense/test-selection`. The records answer `cases` and
  `regions` for one test file, and `NativeDistillRegion` is the region they
  answer; `rankDistillCauses` orders a test file's load causes as a scope's
  reading orders them, so one test file's reading and a scope's rank them alike.

  `variance distill --format jsonl` makes each row as it writes it, and `json`
  writes its answer as it serializes it, a piece at a time. A reader that closes
  the pipe early, `| head`, ends the command quietly with exit 0.
- e6afc58: One recorder for every visual subject

  `@variance-authority/sense/journal` exports `createSubjectRecorder`, which keeps
  one row per subject of a visual run with the page and every head joined, and
  `driveJourneys`, the driver's listener, cookies and settling wait. The
  Storybook collector records through the first, the Playwright fixture through
  the second, so a story, a page and a test file record their journeys the same
  way.
- 8b189b9: Place the probes ahead of your transforms with `placement: 'before-transforms'`

  The probes go in after your transforms by default, so a compiler that reads
  syntax never reads one. That costs a second parse and the map back to each
  file. A unit-test run whose transforms only strip types or JSX can skip both:
  `placement: 'before-transforms'` places the probes in the file as read, with
  one parse and no map. It means the same on the Vitest, Jest and Rstest
  `withTestSelection`, on `testSelectionProbes` and `testSelectionRule`, and as an
  option of the Storybook addon. With Compiled, React Compiler or another compiler
  that reads syntax in the run, keep the default: nothing detects them for you.
- d39dbc4: A build-time compiler reads your code, not the probes

  Every seam probed a module before your own transforms ran, so a compiler that
  reads the syntax it compiles saw a probe where your code was. Compiled could not
  extract the styles of a `styled` call that takes a function, and silently turned
  a dynamic prop into a runtime CSS variable, so the recorded build was not the
  build you ship. React Compiler restructured probed components the same way.
  `testSelectionProbes` and the Vitest, Jest and Rstest seams now place the
  probes after your transforms: in Vite at `enforce: 'post'`, in Jest
  around the transformer you configured, in Rstest with a second loader at
  `enforce: 'post'`. Each module is still cut from the file on disk — named after
  it, digested as its text, placed on its lines — and the probes are written into
  the transformed text where the transforms' combined map carries each region.
  A plugin of yours whose `transform` is ordered `post` and listed after
  `testSelectionProbes` would run after the probes and read them, so the run
  stops when the configuration resolves, naming it: list it before the probes,
  or set `placement: 'before-transforms'`. A plain `transform` at `enforce: 'post'`
  runs ahead of the probes. The plugin's `transform` is now an object hook,
  `{ order, handler }`: code that calls it directly calls `transform.handler`.
  Under Rstest the second loader's rule goes first among the rules, after
  `tools.rspack` has run, so it runs after every post loader of yours.

  A `vite build` that writes no source map, Vite's default, still places the
  probes where your code went. Vite reprints a module that reads
  `import.meta.env`, `process.env` or a `define`, and hands its map on only where
  the build writes maps, so `testSelectionProbes` turns maps on for the
  transforms, as `hidden`, and takes the map of each chunk and asset back out of the
  bundle: the build writes what it wrote without the probes. A `.map` file
  another plugin emits stays.

  `instrument()` answers two more fields: `module`, whether the text imports or
  exports, and `headerAt`, where the header starts past the directive prologue.

  A region can now be recorded as running when it did not. A region the map
  gives no code of its own is recorded running when the function holding the
  code in front of it is entered, or when the module loads, and a compiler's own
  map can widen a region too: React Compiler's sends the code after an early
  `return` to the component's entry, and its `c()` cache call maps to the
  import, so a probe fires on every render. An import of a variant of a file,
  such as `?raw`, that no map leads back from is recorded as the file loaded.
  Each selects a test it did not need to. None leaves out a test that ran the
  region, as long as a transform that returns `map: null` moved nothing on any
  line: one that moves code along a line, with no transform after it that writes
  a map, places the probes at the columns the file had.

  These stop a run that went through before, each with an error naming the file:

  - A file your transforms rewrote with a map that leads back to no source that
    is the file, that carries a text for the file other than the file on disk, or,
    for a file with more regions than the module's own, that holds no mappings. Have the transform write its map against the file it
    was handed.
  - Under Vite or Vitest, a plugin ahead of the probes whose `transform` or
    `load` rewrote a file and returned no source map, named, and one whose
    `transform` returned `map: null` and changed the file's line count, other
    than by appending to it. Return its map, or `map: null` when no position
    moved.
  - Text your transforms wrote that the instrumenter cannot parse, from a file
    it can.
  - A file the probes cannot read for any reason other than its absence, such
    as `EACCES`, with the reason.
  - Under Vitest, a test file the run cuts whose `load` hook rewrote it, named
    by the hook's plugin. Any other file a `load` hook rewrote goes on to the
    probes, which place it through the map the hook returned.
  - Under Rstest, a file that reaches the second loader with no map: leave
    Rspack's `devtool` writing source maps, as Rstest sets it.
  - Under Rstest, a configuration assembled by hand that names
    `@variance-authority/sense/rstest-loader` and not the new
    `@variance-authority/sense/rstest-after-loader` fails at the first file, or,
    where Rspack lists no loaders, when the run ends. Add the second loader at
    `enforce: 'post'`.

  Four cases still meet the probes before your transforms: a file that names its
  own source map, such as a built package, under a Vite dev server, Vitest or
  Rstest, and under Jest where the transformer composed that map; a file under a Jest transformer that rewrites it and returns no map, or
  a map that leads elsewhere, which transforms it twice and now warns once per
  transformer, by name;
  every file under Vitest browser mode; and a test file, whose lines are marked
  for its cases first.
- a4ebdd9: Probe a build Rspack or webpack bundles, with no test runner

  `testSelectionRule()` from `@variance-authority/sense/journal` is the rule that
  records what a page bundled by Rspack or webpack executed: a Storybook, an
  application under Playwright. Loaders of one `enforce` run right to left, so
  where you list it decides what runs around it: by default it runs at
  `enforce: 'post'`, so list it first in `module.rules`, ahead of your own post
  loaders; with `placement: 'before-transforms'` it runs at `enforce: 'pre'`, so
  list it last, after your own pre loaders. By default it runs after SWC,
  Babel and an extractor such as `@compiled/react`, so no compiler reads a
  probe, and places each probe through the source map the loaders before it hand
  on. Each probed module takes the page collector — an `import` at the end of a
  module, a `require` after a CommonJS script's directives, so the script stays a
  script and a `"use client"` or `"use strict"` stays first; a file recorded as
  loaded rather than probed, which the instrumenter cannot parse, takes it on a
  line of its own near the end, between the text the loaders wrote and the mark,
  so it loads before the mark runs — and a driven page
  needs nothing else. It takes `root`, `mode`,
  `include` and `placement` as `testSelectionProbes` does under Vite; the loader
  itself is `@variance-authority/sense/probes-loader`. With the default
  `include`, the rule excludes `node_modules`; an `include` you give is the
  rule's own condition, so the loader runs in a worker as well.
- 95a5865: `variance select --format json` says why each test file runs

  `ground` names the reading the answer came from: `read`, or the reason none was
  made (`no-journal`, `no-coverage`, `no-diff`, `no-install`), or `before` with
  the changed files that moved what the suite rests on under `rests`. When the
  record narrowed, `selected` lists each test file the change reached with the
  positions of its reasons in `reasons`, which names each changed region,
  precondition, reader or importer trail once, however many test files it
  selected; a journey file's reading names no reasons and carries neither list.
  `incomplete`, when the record keeps one, lists the recorded test files not
  observed whole, which run whatever changed. `install.files` names each file a
  bump or a moved manifest changed whole, with `through`, the chain from the
  bumped package, so a region reason on a file the diff never touched joins to
  the bump that reached it.

  `ExecutionNarrowing.because` is absent from a journey file's reading, which
  names the tests it reached and not why, where it was an empty list.
- 044a970: Shard records combine natively, with `variance journeys combine`

  Compared with 0.15.0, the last release.

  `variance journeys combine <shard.bin>... --into <record>` writes the one
  record an unsharded run of the shards would have written: coverage, case
  index, last-run layer and Eyes, folded in the Sense native addon from the
  shards alone. It reads no checkout and waits on no source index, and the
  record is the same bytes whatever order you name the shards in. It prints a
  summary line, `journeys: combined <n> records into <record> (<tests> tests,
  <modules> modules, <crossings> crossings, <cases> cases, recorded at
  <commit>)`, then the shards whose read it did not check, and the files two
  shards cut into different regions.

  `variance journeys <shard.bin>... --into <record>` combines the same way, then
  lands the combined record as the one run it was, reading its columns rather
  than decoding it, and lays it over the record a previous run left in one pass.
  Sixteen shards of a 200,000-module suite, where 0.15.0 ran out of heap after
  22–26 s at 4.6–4.8 GiB, now combine in 3.8–4.2 s and land in 4.0–5.3 s, all
  under the 600 MiB peak the scale gates fail above, on an Apple M4 Max.
  After the landing, `journeys` reads the landed record to report journeys, and
  at that scale the reading still runs out of heap, as it does in 0.15.0; a CI
  job that only combines runs `journeys combine`.

  The landing lays over that record and never rewrites the cached base a
  worktree reads through: in a worktree, `variance journeys --into` refuses the
  primary checkout's record, and `writesBase(layers, file)` says whether a path
  is that record.

  `combineRecords(paths, output)` in `@variance-authority/sense/test-selection`
  writes the record and returns `CombinedRecord`: the counts, the commit, the
  files two shards' indexes cut differently, the record every shard's selection
  read (`read`) and the shards whose read it did not check (`unchecked`), and
  one `CombinedShard` per shard
  named, with its path, commit, files, and whether it measured coverage and
  kept cases. A shard that observed nothing, as a shard job that ran no test
  writes, adds nothing, and must still have read the record the others did. `openTestCoverage` and `TestCoverageView`, `recordedRun`, `RecordedRun`,
  `landedCoverage`, and `followRowsIn` are exported for a
  landing that reads a combined record's columns instead of decoding it, and
  `recordBase(previous, commit, covered, read?)` and `recordDigestAt(file)` for
  one that names where it started.

  Every writer lays a run over a record through the addon: the runner's
  teardown, the milestone repin (which rebuilds a checkout's record on a newer
  mainline snapshot, keeping the tests the checkout ran) and the shard landing. Recording coverage
  over an existing record now needs the native addon, which ships prebuilt for
  macOS arm64, Linux arm64 and x64 with glibc, and Windows x64; on another platform it runs only from a source checkout built
  with a Rust toolchain. Joining two readings of one file —
  two cuts of its regions, as a run that edited it holds — needs the addon too,
  in any run.

  `variance journeys stitch` joins the parts of one case over the regions each
  part crossed: each region keeps the line of the part that crossed it, the
  case's own crossing before a hook's, then the earlier line. The last part's
  lines used to replace the others'. It carries case lines and durations into
  the stitched artifact, and refuses a part whose lines hold no line for a
  region it crossed, and a case whose lines stand on a file two parts cut into
  different regions.

  On macOS and Linux the addon returns freed blocks of 4 MiB or more to the
  system, so a native call that decodes large buffers one after another holds
  the largest of them, not their sum. With the system allocator alone, the
  combine above peaked at 0.84–0.98 GiB and the landing at 0.59–0.98 GiB.

  Nothing in a CI workflow changes. The cached record is restored as before, by
  the `actions/cache` step keyed
  `variance-${{ runner.os }}-${{ runner.arch }}-${{ github.sha }}`, and a record
  0.15.0 wrote is read and laid over: format 10, 9 (no cases) and 8 (no
  durations). What changes is the record a run writes, below.

  **Breaking:**

  - Every record a run writes names the record it started from, in a new
    `run.base` part: the `sha256` digest of the record its selection read
    and placed its tests by, and, where the run was laid over another,
    `<read> over <laid>`. A side that is no record is `none`, and a run that
    read none and was laid over none writes `none`. A later run at the same
    commit carries the base the first one wrote. The shard landing,
    `variance journeys <shard.bin>... --into <record>`, names the record every
    shard read. The JVM agent writes `unknown over none`: Surefire or Gradle
    hands it the classes a separate `variance select` chose, so it never sees
    which record that read, and it builds its snapshot from its own rows.
    Combining checks no read of such a shard, and names it. 0.15.0 knows no
    `run.base` section.
  - Shards that started apart fail the build. Two that chose their tests from
    two records are named with the record each read, and the message says to
    run the whole build again so every shard reads the same record: this
    checkout's, restored by the `actions/cache` step, or else the mainline's
    from the share. Two that read one record but were laid over two are named
    with the records they were laid over. So are two commits, two before
    layers (the case index each shard's run started from), one that began
    over no case index beside one that did, and one file on two texts before
    them.
  - A run whose selection and times read two records fails before it runs,
    naming both: one shard started from two records.
  - A shard written by 0.15.0 names no base, and combining it with shards of
    this version or alone fails, naming which shards each version wrote and saying to
    run every shard on one version, the one that combines them.
  - A run is no longer laid over a record it cannot read, or one written under
    other probes: the runner's teardown, `variance land` and `landedCoverage`
    fail with the reason, where 0.15.0 replaced the record or dropped it
    silently. Such a record was written by another build; delete it and run
    again.
  - `foldTestCoverage`, `CoverageShard` and `mergeExecutionIndexes` are removed
    from `@variance-authority/sense/test-selection`. `combineRecords` replaces
    all three: it takes the shard records' paths and writes the combined
    record, coverage and case index together. It refuses an empty list of
    paths.
  - `layerTestCoverage` is removed from the same entry point. Use
    `layeredCoverage(file, coverage, root)`, which reads the record at `file`
    and returns the laid bytes; for a record laid over nothing,
    `encodeTestCoverage(coverage)`, the counterpart to `decodeTestCoverage`.
  - `mergeCoverage` is removed from `@variance-authority/sense/test-selection`,
    `/vitest`, `/jest` and `/rstest`, with no alias. Combine shards with
    `combineRecords` and lay the result with `landedCoverage(previous,
    combined)`, bytes in and bytes out, or run
    `variance journeys <shard.bin>...`.
  - `CaseLanding`'s unanswered landing names its shards as a list:
    `shard: string` is `shards: readonly string[]`.
  - `journeys merge`, added after 0.15.0 and never released, is
    `journeys combine`. It takes no `--root`, which fails as a flag
    `journeys` does not have, and it refuses an `--into` that is already
    there, shards included. To lay shards over a record that is there, run
    `variance journeys <shard.bin>... --into <record>`.
  - Combining refuses, naming the shards, where 0.15.0 folded silently or
    dropped what it could not read:
    - a case index, before layer or last-run layer the combine cannot read;
    - a region two shards describe differently;
    - a shard that kept cases beside one that kept none;
    - a test file two shards ran, whether they recorded its coverage or its
      cases;
    - an Eyes section that is not version 1, two different Eyes journals for
      one case and attempt, or an Eyes journal of a case the combined index
      does not hold;
    - a case whose lines stand on a file two shards cut into different
      regions.
- 057084b: `variance story` compares tests with each other: name each with its own `--name`, two or more, and every test is a side, set against the others the way the readings of one test are, leaving out what ran before each test, which follows where it sits in its file. Write `<file> > <name>` for a name two test files hold. `--compare` takes more than two labels, as `--compare a,b,c`. A comparison of any number of sides lists what holds on every reading of some sides and none of the others under the sides that hold it, and an order the sides hold differently with the sides on each side of it. `compareReadings` takes the sides as one list, and a `Comparison` carries `only` and `orders` in place of `places`, `said` and `reversed`.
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
- e4e1b5b: What a case said it arranged is stored once, and read the same way everywhere

  The record keeps each distinct precondition once, with the cases that said it
  as a set in the pool coverage already uses, so a `beforeEach` that every case
  of a file runs costs one entry rather than one per case. Every item is kept,
  including one a narrower level overrode, and a case's row is resolved when it is
  read: per name, the narrowest level wins, two values there are a
  contradiction, and a value said at several sites is printed at the first.

  Two runs, two shards or two frames of one case now give the same row whichever
  arrived first. Before, a value said at two sites could print either site, and a
  fraction could print as `0.000001` or `1e-6`, depending on which writer laid
  the record. A contradiction's values now print in the code-unit order of their
  JSON text.

  A record written by an earlier release opens with every case unmeasured: `variance
  covering --where` counts them as such until the suite is recorded again.

  **Breaking:** on `ExecutionIndex` and `ObservedCase`, a test's `preconditions`
  rows are replaced by `said`, the unresolved items as one string; `rowOf(test)`
  returns the resolved rows. `encodeExecutionIndex` refuses a test that carries
  `said`; `encodeAsSetExecutionIndex` writes it.

### Patch Changes

- 5f24874: A probed client component stays one

  `testSelectionProbes` put its collector import on the first line of every
  module, ahead of a `"use client"` or `"use server"` directive. A directive is
  one only in the prologue, so a React Server Components build read every probed
  client component as a server one. The import now goes after the last line, so
  the prologue stays first and no position in the module moves; an import is
  hoisted from wherever it is written, so the collector still evaluates before the
  module's body.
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
- 829dba4: A file loaded from its build and its source is recorded at the source's own regions

  A run that loaded one file twice, once as `src/cart.ts` and once through the
  manifest as `dist/cart.js`, recorded it at the regions both readings cut. Which
  readings a run loaded depends on the tests it ran, so two shards of one build
  could record the same file in different regions, and folding them stopped with
  `two shards cut <file> into different regions`. A file is now recorded at the
  regions its own text on disk cuts into, and each reading's regions land on the
  one of the same shape, else the innermost one enclosing it, else the module.
  Every shard records the file alike, whichever readings of it they loaded.
- 8c419dd: A dependency lexicon refresh finds a file's workspace by walking up to its manifest

  A refresh compared each file's directory with every workspace's to find the
  one that owns it. On a checkout of 812,428 paths with about 2,000 workspaces
  that took 10 s of every refresh. It now walks up to the nearest manifest, once
  per directory, as the source index already does, and takes 0.1 s.
- 5a121b7: A probed module is read from disk once

  The probes read a module's file from disk once at every seam — Vitest, Vite,
  Rstest, and the Rspack and webpack loader — and hand the text from the half
  that runs ahead of your compilers to the half that places the probes after
  them. Nothing read is kept past the module it was read for.

  That read is the probes' own, beside the one your bundler makes for its
  loaders and plugins, and two places read where you might not expect it. A Vite
  dev server's `load` reads every module it serves to ask whether the file names
  its own source map, so a module it ends up not probing is read too. Under
  Rstest, the second loader reads the file from disk: what Rspack read is gone by
  then, and the loader is handed only the text your loaders wrote. A file under
  `node_modules` that your `include` does not take is not read by the probes at
  all; under Vite and Vitest any other file is read once before `include` is
  asked, because only its text says whether it names a map that leads to a file `include` takes.
- a0d0bf5: A module no file holds is not probed

  A builder hands its own virtual modules to the same transforms as your code,
  under a path in your project: Storybook's `storybook-stories.js` and
  `storybook-config-entry.js` sit at the root, and the default `include` accepted
  them. Every seam probed them, and the record named a file no commit holds, so
  the run that loaded one was recorded incomplete. A module with no file on disk
  is now left alone at every seam, inside `node_modules` too where your `include`
  accepts it.
- d44eb91: `variance ask stack` reads a file in a nested project against that project's manifest

  A project nested in your checkout, with its own `package.json` and its own
  install, is not always one of the root's `workspaces`: a docs site or an editor
  extension usually is not. Its files were read against the root manifest, so
  every package the project declares showed as imported and not declared, and its
  imports were charged to the root. Now each file is read against the nearest
  `package.json` above it, in `ask stack` and in the third-party names `ask search` and `ask symbol` offer.
  The next `variance index` rebuilds the dependency lexicon once, to pick the
  nested manifests up.
- f29f904: A Vite plugin's hook is replaced in one place

  `afterHook`, from `@variance-authority/sense/journal`, replaces a resolved
  plugin's `transform` or `load` with one that calls the plugin's own handler and
  hands what it answered, once a promise settles, to your function, with the
  context and arguments of the call. An object hook keeps its `order` and
  `filter`. The probes watch every other plugin's steps through it, and the
  Storybook addon edits Storybook's preview rewrite through it.
- 68d3c9d: A top-level Swift `private` or `fileprivate` declaration, a top-level Kotlin `private` one and a Rust `pub(self)` item are no longer recorded as exports. `variance ask symbol` answers them as declared and not exported. For the Swift and Kotlin names, the answer says nothing outside their file can import them. A Swift `private(set)` property is still published, since it narrows only the setter, and a Rust `pub(crate)` or `pub(super)` item is still published to the crate's other files. The source index format moves to version 22, so `variance index` rebuilds an index written before it.
- 8bab581: A refusal names what is missing instead of asking you to run the suite again

  Running a whole suite again to refresh a record is rarely yours to do, so no
  message tells you to. Where something can still be answered, it is:

  - `variance_composition {subject}` against a report with no per-subject
    structure lists the components the census holds in that subject and the
    renderings it shares, and says the report holds no order, depth, mount or
    count within it.
  - `variance_locate` with `under`, `above` or another spatial relation, against
    a run that resolved no layout, prints where the anchor is on each surface that
    says it, and says the run cannot tell what sits in that relation to it.
  - `variance_composition` against a report merged from shards says each shard's
    report still holds its composition, and the suite index the build composes
    from every shard's part holds the census across them.

  Where nothing can be answered, the refusal stays and names the condition, not a
  rerun: shards that started from, or chose their tests from, different records
  are not combined, and the record before the build stands; shards written by
  another version, or of which only some kept cases, are not combined;
  `variance shards --unrecorded 0` says a matrix of none starts no job; a Vitest
  run whose `--reporter` replaced the recording reporter says the record is as it
  was; a distill reading withheld for an incomplete coverage row, and a missing
  unit-test capture directory, name what is missing.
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
- 1b094ba: A Rust `mod` declaration imports no item

  `mod order;` was recorded as importing an item named `order` from `order.rs`,
  so `ask uses --name order` listed the `mod` line beside each `use` that names
  the function. The reader records the file as taken whole,
  the way Python's `import m` is, and `uses` lists only the `use` lines. Test
  selection reads the file that declares a module as depending on the whole
  module file, where it depended only on an item named like the module, so a
  change to any item of it selects the tests above. The
  source index moves to format version 21, so an index the earlier reader wrote
  is refused and rebuilt.
- cce15f1: Reading the source index holds each file's facts once

  The source index is a base and a working layer over it, and reading it decoded
  every layer in full and kept them all, though a later layer's row is the only
  one ever answered. An update that read every file again, as one does after a
  change to how imports resolve, left a working layer that puts every key again,
  and every reader of the index then held the repository's graph twice until the
  index was next readied. On a repository of 450,000 files that was 4.4 GB of
  heap against 2.2 GB, and `variance distill` ran out of memory at Node's default
  heap.

  Each layer is now decoded newest first, and a row a later layer already puts or
  deletes is not decoded at all, so a reader holds what it would after readying.
- 6d465b0: The journey head bundles for a Worker

  `@variance-authority/sense/journey` reached the native addon through the
  instrumentation index, so a Worker that imported `collectJourneys` could not be
  bundled: the addon is a `.node` file and workerd loads none. The instrumentation
  id now lives in a module of its own, and the journey head reaches nothing
  native.
- 216a34e: An update writes only the rows that changed into the source index

  The source index is a base and a working layer over it, and a save rewrote the
  working layer with every row it was handed. An update that read every file
  again, as one does after a change to how imports resolve, handed it every row,
  so the working layer held the whole repository a second time though almost none
  of it had changed: on a repository of about 400,000 files, about 300 MB where
  about 30 MB differed from the base.

  The working layer now leaves out a row the base already holds as it stands, so
  it holds what changed since the index was readied.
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
- ab0022c: A Vitest 3 or 4 run that the selection leaves nothing to run passes

  Under Vitest 3 and 4, a run handed a selection that skipped every file printed
  `selected none of M` and then *No test files found, exiting with code 1*, so a
  pull request that reached no test, a README edit for one, failed its test job.
  A `--shard` that the selection left no file to run failed the same way. The
  seam now sets `passWithNoTests` for that run when the selection dropped files
  and left it none, and the run exits 0. A run that drops nothing keeps the
  project's own setting, and Vitest 2, which never failed here, is unchanged.
- 554aaf1: `ask uses` lists the lines of a file whose every declaration is exported

  A TypeScript or JavaScript file whose top-level statements were all `export
  function` or `export const` recorded no lines that use its names, so `ask uses`
  listed nothing under `Used in the file that declares it` for it, and listed
  every line once the file kept one name to itself. The scan now asks the same
  walk of the file's top-level names that its symbols are read from, so an
  exported declaration counts as one.

  The source index format moves to version 30, so the first scan after the
  upgrade reads every file again.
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
- bc9795b: `covering` asks the nearest suite first, and says when a record is older than the file

  With more than one suite declared, `covering` answered in suite-name order, so
  an e2e suite named `chromium` printed first and the unit answer came after
  thousands of lines. Suites are now asked nearest kind first: unit, integration,
  e2e, visual, and `suites` under `--format json` comes in the same order.

  A file added after the commit a suite recorded at was folded into
  `Not loaded by …`, which reads as *no test of that suite loads it*. That suite
  now says the file did not exist at the commit its record was made at, and that
  running the suite answers it; under `--format json` it is refused as `older`.
  When git cannot read that commit, as in a shallow clone, the suite says so
  rather than claiming either. `existedAt(root, commit, path)` is exported from
  `@variance-authority/sense` for the same question.
- d30e519: A record cut under other probes answers, and names what it leaves open

  `variance covering`, `review`, `select`, `journeys` and a `run --since` read a
  record cut under probes this build does not place, such as
  `sense:instrument/presence-v5` under a build that places `presence-v6`, as if
  it described the code as this build cuts it. Each still answers from it, and now
  says beside the answer which probes cut the record, which this build places,
  and that whether a region this build cuts and those probes did not ran is not
  answered. `covering --file` compares that file's regions in the record with the
  ones this build cuts in the text the record was made over, and says when they
  are the same or names the ones that differ. When the mainline's record cut under
  this build's probes is on the machine beneath the one read, the note names its
  path, which `--execution` reads. A `covering` refusal that such a record holds
  nothing of the asked file carries the same note.

  A suite with nothing recorded is refused as before, now without naming a
  recorder to run; a suite the share carries names `variance share --suite` to
  fetch the mainline's record.

  `covering` on a file the suite declares a precondition of its test files, such
  as a Rust source under a Node suite, now says that the file is not instrumented
  and that the suite declares it, rather than listing every test file as having
  met it. A file the run loaded without instrumenting keeps the old wording.

  `covering` on a whole module many test files import names the cases that ran a
  range and counts, per range, the ones that ran it only while their file
  imported the module, instead of listing all of them.

  A reader no longer refuses what it can partly answer, and no message asks you
  to run the suite or record it again:

  - `covering` over a file whose recorded text could not be found names the cases
    that ran code in the file, and says that which of them ran the asked line
    cannot be said. It used to refuse.
  - `covering --where` over a record that holds no case's preconditions keeps
    none and counts every case as unmeasured. It used to exit `2` with
    `{"refused":"unmeasured"}`.
  - `covering --line` on lines no recorded region holds, such as a blank line or
    an import, or on lines your edit wrote, answers with no case and says which
    each line is, rather than refusing. Under `--format json` that answer, which
    holds no recorded line, carries `outside` and `written` as answers with one
    already did.
  - `covering --hops` and `--at-distance` beside a coverage snapshot from another
    run than the per-case index list the test files with no hops, and say why.
  - `review --since <ref>` beside a runs record that cannot be read answers from
    the named base and says, beside the answer and under `runsUnread` in JSON,
    that the record could not be read, so no case is said to have moved unless
    `--against` names the base's cases. With no base named it is still refused,
    and the refusal names `--since <ref>`.
  - `story --compare` with a side that holds no reading draws the newest reading
    of the other and says which side is missing, rather than refusing; JSON
    carries it as `unmatched`. A comparison with one reading on a side says so
    and no longer asks for another run.
  - The refusals that stay say what they cannot read and why an answer past it
    would mislead: an unreadable runs record, a journal that names
    no commit, an unreadable execution journal, and `--cases last` over runs that
    name no case. Where a base answers them they name `--since <ref>`. A merged
    report that drops the composition says that each shard's report still holds
    its own, and a record another build wrote is left as it was.
- 9c8fec4: Read the projects a governing `tsconfig.json` references one level deep, the way `oxc-resolver` does, so a workspace whose packages reference each other is not walked whole to find a file's `customConditions`, and a reference cycle no longer overflows the stack. A project that references itself, or references a project that is not there, adds no custom conditions, as `oxc-resolver` refuses both.
- 272f501: `ask uses` follows a name through `export type … from`

  `variance ask uses --name Greet` stopped at a barrel that wrote
  `export type { Greet } from './greet'` or `export type * from './types'`, and
  listed the barrel as the use. Nothing that imported the name through it was
  listed. Now a type-only re-export passes its names on like any other: the
  barrel is not listed, each import through it is, marked `(type only)` whatever
  the importer wrote, and an import reached both through a type-only re-export
  and through a value one is a value use.
  `variance ask uses` over a field answers the lines that use it through a type
  passed on the same way.

  `variance ask orient` reads re-exports the same way. With `--files`, a name a
  barrel passes on with `export { type T } from` across a package line is
  counted, as any other name it passes on. The code map no longer counts a name
  passed on with `export type { T } from` as what its package is taken for,
  since passing a name on takes nothing.

  Test selection still walks no type-only edge, so a test that reaches a file
  only through `export type` is not selected for it.

  The source index records, per request, whether it republishes, since
  `export type … from` and `import type` of the same file share a kind. The
  format moves to version 24, so an existing index is rebuilt once.
- e03c67e: `function-use` reads a top-level change as `region-use` does

  The `function-use` precision is documented as it selects: the top level is read as at `region-use` and each charged region is widened to its function, so a changed top-level value runs every test that entered a function reading it, and only a change that runs as the module loads runs every test that loaded the file.
- 034ee26: Load the Jest transformer through CommonJS host loaders

  Jest can load the recording transformer when a host loader transpiles its ES module to CommonJS with `__esModule`. The transformer exposes its factory through a default export as well as its named export, so recording works without a local adapter.
- 23c39da: Cancel pass-through mock import adjustments

  A mock factory that loads the same module it replaces leaves existing imports unchanged and no longer adds a dependency from registering the mock. A factory loading another module still replaces the mocked dependency with that module. Real loads outside a mock factory retain their dependencies.
- 9e6f34d: A Jest test file now fails when Jest's module registry holds a module whose probes ran and that the file's journal does not name, rather than writing a journal that selects too little. Modules that `jest.resetModules`, `jest.isolateModules` or an automock evaluated outside the registry are not held against it.
- 8bf025b: The dependency lexicon is merged on every edit, not only the first since the index was readied. Each update after the first rewrites the index's working layer rather than appending to it, and the merge took that for a chain it could not follow, so it read every source file, resolved every dependency and re-hashed every declaration again. `variance index` now says when the lexicon was merged.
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
- f413608: The modules the Vitest and Rstest seams write are no longer reported as changes

  `withTestSelection` writes its setup and case-runner modules under
  `.variance-authority/` in the configuration's directory, and they stay there
  until the run's journals are folded. Unless your ignore file named that
  directory, git listed them as untracked, so everything that asks git what a
  change touched listed them too: the record the run itself lands, the source
  scan, and `variance review`, whose *What this change might do* counted the tree
  as edited. Your change gained a `test-selection-*.mjs` file you never wrote.

  The directory now carries its own `.gitignore`, written before the first
  module, which names the seam's modules and itself and nothing else, so a file
  you keep beside them is what it was to git before the run. It comes off with
  the last module, so the directory is left as the run found it. A `.gitignore`
  you keep in that directory yourself is never written over; if no ignore rule of
  yours covers `test-selection-*`, add it there. Otherwise your own ignore line
  for `.variance-authority/` is no longer needed for the modules.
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
- d7627d4: The working-tree check uses git's untracked cache when the repository keeps one

  Git answers `status` from its untracked cache only when the call uses the mode
  set in `status.showUntrackedFiles` and passes no pathspec. Before every update
  of the source index, Sense asked for `--untracked-files=normal`, or `-- .` in a
  directory below the top of the checkout. Both shapes made git walk every
  directory again. Where `core.untrackedCache` or `feature.manyFiles` is on,
  Sense now asks the whole checkout in the mode the repository sets, and drops
  every path outside the directory it is indexing. Where neither is on, nothing
  changes. On a checkout of 812,428 paths set to `all`, the check went from
  12.7–16.9 s to 1.05 s at the top, and from 4.2–5.2 s to 1.2–2.0 s in a
  product directory.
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

- b834b44: A case names its preconditions

  `variancePrecondition({ name: value })`, from `@variance-authority/sense/precondition`,
  says what state a case arranged: `variancePrecondition({ network: 'mocked', 'seeded-cart': true })`.
  A value is a string, number or boolean. Said in a case body it is the case's;
  said in a `beforeEach` it is the case the hook runs for, at the level of the
  `describe` that declared it. The body overrides a `beforeEach` and an inner
  `describe`'s overrides an outer one's; two values said at one level are kept as
  a contradiction. A call where no case is running — a `describe` callback, a
  `beforeAll` or `afterAll`, a file's top level, work that outlives its case —
  throws with its call site. Each value lands on the case's row in `coverage.bin`
  with the `file:line` of the call. Vitest, Jest and Rstest listen under
  `withTestSelection` and their seams, and Playwright under its fixture. Without a
  recording the call returns, and the entry imports nothing. A precondition never
  selects or excludes a test.

  `ExecutionTest.preconditions` holds the row, each entry with the level it was
  said at: empty for a case that said nothing, absent for a record nobody
  listened to. `PreconditionValue` types a value.
  `listenForPreconditions`, `PreconditionListener` and `PreconditionStanding`,
  from `@variance-authority/sense/journal`, let a runner seam listen, and
  `createExecutionRecorder` takes the standing case as a third argument.

  `variance covering --where <name>[=<value>]` keeps the cases that said it, and
  repeats to require several. A record made before cases said anything is refused
  as unmeasured. Every case line prints what it said and where, and where
  `names.axes` declares the name, the case one step toward the axis's base is
  named as its twin.
- 07b665f: A case records the test line that reached each region

  Under the Vitest, Jest and Rstest seams every case now records, for each
  region it crossed, the line of the test statement that first reached it, and
  whether that statement was the case's own or a hook's. The seam's transform
  puts a call in front of each statement of a test or hook body; the call stores
  the case's log length beside the line and reads nothing. The lines add 2.2% to
  this repository's record and 2.4% to MUI's, and the suite's duration stays
  inside its run-to-run spread on both. The transform returns a source map back
  to the file you wrote, so an inline snapshot lands where you wrote it. Pass
  `cadence: false` to leave test files as you wrote them and write no lines.
- 9c8f81d: A selection skips the cases a change did not reach, under `VARIANCE_AUTHORITY_GRAIN=case`

  A selected test file ran every case it declares, though the record knew which
  of them entered the changed code. With `VARIANCE_AUTHORITY_GRAIN=case`, the
  Jest and Vitest seams skip the cases of each selected file that entered none of
  the changed regions. The worker marks them skipped through the runner's own
  task modes, as `it.skip` would, so nothing reaches argv. The stderr line counts
  them: `selected 2 of 340, skipping 31 cases in 2 of them`.

  A file runs whole whenever the record cannot say which cases a change reached:
  the test file changed, a reason other than a region selected it, the region ran
  while its module loaded, or no recorded case entered it. A case that shares its
  full name with a reached case runs too. A file run in part is recorded
  incomplete, so the next selection runs it whole. A selection in which some test
  last ran at an earlier commit than the latest run, as one does after a commit
  between runs, runs every file whole. File grain stays the default,
  and any value other than `file` or `case` fails the run.

  `SuiteSelection` gains `cases`, each test file run in part to the names of the
  cases it may skip, and `variance`'s `selectSuite` takes `grain`.
- 29a82be: A commit between partial runs no longer widens the selection to every test of a changed file

  A test a partial run leaves out stands at the commit it last ran at. What
  changed between that commit and the record's was charged whole for it, so one
  commit made between two runs selected every test that loaded a file it touched,
  whatever the edit was. In this repository, two committed edits to `columns.ts`
  with a partial run between them selected 291 of the unit suite's 678 test files.
  They now select the 4 that entered the regions the edits changed.

  `variance select` and `askPerStand` now read that change from both texts, the
  way a change in the tree is read. The record's text is the old side, so the
  change lands on the regions the test's rows hold. A test still runs for an edit
  to a region it entered, and no longer for one elsewhere in the same file. The
  merge base with a ref named on purpose is still read whole, and so is a file a
  later run landed over an uncommitted edit to, whose rows for the test were
  never re-cut onto the record's text.

  `Stand` gains `changed`, every file changed from the stand to the record's
  commit. `whole` holds only what a stand charges whole, and is empty for a stand
  the runs recorded. `askPerStand` hands its selector a `StandQuestion` in place
  of the files to charge whole and the stand's commit, so a selector passed to it
  is rewritten to read the question; `standDiff` writes the change a `stand`
  question reads, and a `stand` question is read without the texts a landing
  kept.
- c2e059d: A custom runner and a Playwright spec record the test line that reached each region

  `startRecording` takes `cadence`, `registerRecording` cuts the test file it
  observes, and `cutTestFile` cuts one for a runner with its own transform, so a
  runner of your own records each case's lines as the Vitest, Jest and Rstest
  seams do. `withTestSelection` compiles every Playwright spec with a Babel plugin
  that waits before each statement while every frame of every page is drained,
  and charges what each drain finds to the statement before it. It also adds
  Sense's `dist/` to `build.external`, which Playwright would otherwise load as
  CommonJS. Over a probed Storybook build the lines add 2.4% to the record, and
  the duration stays inside its run-to-run spread. Draining before each statement
  also reads a document before a `goto` replaces it, so a case's crossings now
  include what that document reached. A test that ends while the page still
  holds a drain, as an open `alert` does, is recorded incomplete instead of
  waiting for its timeout. A drain, the teardown's included, no longer
  shows as an `Evaluate` step in the report, the trace or the inspector.
  `ExecutionRecorder.note` takes the optional `line` a drain followed. Pass
  `cadence: false` to compile specs as Playwright would and write no lines. `@variance-authority/sense/instrument`
  exports `cadence` and `columnBehindCut`, the cut and its column map, for a
  transform that cuts test files itself.
- 8dbc834: The components a module declares are read from its code. A declaration written
  in a block comment, a JSDoc example or a template literal no longer names a
  component, so a commented-out `function Retired()` no longer makes its file
  the one that declares `Retired`. A name is declared by a statement of the
  module itself: a function, class or binding inside a function body belongs to
  that function and no longer counts. An `export async function Page()`, an
  abstract class, a generator, a second name in `const A = 1, B = 2`, and a name
  that starts with a non-ASCII capital or carries a `$` are now declared too.

  `variance run`, `variance collect`, the Storybook collector and the route
  collector resolve a component to its `file:line` from the same reading, through
  `indexDeclarations`, which `sense` now exports. What that changes in the index
  they build from `source.dirs`:

  - The line is the first line of the declaring statement. A decorated class
    sits at its first decorator, or at its `export` when the decorator is written
    above the `export`, and a second name in a multi-line `const` at the line of
    the `const`.
  - `.d.ts` files, and test, spec and story files your own `exclude` lets
    through, declare nothing.
  - A file the parser cannot read declares nothing, where the text scan found
    the components in it. That covers a Flow-annotated `.js` file, and a `.vue`,
    `.svelte` or `.mdx` file you add to a collector's `extensions`, which is
    parsed as TSX and fails. The index built from `source.dirs` or a collector's
    `source` does not say so: the file's components are missing, and nothing
    names the file. Only `sense`'s source index, for a file it records, names the
    parse error in that file's record.
  - Building the index needs `sense`'s native addon, which ships for macOS on
    arm64, Linux on x64 and arm64 with glibc, and Windows on x64. On any other
    machine, including an Intel Mac, an Alpine image and Windows on arm64, a
    configured `source.dirs` fails at its first file and names why the addon did
    not load, where the text scan ran anywhere. The route collector depends on
    `sense` for it.

  `indexSource` is removed from `@variance-authority/core/attribute`. Build a
  `SourceIndex` with `indexDeclarations` from `@variance-authority/sense`, or
  write one as plain data: a map from component name to `{ file, line, via }`.
  `SourceRef['via']` loses `'declared'`, which nothing produced, and
  `readCapture` in `@variance-authority/unit-test` refuses a capture whose source
  index carries it.

  The source index format moves to version 18, so an index written before this
  release is rebuilt once instead of keeping the names it read from comments.
- fd7ad21: `variance distill --file <path>` without `--test` reads the whole test file: the
  modules it loaded before its first case that no case entered, and those only
  some of its cases entered, each with its length in lines. A runner evaluates a
  test file's imports once, when it loads the file, so the file pays for each of
  these whichever cases use it.
  The fix is at the import that brought a module in, in the test file or a module
  it used, not a mock of the listed path.
  `--file` alone used to read the file's only case; name it with `--test` for
  that reading.

  The reading needs the coverage rows of a recorded run, and is refused for a
  case index named with `--execution`. It reads as unmeasured when a case
  stopped or did not say whether it finished, or when the file's coverage row is
  incomplete, as it is once source changed since the run; run the file again. A
  module that declares no function below
  its top level, such as a barrel or a file of constants, is not counted.

  `@variance-authority/distill` exports `distillFile` and
  `formatFileDistillation`. `@variance-authority/sense/test-selection` exports
  `decodeTestCoverage`, for a caller that already holds the record's bytes.
- 0446884: A module that passes a function to `page.evaluate` can now be instrumented

  `page.evaluate(fn)` sends `fn.toString()` to the browser. A probe inside that
  text called a declaration the page does not have, and threw `ReferenceError` at
  the first one, so a module that handed any function to a page had to stay out
  of instrumentation whole. The transform now reads the call: the function passed
  to `evaluate`, `evaluateAll`, `evaluateHandle`, `evaluateOnNewDocument`,
  `addInitScript`, `waitForFunction`, `$eval` or `$$eval`, written at the call or
  declared in the same module, gets no probes. The rest of the module is probed as
  before, and an edit inside the function is charged to the region around it. A
  function declaration exists from the moment its block starts, so one written
  after a `return`, or under another `case` of the `switch` that sends it, is
  charged to the tests that entered the block, the early leavers and the other
  cases included. A function imported from another module and sent from
  this one is not found, and the module that writes it still needs leaving out.

  The instrumentation ids are now `sense:instrument/presence-v6` and
  `sense:instrument/entries-v3`, so a recording made under the old ids is read as
  stale and recorded again.
- 76e7340: `variance layers --against` names a package that started or stopped importing another package and kept its layer. `layerMoves` returns these packages as `held`. A package that appeared or vanished is now named with its layer and every package it imports, and `layerMoves` returns it as a `LayerPresence` rather than a bare name. So every package edge that a change adds or removes is reported once, whether or not a layer moved.
- ec42738: `variance distill --file` holds the test file's mocks against the file graph,
  whatever the record says. A mock of a module the file does not load, directly
  or through anything it imports, is an error: delete it. A mock of a module more
  than two imports away, past the subject's imports, is a warning naming the file
  that imports it. A file reading carries them as `mocks`, each `unloaded` or
  `beyond` with its `hops` and `importer`. `shadowReach` in
  `@variance-authority/sense/taint` gives each module a file shadows its shortest
  distance from the file along runtime edges, and `mayMock` says whether a file's
  text may mock at all.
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
- 5c5b2f6: A review says what it read

  `variance review --format markdown` names what it read: the commit reviewed, the commit the change starts from, the commit the cases ran at, and the commit of each recording coverage is compared with. On a pull request CI checks out GitHub's merge of it, so the comment names the pull request's head and the merge it was tested as, and says it describes an earlier commit once the head moves on. Each changed place links to its lines at the commit reviewed.

  Each changed region is `new`, `modified` or `moved`, in place of `written`: moved when the lines the change wrote are text the diff removed, and `movedFrom` names the file it came from. `changedLineCases` counts the cases that ran a changed line, as `variance covering --line` names them for each one, beside `cases`, which counts the cases that entered the region. Changed functions are one table with both counts, how the edit wrote each, and the first three test files; the cases by title stay in `review.json`. The cases added and removed come first, and a legend explains the marks. The Mermaid graph of changed functions follows the table, folded, and gives each function its edit and both counts.

  Coverage changes are said in plain words, each signed by what it does to the count: `+51 newly run · −2 no longer run · +19 run in 22 added regions`. The markdown prints a suite's count at the base and now beside those parts, and says so when they do not add up. The review no longer folds in the source no suite recorded; `variance coverage` still prints it.

  `hunksOf` is exported from `@variance-authority/sense/test-selection`, the hunks of a diff under the names `changedLines` gives. `workingTreeChanges` is exported from `@variance-authority/sense`, the paths the working tree disagrees with `HEAD` about.
- d584e71: A snapshot names the case it was taken in, and what that case had arranged

  A snapshot taken with the Playwright `variance` fixture now carries `case`: the
  spec file, the declaration path and `testInfo.testId` — the case id the record
  already keeps — and the preconditions the case had said with
  `variancePrecondition` by the moment its document was captured, each with its
  call site. A call made after the capture, while the snapshot is still being
  compared, lands on the case's row and not on the snapshot.
  `VarianceRuntime.arranged` is the read `observeLocator` makes at capture. The same line closes a failing `toBeUnchanged` message and is added as
  a `variance` annotation that Playwright's report shows under the test, passing
  or not. Without `varianceExecution` nothing listens: no annotation is added,
  and a failing message reads *preconditions unmeasured* rather than *nothing
  arranged*.

  `PreconditionListener.held(key)` returns what a running case has said so far,
  resolved as its row would be, without taking it from the row.
  `@variance-authority/sense/journal` exports `CasePrecondition` and
  `preconditionText`, the one rendering `variance covering`, `variance review` and
  the snapshot share: `flag=ff-on (spec.ts:9)`, a bare `true` as its name, a
  contradiction with both values. `ExecutionRecorder.arranged(owner, test)` reads a case's view
  from a Playwright worker's recorder.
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
- bd56956: `variance distill --file` says, under an import a used file writes, where that
  file references what it imports, and what to change: delete an import it never
  references; move a reference that runs when it loads, such as a map of
  components, into the function that needs it; move the functions no case of the
  test file ran out of the file, or import lazily inside them, with how many of
  the test files that load the file run one; make lazy a reference a case ran
  without calling into the module. A re-exported import is left to the file's
  importers. A reference on a line the record keeps no region for, or a file with
  a `require` or `import()` no name traces, reads as unmeasured.

  `@variance-authority/sense/test-selection` exports `importReferences`, which
  lists each reference a file makes to what it imports by the repository file the
  import resolves to, and `innermostAt`. `distillFile` takes an optional
  `references` lookup beside `imports`, and an import cause carries `charge`.
- 3f998fa: `atDistance` returns a test with no measured hop count with the one range that
  holds the furthest hop the reading measured, or with an open range such as `3-`
  when nothing was measured. Ranges that cover every hop without overlapping, such
  as `0-2` and `3-`, return each such test once. Before, every range whose top was
  at or past the furthest hop returned it, so when nothing was measured beyond two
  hops both `0-2` and `3-` did. A caller that runs only an open range starting
  past the furthest hop, such as `3-` when the furthest is 2, now gets none of
  them; `remaining` follows `atDistance`. The signature is unchanged.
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
- f1c1b64: A bumped package and a moved manifest are read as the repository files they
  change, once, before anything else is asked. `beyondReach` in
  `@variance-authority/core/relate` walks a bump through the install to the first
  files whose runtime imports load it, and stops there: a test that entered
  anything further along evaluated that file on the way. A moved manifest becomes
  every file beside it. `variance select`, `variance reach` and `variance run
  --since` hand those files on as changed whole, so the suite's `before` and the
  record answer for them as they do for an edited file.

  `before` now holds files alone. A bump of a package your setup imports runs the
  whole suite and names the setup file, not the package. `changedBefore` takes the
  changed files only, and `BeforeReach.packages` is gone.

  The `packages` option of `narrowByJourneys`, `narrowByExecution` and
  `selectJourneyFile` is removed: pass the files `beyondReach` returns, each with
  no line ranges.
- 3e6a370: A run's cases travel in its record

  The case index, the cases a run replaced and the run that replaced them are
  sections of `coverage.bin`, no longer a `coverage.bin.cases.bin` beside it. The
  one file is landed, layered, seeded, repinned, sharded and shared by the same
  rules and under the same lock as the coverage it was recorded with, so the two
  always answer for the same runs. A share, a seed or a fetch carries the index
  and drops the replaced cases and the run that names them, which belong to the
  machine that ran.

  A record that carries cases is format 10, and a reader that knows only coverage
  refuses it rather than misreading it. A record without cases keeps format 9. A
  `coverage.bin.cases.bin` left from an earlier run is not read; the next run
  writes its cases into the record.

  The `executionFile` option is removed from `withTestSelection`, the Jest and
  rstest seams, `startRecording`, the Playwright reporter and the Storybook
  collector, along with the JSON it could write. `decodeExecutionIndex`,
  `readExecutionIndex`, `variance covering --against`, `variance review` and
  `distill --execution` read the index out of a record; JSON stays readable as
  the spelling a foreign tool supplies. `landCaseIndexes` is replaced by
  `landCases`, which returns the sections for the record you write, and
  `lastCaseRunOf` reads the run they name. `caseLayerFiles` and
  `executionIndexBytes`, which named and read the file beside the record, are
  removed. `CaseSections`, `caseSectionsAt`, `caseSectionsOf`, `caseIndexOf`,
  `recordedCases`, `withCaseSections`, `keepsCases` and `sharedRecord` read and
  write the sections.
- d0b722e: Code your suite loads but cannot probe selects the tests that loaded it

  A function handed to `page.evaluate` crosses into the browser as its text, so a
  probe inside it throws there. The record held nothing for such a module, and an
  edit to it selected no test, however many had loaded it. `withTestSelection`
  for Vitest and Jest, the Rstest plugin and `registerRecording` now take
  `unprobed`, which names the modules a probe cannot sit in and wins over
  `include`; Jest takes it as globs under `rootDir`, or under the `root` option
  when you set one, where a glob that opens with `!` keeps a module probed, as in
  `testMatch`. A module it names runs
  unchanged, followed by one line that records it was loaded, and the record lists
  it as not instrumented. A module recorded as not instrumented is a precondition
  of every test that loaded it, so a change to it selects all of them.
  A Jest transformer that places the probes itself is handed such a module
  already marked, without `senseProbes`, and a module it hands back with no probe
  placed, as it does a text it cannot parse, is marked after it as not probed.

  A module the instrumenter cannot parse now runs with the same line instead of
  unrecorded, through the page plugin and `instrumentModule` as well, so an edit
  to it selects the tests that loaded it rather than none.

  Code a test reads as text and runs elsewhere, such as a bundle injected into the
  page, is not loaded through the runner, so no test records it. Declare the
  bundle's entry in the `before` of the suite that injects it: an edit to anything
  the bundle is built from then runs that whole suite.
- 988d0a2: An export's doc comment can declare its role with `@testOnly` or `@production`, and `variance restrictions` checks it with no `.relations.json`. It lists every shipped file that imports a `@testOnly` export, directly or through re-exports; every `@production` export that only tests import; and every export that declares both. What a `*.stories.*`, `*.story.*` or `*.examples.*` file imports from its own directory or below is held to its role as shipped code is, while what it imports from elsewhere stays test code; the code map counts `*.examples.*` files as tests. `Export.roles` gives the declared roles, and `declaredRoles()` runs the check. The source index format is version 16, so `variance index` rebuilds it once.
- cdf87c6: Distill writes a row a test file

  `variance distill --format jsonl` writes the scope reading one line a test file:
  its suite, its `cases`, what it `loaded` (modules that declare a function, and
  their lines), and of that what no case of it entered as `unentered`, or
  `withheld` with the reason. A suite that kept no record is named on stderr.
  `--test` and `--file` refuse it. `scopeRows` from `@variance-authority/distill`
  yields the same rows, and `FileDistillation.lines` sums the lines of what a file
  loaded.

  A script that reads a record too large to decode reads it with the CLI's own
  readers: `recordedExecutionFile` from `@variance-authority/cli` names the record
  `distill` and `covering` read, and `@variance-authority/sense/test-selection`
  exports `openSetColumns` with its `SetColumns`, `TestColumns` and `StringTable`
  types for the case index, and `BLOCK_KINDS` for the region kinds of an opened
  snapshot.
- 0a41a23: Eyes journals travel in the record

  A run that opts into Eyes writes each case's journal into `coverage.bin`, in an
  `eyes` section keyed by the case's id and its attempt, so a journal joins its
  case exactly and a retried case keeps every attempt. The attempt counts from 1
  (Playwright's `retry + 1`) and is a column of its own, never part of the id. A
  run that did not opt in writes no section. Source paths in a journal are
  relative to the repository root, as the case index's are.

  The Playwright fixture and `watchTest` hand their journal to the case the
  recording runs, never to `testInfo.testId`. The RTL `watchTest`, given no id,
  returns the journal and hands it to the running case where the recording seam's
  case scope takes one. The Vitest, Jest and Rstest seams hold each attempt's case
  from before its `beforeEach` until after its `afterEach`, so a journal closed
  in teardown lands under that case and attempt. A run that opts in lists every case it watched in
  the section, so a watched case that handed no journal reads apart from a case
  whose run did not opt in. Two different journals for one case and attempt keep
  the one whose JSON sorts first, and the run still records.

  A journal stays on the machine that ran it. It leaves with the record, through
  `variance share` or an `actions-cache` carry, and each says so: a share names
  every suite entry whose record carried journals, and a carry save notes each
  suite whose record goes into the cache with them. `sharedRecord` keeps the
  section, and drops one that is unreadable or of a newer version at the
  crossing, keeping the rest of the record. A repin keeps the journals of every
  case its index keeps.

  `variance distill` reads the checkout's own record, or the one `--execution`
  names, and prints every attempt of the case. It refuses an id the record does
  not hold and shows the ids it does. `--eyes` is removed, and so are the
  `@variance-authority/eyes/collect` and `@variance-authority/eyes/reporter`
  entries (`writeEyesArchive`, `gatherEyesArchive`, `recordEyesTest`,
  `resetEyesJournals`, `EYES_JOURNAL_SUFFIX`, the Eyes reporter and
  `EyesReporterOptions`). `eyesJournal` and `EyesJournal` give a test's journal,
  and `parseEyesJournal` reads one back. In `@variance-authority/distill`,
  `DistillInput` takes `execution` always and `eyes` as `EyesAttempt` rows, and
  `Distillation` reports `attempts` as `AttemptAttention` in place of
  `attention`, `joined` and `available`; `watched` names the cases a run that
  opted in watched, and distill says which of them kept no journal. The sense
  test-selection entry adds `keepsEyes`, `recordedEyesAt`, `recordedEyesOf`, `RecordedEyes`,
  `ObservedEyes`, `EyesSection` and `encodeAsSetExecutionIndex`. In
  `@variance-authority/mcp`, `serveEyesRecord` replaces `serveEyesArchive` and
  serves the journals a record keeps, read by `readEyesRecord` off one read of
  the record. A record a later run wrote without Eyes leaves it no journals to
  answer from; `readEyesRecord` refuses such a record with `RecordKeepsNoEyes`.
  `EyesArchive` carries `watched`, which `createEyesArchive` takes and
  `parseEyesArchive` reads, so the MCP `distill` tool tells an unwatched case
  from a watched one that kept no journal. That tool needs the runtime journey
  and reads a case by its exact id.

  Under Rstest, a case declared `it(name, options, fn)` is recorded per case, as
  `it(name, fn)` already was.
- f9486f1: A base your clone cannot diff from is refused rather than compared. `variance
  coverage` against a base, `variance covering --against` and `--cases last`, and
  `variance review` with `--against` or `--coverage` exit 2 with an `undiffed`
  refusal when the base names no commit, or names one this clone does not have.
  The message names the commit and how to get it: `git fetch origin <sha>`, or
  `fetch-depth: 0` on `actions/checkout`. A review job in CI fails with it rather
  than posting a comment that compared regions which may not be the same code.
  They used to pair those regions by their place among regions of one name, which
  reads a function written between two siblings as one losing every case and
  another gaining them.

  `covering --since --against` refuses the same way when git cannot say what the
  base's branch changed after the base was recorded, which a shallow clone cannot
  answer, instead of comparing without leaving those files out.

  `--cases last` after a second run at one commit that ran a test file again is
  refused too: that run's replaced cases mix the commit's own cases with the ones
  they replaced, so they name no commit to diff from. The first run after a commit
  compares with the last run at the commit before.

  `caseMotion` and `coverageChange` take `diff` as a required option; it is the
  only way they pair regions.
- 36c40d5: `@variance-authority/sense/test-selection` reads the `names` grammar

  The `names.axes` grammar is now exported from `@variance-authority/sense/test-selection`:
  `parseNameGrammar`, which checks a `names` value and throws `NameGrammarError` naming
  the field, `nameIndex` and `structuralParent` for a subject id, and
  `heldValues`, `outsideVocabulary` and `caseTwins` for what a case said on the same
  axes. `variance run` pairs a subject with its parent, and `variance covering
  --where` reads a case's axis and twin, through this one implementation, so a
  reader outside the CLI holds a case to the same vocabulary and base. The config
  refuses what it refused, with the same messages.
- 05996d4: A record without coverage

  A run that keeps its cases and instruments no module writes `coverage.bin` with
  its case sections and none of the coverage sections. A record already at the
  path keeps its coverage as it was, under the new run's cases; a run that keeps
  no cases and instruments nothing writes nothing. A file it could not finish
  measuring is still recorded incomplete, which selects it. Its warning now says
  the run recorded no coverage and narrows no later selection.

  Such a record is unmeasured, not a record of tests that reach nothing.
  `readTestCoverage` refuses it with `RecordWithoutCoverage`, and selection
  narrows nothing over it: `variance select` skips nothing and says the record
  holds no coverage, `variance run --since` runs every test file, and
  `variance journeys` carries no partings, and `yarn test:since` runs the whole
  slice and says why. Landing shards with `variance journeys` folds them over no
  coverage and keeps the record's cases; a shard that holds cases and no coverage folds
  nothing and lands its cases, and landed where no coverage stands it writes a
  record of cases and no coverage. A shard that names no last run, as one that
  crossed a checkout does, lands its cases for the files they are of.
  `variance share` publishes such a record under the commit its cases were
  recorded at, without the whole-run check a record that narrows would need, and
  a mainline fetch keeps it as the base. A worktree seeds from it and lays it with
  its cases and no runs record. A record that holds some coverage sections and
  not the others is still refused as broken.

  `recordOfCases` writes a record from case sections alone, and
  `withoutCoverage` answers from a record's header whether it holds no coverage.
- d317459: `importReferences` says what the file exports, `exports`: every value name,
  `default` included, absent where an `export *` leaves the set to another file
  or the file exports no value as a module does.
- 8187fb1: `variance select` starts fewer git processes and waits on fewer of them in
  turn:

  - Where the clone keeps its shallow list is asked once per run, not once per
    distance counted.
  - A record made at the merge base is zero commits away, and counting that
    starts no git process.
  - The two directions of a distance are counted at once, and alongside the
    shallow-list lookup.
  - Whether each commit this checkout ran tests at is on the branch is asked
    once per commit, and all of them at once.
  - The merge base with the mainline is asked once, not again for each distance
    measured from it.
  - The top of the checkout is asked once for every diff and commit read from it.
  - The changed files and the untracked ones are listed at once, and the
    untracked ones diffed a few at a time.
  - Every changed `package.json`, and the lockfile at each commit a group of
    tests last ran at, is read by one `git cat-file --batch`, not a `git show`
    apiece.
  - `textAtRecording` reads the paths a jump ahead left unasked in one more
    window, not a process apiece, and asks whether the checkout is a partial
    clone once rather than for each window that answers a path missing.
  - `repositoryRoot` answers a directory holding `.git` without starting git,
    unless `GIT_DIR` or `GIT_WORK_TREE` is set.

  `@variance-authority/sense` exports `textsAt`, which reads paths at several
  commits from one `git cat-file --batch`.
- a9f503d: `variance select --at-distance <hops>` cuts the selection to one leg: the
  selected test files that many imports from the change. The selected files
  outside the leg join the skip list, so `0-2` and then `3-` run every selected
  file in one of the two.

  A leg is still a skip list. A selection that declines to narrow skips nothing
  in any leg. A test the change did not enter and the record holds incomplete
  runs in the leg of the shortest import path it ran to a changed file it
  loaded. One with no such path, such as a file whose every case skipped and
  that loaded nothing changed, runs only in the open leg, the one with no upper
  bound. A test new since the recording is named nowhere, so it runs in every
  leg. The execution narrowing names the incomplete tests as `incomplete`. A
  test the change entered by no import it executed has no hop count, and runs in
  the one leg that holds the furthest hop measured, or in the open leg when
  nothing was measured. stderr counts the tests the change entered at each hop
  count, names the leg that runs those with none, counts the incomplete tests the
  leg runs by their path, and names how many selected files the leg left and the
  command that runs them. `--format json` gives the leg as `leg`, those files as
  `left`, and each entered or placed test's hops, bearing and, where none was
  measured, the reason as `distances`. A leg over a journey file is refused,
  because a journey file records no imports to count hops by.
- 9c73e12: A Rust transform can place sense's probes itself

  The package now ships its instrumenter as a Rust crate, at
  `node_modules/@variance-authority/sense/native/instrument`: the code its own
  addon runs, so a project with sense installed has the version its runtime
  reads. A pipeline over swc, oxc or anything else links it as a Cargo path
  dependency and calls `instrument`, `module_id` and `recipe`.

  The Jest transformer hands such a pipeline the module untouched. A wrapped
  transformer that answers `senseRecipe(mode)` is given `options.senseProbes` —
  the file, the module id and the mode — for each module that would have carried
  probes, and places them itself. The recipe is the instrumentation id and one
  digest of the header and of the crate's sources and manifest; one that is not this package's is
  refused when the transformer loads, naming both. A transformer without
  `senseRecipe` is given text with the probes already in, as before.

  `PROBE_RUNTIME` from `@variance-authority/sense/instrument` is replaced by
  `probeRuntime(module, count)`, the header one module carries, and
  `probeRecipe(mode)`, the recipe a Rust build is checked against. The header is
  written in one place, the crate, and is byte for byte what it was.
- bd98c3a: `--shard` in Vitest and Jest is placed by recorded time, and `variance shards` says how many to start

  A Vitest or Jest config wrapped by `withTestSelection` now places the files of
  `--shard k/n` by the time each took on the last recorded run, rather than
  leaving the runner to divide them by count. Each shard computes the whole
  placement from the same record and keeps its own part: files go longest first
  to the shard with the least time so far, and a file the record has not seen is
  priced at the median of the ones it has. The run says on stderr which record
  placed it and what each shard was given:

  ```text
  variance-authority: shard 1/2 by the times recorded at 8e3b0f0e9028: 1 of 5 files, 9.0 s (shards 400 ms to 9.0 s)
  ```

  When the times cannot be read, the runner's own split runs instead, and the
  line says why. A failed read never fails the run. A Jest config that names no
  `testSequencer` finds Jest's own through Jest, so a layout that does not hoist
  `@jest/test-sequencer`, as pnpm does not, runs as before. Under
  `VARIANCE_AUTHORITY_SINCE`, only the files the selection keeps are placed.

  `variance shards --setup <seconds>` prints how many shards a recorded suite is
  worth, and with `--format json` a `matrix` of `k/n` strings for a CI job to
  start. Every shard is charged its setup, so a shard is added only when it
  shortens the wait by more than it spends, and the count stops at the slowest
  test file, which the answer names with its slowest case. `--budget` asks for
  the fewest shards that finish within it, `--workers` divides a shard's share
  among its runner's workers, and `--since` leaves out what the change lets the
  run skip, so a change that reaches no test answers `0 shards`. `--collected
  <file>`, the runner's list of test files, counts a test file the record has not
  seen, priced at the median.

  It always answers, and names what it could not weigh, in `notes` under
  `--format json`. Without `--setup` the count weighs no setup. A budget no
  longer than the setup is out of reach at any count, and the answer is the count
  that finishes soonest, with `why` set to `setup over budget`. `--since` without
  `--collected` counts only recorded files and never answers fewer than one
  shard, and `--at-distance` without `--since` counts the whole suite. With
  nothing recorded it answers one shard until `--unrecorded <n>` names the count
  to start.

  `@variance-authority/core/shard` is the placement and the count, which
  `variance run --shard` places stories and routes by too.
  `@variance-authority/sense` exports `recordedTimes` and `fileCases`, and
  `@variance-authority/cli` exports `suiteTimes`.
- af6b022: `before` moves out of `source` and is declared where the suite is. The top-level
  `before` is what every suite rests on — a CI workflow, a `.nvmrc` — and a
  suite's own `before`, beside its `kind`, is its runner config and its setup
  files, each listed, since a config names its setup as a string and a string is
  not an import. `variance select` now reads both for the suite it reads: each
  entry is walked down the file graph, and a change to any file it reaches, a
  `package.json` whose `exports`, `main` or `type` moved over one of those files,
  or a bump of a package those files import, runs the whole suite and names what
  moved. A directory in either list is walked from every file under it. `select
  --execution` reads the same lists for the suite `--suite` names, the only one
  declared, or every declared suite when none is named; beside a snapshot
  `--execution`, `--suite` is refused, since both name the record. A manifest move
  is read when the diff leaves every lockfile alone. A
  config below the repository root inherits the root's `before`, as it inherits
  its suites. A suite that declares nothing has nothing before its reach, and
  `select` says so.
  `variance run --since` reads the top-level list as it read `source.before`.

  `source.before` is refused: move it to the top level.
- 8be004e: A suite may decline the import graph: `"relations": false` beside its `kind`.
  A changed file its record measured is answered by the record, as before; one it
  did not measure — a file added since the run, a stylesheet — is answered by the
  first tests that import it, unless the suite declines relations, and then it
  selects nothing in that suite. An end-to-end suite imports none of the app it
  drives, so the graph names none of its tests; it lists what it rests on in its
  own `before` instead. `variance select`, `select --execution` and `variance run
  --since` name each declined file, and `select --json` carries them as
  `declined`, apart from `unread`.

  `narrowByExecution`, `narrowByJourneys` and `selectJourneyFile` take
  `unmeasured: 'nothing'` to decline, and their narrowing carries `declined`
  when they do. `unmeasuredOf(suite)` reads it off a declared suite.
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
- 4799688: The checkout says what the probes meant: no build writes module records

  A probe names the file it was placed on and the digest of that text,
  `path@digest`. When a run is folded, each module the journals name is cut again
  from the file in the checkout. A file whose text still matches is read on its
  own regions; a file that has moved on since the build reads as one whose reach
  is not known, which selects every test that entered it; a file that is gone
  counts the same way. Nothing is written beside the build, and nothing under the
  cache's `test-selection/<key>/<label>/` is read.

  Breaking:

  - `testSelectionProbes()` takes no `cacheRoot`. Its `label` names the journey
    head and nothing else.
  - `recordExecution()` takes no `label` and no `heads`.
  - The Jest journeys options (`withJourneyCoverage`) take no `heads`.
  - `jestStore` is removed from `@variance-authority/sense/jest`.
  - `instrumentModule(code, file)` takes no options: call it first, on the file as
    it is on disk.
  - A journal names a module by `path@digest`. A driver that writes its own
    journal builds the id with `moduleId(path, code)` from
    `@variance-authority/sense/journal`.
- ebff21a: A Vitest or Jest configuration wrapped by `withTestSelection` runs only the test
  files a change reached when `VARIANCE_AUTHORITY_SINCE` is set:

  ```bash
  VARIANCE_AUTHORITY_SINCE= npx vitest run
  ```

  The runner drops the files the selection skips before it shards, sorts or lists
  them: Vitest through a wrapping `sequence.sequencer`, Jest 30 through a `filter`
  module chained after the project's own. No path travels through argv, the
  environment or a file. Set and empty, the variable reads the base from the
  record; set to a ref, that ref is the base when the record names no commit.
  `VARIANCE_AUTHORITY_AT_DISTANCE` cuts the selection to a range of import hops,
  as `variance select --at-distance` does.

  The run prints what it read on stderr: `selected 12 of 672`, `selected none of
  672`, or `declined:` and the reason every file runs. A test file the record never
  saw runs. Watch mode does not select, nor does Jest under `--filter` or
  `--skipFilter`, and each says so. A Vitest run whose selection is empty passes.

  The reading is `selectSuite` from `@variance-authority/cli`, the function
  `variance select` prints, so the project installs the cli to select. It is
  resolved from the configuration's directory, so a package can hold the cli as
  its own devDependency. `@variance-authority/sense` declares `jest ^30.0.0` as an
  optional peer beside Vitest: Jest 29 reads the files a filter keeps as none, so
  a configuration that selects under it throws while it loads and names the
  version.

  A change to a source file now reaches the tests that loaded only its built
  copy when the record holds the file under both names, in `variance select` as
  in the runner. The `tsconfig` that builds the package says which recorded names
  are built from which source.

  `variance select --format vitest` and `--format jest` are deprecated, and say so
  on stderr: they put the selection on the runner's command line, which a large
  one outgrows. They are removed in a later minor release. `--format plain` and
  `--format json` stay.

### Patch Changes

- b7a15dd: A region an edit above it moved is no longer reported as lost

  The case index keeps each module at the lines it was recorded at. The snapshot
  moves a module it carries to the text on disk. When a module went unrecorded
  across an edit above one of its regions, the before layer stood at the old
  lines but named the new text. `variance review` then paired a row with the
  region now on its old line. A case that still called its callback read as
  `Lost every case` on one line and gained on the next. Now, when a run records
  the module from the text the before layer names, the before layer is cut at
  the lines the run recorded. When the two texts number their regions
  differently, the module is named under no text. A review then lists it as not
  compared, with the cases before recorded over another text, instead of
  inventing a loss. A landing of several shards keeps the lines an earlier shard
  recorded when a later shard, which did not record the module, retires cases of
  it. Cases of a test file the run did not run land on the module's new regions
  only where the two texts number them alike.

  A callback no longer passes its cases to a sibling of the same name when one
  recording holds a region the other lacks. Callbacks of one name and path are
  told apart only by their order, so a cut missing the first `map` callback of a
  function numbered the second one first, and its cases landed on the first.
  `variance review` then reported the region lost, in a file nobody changed. Now,
  where two recordings hold such a name a different number of times, a callback's
  cases land only on the one at its own lines. When a held callback finds none
  there, the module is listed as not compared.
- 4799688: A module your suite loads as both TypeScript and its `tsc` build keeps the cases recorded on it

  The source and its build are recorded under one path, and a merge keeps only the
  regions both readings cut. They did not cut the same ones. `tsc` erases the
  `import type` lines above a module's first import, so the build's module opened
  lower than the source's. It also maps the closing `)` of a call written over
  several lines to the line of the last argument, so an `await` on that call
  ended a line short. The module region and those `await` regions fell out of
  the merge, together with every case recorded on them. In this repository's own
  unit suite that dropped all 606 crossings carried for one such module. A
  build is now recorded at its source's regions, and so is any code a runner's
  transform hands over with a source map. A build that cut a region its source
  has not, such as a helper a bundler wrote, keeps its regions where its map puts
  them, and only its module region takes the source's lines, so an `await` the
  map closed a line short can still fall out there.

  Every seam, and the fold that cuts a module again from the checkout, cuts it
  through one function, so a module and its build carry one cut, and a build
  walks its source once more to get it. Coverage written before this release
  still holds the old cut. For a module loaded both ways, the first run layered
  over it is expected to drop what it carried, and the next record holds the
  source's cut; a module whose regions only moved lines is carried as before.
- 00a4b3e: The probes go in first, and a workspace library loaded from its build is recorded as its source

  Every seam now places its probes on the text you wrote, before any other
  transform: `testSelectionProbes` and the Vitest plugin at `enforce: 'pre'`, the
  Jest transformer ahead of the one it wraps, and the Rstest loader ahead of SWC.
  A record is named after the file, digested as its text and placed on its own
  lines, so nothing a compiler writes — decorator helpers, a generated
  constructor — is recorded, and Jest stack traces keep their lines.

  A module that ends in a `//# sourceMappingURL=` comment naming a sibling map of
  exactly one source outside `node_modules` is recorded as that source, on its
  lines, when `include` accepts it: `ui/dist/Button.js` counts as
  `ui/src/Button.ts`. A library an application imports through its `tsc` build
  is now recorded by a Vite dev server and by `vite build` alike, where before the
  default include refused it. Anything else — an inline map, a bundle's many
  sources, a map that cannot be read — is recorded under its own name.
- eb7c1bc: A case run by a named project carries the project's name in its id

  A test file run by two projects — two Vitest projects, two Jest `projects`, two
  Playwright projects — runs once under each, and the case index numbered the
  second copy, so `variance covering` listed
  `greets by name [test/greet.case.ts > greets by name#1]` with nothing to say
  which project the `#1` was. The index now carries the project each case ran
  under and spells the case by it, as Vitest prints it:
  `|compiled| test/greet.case.ts > greets by name`. The name is the case's own,
  so a run filtered to one project (`--project`, `--selectProjects`), or a shard,
  gives a case the same id a full run does. A repeated name inside one project is
  still numbered.

  The project's name is the one the runner gives it: Vitest's `test.name`, its
  `package.json` name or its directory, and an inline project without one by its
  place in the list; Jest's `displayName`; Playwright's project `name`. A Jest
  run whose projects share a test file also records that file once, rather than
  failing to write the record, and records it partial when one of those projects
  skipped every test in it.

  When you upgrade: every case of a named project changes id once, on the first
  record after upgrading, and history joined by id restarts for those cases.
  Reordering an unnamed inline Vitest project list renames its cases. A project
  without a name keeps the plain coordinate, and so does every Rstest case.
- 409d7ba: A case that evaluates a module through an inline require keeps what it entered afterwards

  Under Jest's inline requires a module evaluates inside the first case that reads
  one of its bindings. That case lost every region it entered both while the
  module evaluated and after it, such as the function a higher-order component
  returned, so a change there selected only the cases after it. The record of a
  run with inline requires is now the record of the same run without them: what
  ran while the module evaluated is flagged as loaded, and the case keeps its own
  crossings.

  A page or story case reads the same way. When a module evaluates inside the
  case's own drain, or in an earlier drain of the same case, the case keeps the
  calls it made into the module afterwards. Joining a case's drains keeps a region
  that one drain entered while the module evaluated and another entered plainly.

  A case that ran and crossed nothing is now named in the case index, with how it
  settled, instead of being left out.
- 596743a: The skill reads the state each covering test ran under

  The `variance-authority` skill has a `case-preconditions` reference: which tests
  ran a function with discounted prices mocked, the state each test covering a
  function ran under, a test's flag-off twin, how a test helper records the state
  it sets, and what to do when `--where` answers unmeasured. The skill's config
  table and its `covering` reference say that `covering` reads `names` from the
  root `variance.config.json`. The `@variance-authority/sense` and
  `@variance-authority/cli` READMEs say a case precondition records the state a
  test ran under, and link to the public case preconditions page; the
  `@variance-authority/playwright-test` README links to the renamed section.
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
- 5bb22e8: A file that declares `/// <depends path>` on a module is reached by a change to any value in it

  A changed exported value was carried to each importer by name, and a file
  that names a module with `/// <depends path="…" />` binds no name from it: it
  reads the text. So a change to `RATE` in `rate.ts` selected the tests that call
  into `RATE` and skipped `source.test.js`, which reads `rate.ts` from disk. It
  was not printed as a test the graph could not explain either. Such a file now
  reads the whole module: a test is selected, a module with a row charges every
  test that loaded it, and a file with neither selects every test that loads it,
  as the graph walk over the same edge already did for a file that changed whole.
- f8e70fe: `variance select --execution` runs every test `variance covering --line` names for a changed line

  A journey file selected the cases that entered the innermost region holding a
  changed line, and nothing else. A line that opens a region carries the text of
  the region around it, so a change to the condition in `if (ready) {` skipped
  every case that evaluated `ready` and never took the branch, while `variance
  covering --line` named those cases for the same line. Each changed line is now
  charged as `covering --line` and file-level `select` charge it: the innermost
  region, the region around it when the line opens one, and the `else` nobody
  wrote on the brace that closes a branch. `narrowByJourneys` and
  `selectJourneyFile` give the same answer, with the addon and without it.
- 0b57de8: A landing names every case its shards ran as the last run

  After `variance journeys --suite` (or `landCases`) lands several shards of one
  run, the record's last-run layer names the cases every shard recorded. It named
  only the last shard's, so `variance covering --cases last` on a landed record
  answered from that shard alone. A case a later shard retired is not named.
- 14c2790: `variance covering --line` names every case an edit to that line selects

  A line such as `if (observer) {` opens a branch and also holds the condition
  the region around it evaluates. `variance select` charged an edit to that line
  to both regions. `variance covering --line` read only the branch, so it named
  the cases that took the branch and said they were the only ones that could
  have reached the line, while every case that evaluated the condition and went
  the other way was selected by the edit. `covering` now reads a line by the
  rule `select` charges it by when it reads the coverage record, so the two
  agree there; `select --execution`, which narrows by recorded journeys, still
  charges the branch alone and can select fewer cases. A line that opens a branch or
  a function, or closes a function, also answers with the region around it. The brace that
  closes a branch also names the cases that took the `else` nobody wrote, which
  the recording places on that line. A line inside a branch answers with the
  branch alone. `coveringTests`, `coveringTestsInFile` and `testsReaching` answer
  the same way, and so do the import hops of `covering --hops` and
  `--at-distance`. `testsReaching` asked by a branch path still names only the
  tests that took the branch, and it now refuses a `line` given with a
  `function`, as `variance covering` already did: the two address a region two
  ways.
- 0fc98d7: A base row on a region of another path is not read as motion

  When the diff carried a base row onto lines where no region now has its
  structural path, case motion took whichever region stood there: a base
  `if#0/then` that landed on `if#1/then` was compared with it, and review said
  that branch lost every case it had. Now a row pairs with a region of its own
  path, or with the same branch renumbered or nested deeper by an edit inside its
  function, before it. Any other row is not compared: `CaseMotion.mismatched`
  names it with the region it landed on, coverage counts neither of them deleted
  or written, and `variance covering` and `variance review` list it as not
  compared.

  A row an edit touched pairs only with a region of the same branch, so a `then`
  never pairs with an `else`.
- f4cf1fc: A Vitest run that loads one module as its source and as its build — a package's
  own tests import `src/cart.ts` while another package's reach it as
  `dist/cart.js` — records the same regions for it on every run. Both readings
  are named `src/cart.ts`, and the record used to be whichever the runner
  transformed last, so its regions and digests changed between runs over the same
  code and tests. The source reading is now the record whenever the run loaded it,
  which is the record a run that never loads the build writes too.

  In watch mode, a rerun keeps the readings of the files that did not change and
  drops the reading of each file that did, along with every build's reading of a
  source that did. The record never describes text that is no longer on disk.
- 501e096: A scan root below the top of its checkout reads the edits under it

  `git status --porcelain` and `git hash-object --stdin-paths` both spell paths
  from the top of the checkout, whatever directory they run in. The scan's git
  tree, native and JavaScript alike, and `gitDigests` keyed their paths from the
  scan root and passed both sides through unchanged, so for a root such as
  `packages/app` an edited file kept its committed digest, a
  deleted or renamed-away file kept a digest for bytes that are gone, and an
  untracked file got none. A known-change list from such a root failed to hash at
  all. Each path git reports is cut to the scan root, one outside it is dropped,
  and each path handed to `hash-object` is spelled from the top again, so every
  digest under a nested root names the bytes on disk.
- afab7a0: A region a run cut that the record never held takes the cases around it

  When a run lands into a record whose case index cut a module into fewer
  regions, as a file read through its source in one run and through its build in
  another is, every region the run cut new used to keep only the run's own cases
  and lose the record's. The coverage rows already gave such a region the tests of
  the region around it, so `variance covering` and CI's evidence comment named
  fewer cases on those lines than selection charges. The case index now gives the
  region the cases and the load flag of the nearest region around it that the
  record held, by the rule the rows follow.

  The case index records each region's owner, the region around it that the
  rows already name, in an optional `blocks.owner` column of the same format
  version. Every case index a run of this version lays into the record writes it,
  a browser driver's included. A run's index without it, a shard recorded by an
  older build or spelled as rows, names no owner: a region it cut that the record
  never held takes nothing from around it.
- 073c96b: A run of a few test files over an edited module demotes the tests the edit
  reached, and no others

  A partial run lands over the record at the text it ran, so the next selection
  reads no diff for the edited module. Whether a test the record carried from
  before the edit runs again then depends only on whether the landing marked it
  incomplete. Two things went wrong there.

  - **A module the run did not load.** The landing re-cut its rows onto the new
    text and kept every test on them whole. If you edited a function body and
    then ran only some other test, the next selection skipped the tests on that
    function. These tests are now marked incomplete: tests on a region whose
    text moved, tests on a region the new text gained, and tests left with no
    region.
  - **An edit that runs nothing differently.** A type annotation, a type-only
    import or a comment moves the digests of the regions around it. The landing
    marked every test on those regions, so one type change and a run of one test
    file sent hundreds of tests back to run. In this repository it was 261 tests.

  Both landing paths, for a module the run loaded and for one it did not, now
  read the edit the way selection reads a diff, from the two texts of the
  module. An edit selection reads as running nothing differently marks no test.
  An edit inside function bodies marks the tests on the regions it moved. An
  edit to what the module does as it loads, such as a moved value or a changed
  import, still marks every test that loaded the module. If either text cannot
  be read, every test on a moved region is marked.

  The selector prints `none (the record was taken over this text)` for a file
  whose last run was recorded over its current text. The JSON reading is `none`
  with `kept: true`. `none — the runtime text is equal` is printed only when the
  parser compared both texts and found them equal.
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
- 5757e7c: The mainline's record fetched last stands until a nearer one can exist, not
  for 10 minutes. The line keeps only its newest record, and the nearest a
  checkout can use is the one at `HEAD`'s merge base with the mainline. A record
  at or past that merge base is read without asking the remote, and so is one
  fetched while the merge base was the one it is now. After a pull or a rebase
  moves the merge base, the line is asked once. `variance select` and
  `test:since` therefore stop waiting on the remote every 10 minutes in an edit
  loop, and every job of a CI run reads the same record however far apart the
  jobs start.

  `FetchedMainline.base` keeps the merge base the line was asked at, in
  `fetched.json`. `earlier.reused` on a `MainlineRecord` says why the record
  stands: `'nearest'` at or past the merge base, `'asked'` when the line was
  asked at this merge base. The reader's note says the same. A line's answer
  that it gave no record still stands for 10 minutes.
- 29d0bf1: `textAtRecording` reads the paths a caller asks about outside the set it named without starting a git process for each one. From the second such path at a commit, the commit's tree is listed once, and a path whose bytes on disk hash to the commit's blob is read from disk. Any other path is still read from git. The window over the named set is not moved by an outside path, so the named paths keep being read in batches. On this repository it saved `variance select --suite unit` 222 git processes and about 1.6 s. The texts it returns are unchanged.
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
- 7f86832: A test file whose cases were retained keeps the regions they reach

  A review that did not run a test file keeps that file's cases from the base, and
  a region already counted them as reaching it. The test files that moved were
  counted from the cases that ran alone, so a file that did not run was reported as
  no longer entering every region its retained cases still reach. A test file now
  moves by the same cases a region does, so a file that did not run moves only
  where its retained cases stop reaching.
- 8bac30b: `review` no longer reads a suite's cases at lines the change moved

  A run that skips every test file it selected keeps no case. Its record then
  holds its coverage rows re-cut to the tree's lines, and its case index carried
  at the lines of the text before. `review` took such a suite as having run the
  changed file as the tree holds it. With `--coverage` it listed each region a
  second time, at its old lines and as run by no case, beside the same region at
  its current lines with the cases that entered it. The warning, the "Where no
  case ran" section and the graph all named the old lines.

  A suite's cases are now read as the tree's only where its case index stands at
  the lines of its coverage rows, as well as at the tree's text. The same rule
  decides whether the review of the suite named with `--suite` says what the
  change did or what it might do: when that suite's index was carried past its
  rows, the review says what the change might do, and notes that the record was
  made before the change. With `--coverage`, a suite whose index was carried gives
  way to the suites that ran the file, and answers alone only where none did.
- ac60045: A recorded run keeps the install it ran on

  When a run lands, the lockfiles and `package.json` files that differ from its
  commit are kept beside the module texts a run already keeps, and
  `coverage.runs.json` names them under `installed`, `{}` when the run ran on the
  commit's own install. Runs at one commit over two different installs name none,
  and neither does a recording made before this field existed: nothing is assumed
  about an install no run recorded, nor a value there that is not an install.
  A test a later run leaves standing keeps the install it ran on in its
  `standing` entry, for as long as it stands there. `standsAt` hands the install
  to the selection when every test it reads at the journal's commit ran in those
  runs, and each stand carries the install all of its tests ran on. A newer
  snapshot that moves the runs record to its own commit drops the install the
  record kept, which was measured against the commit it named before.
- fa48984: A Vitest, Rstest, Jest or Playwright Test run removes the scratch it made and
  nothing else. It no longer prunes the rest of the cache once a day as it ends,
  so whichever run finished first no longer clears what other runs left. Run
  `variance prune` to clear it, or let `variance run` do it at its end.
- a9e72ea: Loading a Vitest config that uses `withTestSelection` does less before the first test runs:

  - Importing `@variance-authority/sense/vitest` no longer loads the package's whole index, or `oxc-parser` and `oxc-resolver` with their native bindings, which nothing in the seam uses. The import takes about 20 ms instead of 34 ms.
  - In a git worktree, `git rev-parse` runs once instead of twice. The primary checkout's cache directory is read from the worktree's git layout, which already names that checkout's root. The directories are unchanged.
- 6f6ae7a: A changed value selects the tests that read it on every import path, its own file's included

  A value change is charged to the tests that ran code reading the moved name. The
  walk follows it from the declaring file to every file that imports it, under the
  name each importer hands it on as. A file reached a second time was skipped, even
  when the second path carried it under another name. So when `gauge.ts` imported
  `bounds.ts` directly for `unit` and, through `ceiling.ts`, for `LIMIT` re-exported
  as `ceiling`, a change to `LIMIT` never asked `gauge.ts` about `ceiling`, and a
  test calling the function that returns it was left out. Now a file reached again
  is asked about the names that path carries and no earlier one did. Each file is
  still read at most once per name, so the walk costs what it did when every path
  carries the same name, plus one read of the declaring file when an import brings
  its value back to it.

  The declaring file is now one of the files asked. A file that read its own value
  through an import, such as `self.LIMIT` after `import * as self from './limits'`,
  or `L` after importing `LIMIT as L` back through a barrel, was never charged for
  that read. Now it is, and a test that loaded the file by an edge the graph lacks
  is still named in `unseen`.
- 211bbcd: Shards landed with `variance journeys <shard>...` keep the install they ran on

  Each shard's seam keeps the lockfiles and manifests that differed from its
  commit in the runs record beside its snapshot. The landing kept none of that,
  so `variance select` after it compared the install from the commit. A bump the
  shards had already run on, not yet committed, read as moved, and every test
  that loaded the package ran again. Now the landing reads each shard's
  `coverage.runs.json` and records the install they all name. A shard whose runs
  record is missing, does not name its snapshot's commit, or did not observe
  every test its snapshot holds names no install, and neither do shards that ran
  on different installs: the landing then keeps none, and a later selection
  compares from the commit. `@variance-authority/sense` exports `shardsInstall`,
  the rule the landing reads them by.
- 0d89fcb: A shard of a run that selects nothing records the files it ran and nothing else

  A Vitest or Jest shard places its files by the times the mainline's record
  holds, and reading them can fetch that record into the shard's cache. The fold
  then laid it under the shard's run, so every shard's record held every test
  file of the mainline, and `variance journeys` refused to fold them: a test file
  belongs to one shard. A shard of a run that selects nothing now lands on no
  base, so the shards fold over the base as one unsharded run would have landed.
  A selected shard still records over the base its selection was cut from.
- b6d8450: A Vitest config wrapped by `withTestSelection` runs under `--sequence.shuffle`
  and `--sequence.shuffle.tests` instead of failing before its first test with
  `TypeError: Inner is not a constructor`, and shuffles its files under
  `--sequence.shuffle.files`, which ran them unshuffled. A shuffled run prints its
  seed so you can run it again in the same order: in the banner on the line after
  `RUN`, where Vitest prints its own. On Vitest 2 and 3.0, a `--reporter` named on
  the command line leaves the seed out of the banner, and the run prints it on
  stderr instead: `variance-authority: running tests with seed "…";
  --sequence.seed=… runs them in this order again`.
- cbe5a7c: `sourceCut` is exported from `@variance-authority/sense/test-selection`: it cuts a text into the rows a seam records for it, with the digests a landing compares when it cuts the text again.
- 59e34f6: A test that loaded a build of a types-only module stays recorded whole after a run that did not load it

  For a module that declares only types, `tsc` writes `export {};` and a source
  map with no positions in it. Variance Authority records that build under its own
  path. A Vite dev server hands the build to the plugin with its
  `sourceMappingURL` comment blanked, and the record took its digest from that
  blanked text, which matches no file on disk. A later run that did not load the
  build checked the digest against the file on disk and treated the build as
  edited. It cut the build again and demoted every test that had loaded it. The
  next run of those tests recorded the blanked text again, so the cycle repeated
  with every run that skipped them. In this repository, each run after a one-line
  edit demoted the 98 test files that load `packages/core/dist/artifact.js`, and
  the run after it ran all 98 again.

  A module recorded under its own path is now digested and cut from the file on
  disk. Blanking the comment moves no offset and no line, so its regions are the
  same. Coverage written before this release still holds the old digest. The first
  run that lands over it demotes the tests on such a module one last time.
- e87d26a: `distanceFromView` and `distanceByExecution` also place a test the record
  holds incomplete and the diff did not enter, by the shortest import path it
  ran to a changed file it loaded. So `distances` can hold a test outside
  `narrowing.entered`. A test with no such path is left out of `distances`.
- 2ba40f7: An execution index is told JSON or columns by its frame, not its first byte

  A JSON execution index that opens on a tab, a carriage return or a byte order
  mark now reads as JSON; it was taken for columns and refused as "not a
  variance-authority execution index". `isEncodedExecutionIndex` now answers
  true for bytes framed as a column file — a header length that fits and a JSON
  header naming a version and its sections — whatever the low byte of that
  length is, and otherwise looks for `{` past a byte order mark and JSON
  whitespace.
- 879baa1: Undoing an edit to a module your tests ran now selects those tests

  A run over an uncommitted edit records the edited text, and the next selection
  reads your change from that text. When you put the file back the way the commit
  has it, the diff from the commit no longer names the file, so the selection
  never read it and skipped the tests that had run the edit: you could edit a
  module, run the tests it reached, put it back, and the next run selected none
  of them. A module whose rows were recorded over a kept text, and that the diff
  does not name, is read from that text to the commit's, so putting it back
  selects the same tests the edit did. A patch handed in with `--diff` is still
  read as the whole change.
- b75761a: `ask journey-map` and `ask slowest-tests` name only the path you asked about when nothing holds it

  When a path was in neither the recording nor the files git lists,
  `journey-map` and `slowest-tests` offered another recorded path as the one you
  meant: one a typo away, or the recorded files that share its file name, so
  `src/test-selection/since.ts` was answered with `src/commands/since.ts`, a
  different file. Two paths are two files, so the refusal now names the asked
  path, says it read the recording and the files git lists, and that both name
  each file from the repository root, and names no other path. The same holds for
  `docs_journey_map` and `docs_slowest_tests` over MCP.
- 299e8f9: A changed value read through a file the parser cannot read selects the tests that loaded that file

  When a change moves an exported value, selection reads each importer for where
  it uses the value, and follows the importers that pass it on. An importer with
  no coverage whose text cannot be read, such as a Flow `.js` file that
  re-exports the value, used to pass nothing on. A test that read the value
  through it was not selected, and was reported only as `unseen`, and only when
  the declaring file had coverage. Now every test that loads such an importer is
  selected, found by the file graph's walk over its importers, with a `reader`
  reason naming the value, the declaring file and the importer. It is no longer
  listed in `unseen`. A test that mocked the importer is left out. A suite that
  declines the graph for files with no coverage (`unmeasured: 'nothing'`) still
  selects nothing here.
- b7297e0: Another build of an unedited module no longer sends its tests back to run

  A module your suite loads both as source and as its package's built output is
  recorded once, under the source's path, but each build cut its regions with
  digests of its own text. Layering a run that loaded one build over a record
  that held the other read every region as edited and marked every carried test
  that crossed them incomplete, so the next selection ran them all: one test file
  layered over a full record of this repository's unit suite sent half of the
  suite's files back. A region now counts as edited only when the module's source text
  changed, and a run layered over the other build keeps the carried tests whole.
- cb8a52f: A source index another release wrote is no longer reported as damaged

  After an upgrade, the first command that read the source index said it was
  damaged and read only up to its first bad segment, and in CI it refused with
  the same words. The segments were whole: an earlier release had written them in
  another format version. Now the reader names both versions, for example that
  the index was written in format version 15 and this release reads version 18.
  On a workstation it rebuilds the index and says so, and `variance index` prints
  `source index rebuilt over one written in format version 15`. In CI the refusal
  names both versions and asks you to run `variance index` with this release
  before the command that reads it. `ask orient --files` over such an index says
  which version wrote it and that `variance index` rebuilds it.
- 3a47694: A region the case index lays by name no longer takes the cases of its namesake

  Regions that share a name, such as two `useEffect(() => …)` callbacks, were
  paired by name and order when a landing laid the held case index onto a new
  recording. Delete the first effect and write a new one behind the second, and
  the old second body's cases landed on the wrong region. A later edit to the
  surviving body then selected the removed effect's test and skipped the test that
  ran it. Now the landing reads the `git diff -U0` hunks between the held text and
  the recorded one. A region the hunks leave alone keeps its cases at the lines
  they place it. A region they touch carries none, so its tests count as changed
  and selection runs them. When either text cannot be found, the whole file counts
  as changed.
- 525d1a6: A changed value that a file converts at top level as it loads is read as a load
  of that file, so the tests that load it are selected. `const doubled = feature * 2`,
  `` `${feature}` ``, `-feature`, `feature == 1`, `key in feature`,
  `feature instanceof Base` and `{ [feature]: true }` each convert the value, and
  the conversion can throw or run the value's own `valueOf`, `toString` or
  `Symbol.toPrimitive` when the file loads — `1n * 2` throws. A test file holding
  one is selected even when nothing reads the binding afterwards. A plain copy, an
  object value, `===`, `!==`, `!`, `typeof`, `??` and a condition convert nothing
  and still select only the tests that read the binding.
- 73f40a8: `variance_changed_tests` prints what each case said, with the call that said it, on the case's line, as `variance covering --since` does.

  `variance covering` prints what each case said, and its twin, in every answer that lists cases. The `--since` text carries them on each case line, and the whole-file and plain `--line` or `--function` answers print each case's twin without `--where`; under `--format json` the answer carries `twins` in every form. A twin comes from the case's own test file, and a large set prints as its count and the first three names. `--where` counts out of the cases that covered what you asked about, not the whole record. When a case says one value twice, the row keeps the site that said it first. The `afterEach` warning, the invalid-value warning and the misplaced-call error name the call site from the checkout, as the row does, under every host that knows the checkout, including a runner built on `@variance-authority/sense/runner`.
- 5cd0075: The first run laid over a record that crossed a checkout — a seeded worktree, a
  mainline record fetched in CI, a shared one — names the commit that record's
  coverage stands at as the commit of the cases it replaced. A crossed record keeps
  its cases and drops the run that wrote them, so that commit used to go unnamed,
  and `variance review` and `covering --cases last` after the CI record job folded
  its shards over the mainline's record had no commit to diff the replaced cases
  from.
- 10336d0: A file a package's `exports`, `main`, `module` or `bin` names now ships in the
  code map whatever its name says, and so does every file it loads. A package
  that publishes `./src/jest.ts` as `./jest`, or `./src/playwright.ts` as
  `./playwright`, used to have it read as a test because a runner is named on
  the path, which left it out of the package's closure in `variance layers` and
  out of the shipped files a transitive rule in `variance restrictions` starts
  from. A package whose manifest names none of its files still starts at the
  files its own code never imports, and a test file is still not one of them. A
  package inside a test's fixtures directory ships nothing, as before.
- d2010f9: A Vitest run that loads one module as its source and as its build credits each
  test with the regions it ran. Both readings are recorded under `src/cart.ts`,
  and reading the build's crossings against the source's region table credited a
  test that ran the build with a branch it never took. Each
  reading's probes report under the file the transform was handed, and the record
  holds the regions both readings cut, with each reading's crossings read through
  its own table.
- e57edf9: An `else if` transformed by esbuild is recorded on the line it was written on.
  esbuild opens the `else` line with the origin of the `if` above it and gives the
  nested `if` none, so the `else` region was recorded from the line above, held
  the nested region strictly inside it, and a line query on the `else if` line
  answered without the tests that ran the `else`. The same module loaded through
  its build was recorded on the right line, so the answer changed with which of
  the two a run transformed last.
- 951a696: Every shard of a landing is compared with the base, and a module cut from another text is unmeasured

  When `variance journeys --suite` (or `landCases`) lands several shards at one
  commit, every shard's before layer is now cut from the case index the landing
  began with. A later shard's was cut from the index the earlier shards had
  already laid, where the modules they recorded stand at the new text. The layer
  was still named at the base commit, so `variance review` and `covering --cases
  last` paired those rows through the diff onto the wrong regions, and reported
  cases that had not moved as lost.

  The record's last-run layer now names the text each before module was cut from
  (`beforeTexts`). A module whose text at the base commit is another one is not
  compared, and the motion lists it as `Not compared, the cases before were
  recorded over another text than <commit> holds`. A record written before this
  names no texts, and is compared as it was.
- ad8aab7: A JavaScript module with JSX in it is recorded

  The probes read a module in the dialect its extension names, and `.js`,
  `.mjs` and `.cjs` name JavaScript without JSX. A React component written in a
  `.js` file did not parse, so it ran without probes and was reported as not
  instrumented, while the reader that finds its imports read it with JSX and
  found them. On MUI's `mui-material` that left `Button.js` and every other
  component out of the record. The probes, the cuts and the readers now share
  one dialect, which reads those three extensions with JSX; `.ts` keeps its own,
  where `<string>value` is a cast.
- 3208693: Landing a run asks `git status` which files moved in the same shape the scan asks it, so a checkout with git's untracked cache turned on answers from the cache instead of reading every directory again. On a 41,000-file checkout with the cache in its index, the question takes about 53 ms instead of 100 ms. The texts a landing keeps are unchanged.
- 2831390: Landing a run no longer reads the preconditions of tests that the run did not touch. Their names and digests are carried over by dictionary id, as untouched module rows already are, so a one-file run now spends about half as long layering the coverage record. The bytes it writes are unchanged.
- c95307c: Landing a run no longer decodes the cases and regions of the case index that the run did not touch. A carried case or region is copied by dictionary id, and each test file the index holds is checked once rather than once per case, so laying a one-file run over a 6,800-case index takes about 55 ms instead of 95 ms. The preconditions of a carried case are copied by id too, rather than parsed and spelled again, so the landing's cost no longer grows with how many distinct preconditions the index holds. A later shard of a landing reads only the modules of the landing's first index that a shard recorded, rather than every module it holds. The bytes it writes are unchanged.

  The native case fold now spells a precondition's number as `JSON.stringify` does: `0.000001` rather than `1e-6`, and `123456789012345680000` rather than `1.2345678901234568e20`. Every writer of the case index now stores a case's preconditions in the same spelling.
- 71c765f: A case that work outlived is one row in a Jest journey artifact

  A case is written when it settles, so work still running after it arrives as a
  second frame under the same file, name and id. The native fold behind Jest
  journey artifacts wrote that frame as a second case, `file > name#1`, and
  charged its coverage and what it said there. It now joins every frame of a case
  into one row, as the JavaScript fold does: the regions any frame entered,
  `stopped` only when no frame finished, and what every frame said. A stitch of
  shard artifacts carries the same rows.
- 2cf7575: Reading the recorded text in a partial clone now works on Git before 2.44, including the 2.43 that Ubuntu 24.04 ships. That Git exits at the first object it would have fetched instead of answering `missing`, and every module read as unverified; now the paths are fetched together in one request.
- d043a1b: A mainline publish with `--collected` retires every test file the record holds
  and the runner no longer collects: its row, what it crossed, its cases and
  their Eyes journals leave the published record, and `variance share --suite`
  says how many it retired and names one. A record is laid over the one before
  it, so a test file that was deleted, renamed or moved to another suite kept its
  row in every record after, and every reader carried it: `variance select` read
  each file changed since it last ran as changed for it. A runner list that
  names none of the record's test files is refused, rather than retiring every
  row.
  `collectedRecord` in `@variance-authority/sense/test-selection` makes the cut.
- f11d94e: A region written between two siblings no longer costs its neighbours their
  cases. `variance coverage`, `variance covering` and `variance review` pair each
  base region with the region its lines moved to through the diff from the commit
  the base was recorded at, rather than by its place
  among regions of the same name. Three `.filter` callbacks where there were two
  used to report the last one as having lost every case and a new one as having
  gained them; it now reports the inserted callback as written and nothing lost.

  `caseMotion` and `coverageChange` take the diff as `diff`, read by
  `hunksByFile` from `@variance-authority/sense/test-selection`.

  A diff read from a directory reached through a symbolic link, as every
  temporary directory on macOS is, now names its files from that directory rather
  than climbing out of the link and back in, which matched nothing.
- 4a8be98: Selection reads `module.require('x')` as the load it is. A file that calls
  `module.require` is now a file with a load no name traces, as a bare
  `require` already was, so when a module it imports changes, its tests are
  selected instead of passed over for reading none of the changed names.
  Another object's `require` method is still not a load. The module reader and
  the readers of a changed value now ask one definition of what a require is.

  The dependency lexicon parses a declaration file that publishes no names once,
  not twice: the `export =` reading asks the tree the module record was read
  from.
- 8bf5143: An edit to a module loaded as both source and build selects by region again

  Each region's digest is now cut from the lines of source it maps to, not from
  the text a build emitted, so the source and the build of one module record the
  same digests. Before, after a real edit to such a module, comparing the two
  builds' digests read every region as edited and selected every test that loaded
  the module. Records written before this release compare once against the new
  digests: the first edit to a module after upgrading selects every test that
  entered it.
- a4f55c1: One walk carries a change to every file that loads it

  `@variance-authority/core/relate` exports `carried`, the walk against the
  arrows that `dependentsOf`, its narrowed form and test selection's two importer
  walks now all run. You pass seeds, each with what its change carries — the
  whole file, or the names that moved — and a step that says what one importer
  does with what reached it. The walk owns the worklist, enters each file once
  per name, ends on any cycle, and treats a step with no answer as the whole
  file. A walk you write over the graph gets the same answers on cycles,
  self-imports and re-exports as the ones the selector runs, with no loop of your
  own.
- d1789f5: Printed messages say what was recorded

  A Playwright test's precondition line reads `ran under network=mocked` instead of
  `arranged network=mocked`, and `no preconditions recorded` instead of `nothing
  arranged`. With `varianceExecution` off it reads `so no variancePrecondition call
  was recorded`. `variance review` prints `nothing records where this change
  starts`, `variance journey` prints that the execution journal `has no entry for
  this run’s subjects`, and the Vitest selection reason reads `worker reported
  which files passed`.
- 0eb4156: A cache prune that cannot remove an entry now says so. `applyPrune` returns each such entry in `unremoved`, with its error, and `prunedLine` prints one line for it: `cache: could not remove <path>, <rule>: <error>`. `variance prune` exits 2 when any entry stayed, where it used to print `cache: nothing to prune` and exit 0.
- 89d177b: A region that a test file which did not run still reaches no longer reads as having lost every case

  When only some test files ran at a commit, `variance review` and `variance covering --cases last` compared only the cases of the files that ran. Two kinds of region were reported wrongly. A region the files that ran stopped reaching read as `lost`, and the review said "Lost every case against the base", though test files that did not run still reached it. A region those other files had reached all along read as `gained` as soon as a file that ran reached it too.

  The cases of test files that did not run at the commit keep their earlier recordings, and they now count at both ends of the comparison. A region they reach keeps them: it reads as `thinned` when only one case is left, and as unchanged otherwise. A case recorded by any run at the commit is not counted this way. Each test file's own reach is still reported. `caseMotion` takes these cases as `retained`.
- 98b31be: Two callbacks on one line stay two regions when a run reads the module twice

  When a run loads one module as its source and as its build, the two readings
  are joined into one record. A region the two readings share is matched by its
  kind, name, path and lines, and two callbacks handed to one call on one line —
  `items.find(a) ?? items.find(b)` — match on all of them: both are
  `f/find.arg0`. The join kept the first and landed every crossing of the second
  on it, so the record held one region where the code has two. The tests that
  reached only the second callback were credited to the first, and a review
  reported the second as code no case ran, while the function it alone calls
  was reached. Regions of one shape are now matched by their place among each
  other, the n-th onto the n-th, in the record a run writes, in case indexes
  merged across shards and in the journeys stitched from a run's stores.
- dcb6301: A shard that cut unchanged text differently keeps every other file's cases

  When you land shards with `variance journeys --suite`, or a runner lands a run
  into its record, a module the run recorded from the same source text as the
  record keeps the cases the record held for it, by address, as its coverage rows
  already did. Before this fix, the cases were dropped wherever the two cuts
  numbered a site's seats differently. The same text is cut differently when a run
  reads a file through both its source and its build: that run keeps only the
  regions both readings cut alike, such as a multi-line `await`. The dropped cases
  belonged to test files the shard never ran. CI's coverage comment then reported
  hundreds of regions as having lost every case on a pull request that did not
  touch those files.

  When the texts differ, or one side's text is not known, the numbering still
  decides, as before. `landCases` and `layCases` take the text each held module
  was cut from as a new last argument, which `textsOf(coverage)` builds. A run's
  `modules` on `LaidRun` give its own texts, and `CaseRunFiles.sameText` passes
  the answer to `layerCaseIndex`.
- 4fe70b5: `variance ask search` finds a name from the words it is written in

  A query of several words matches a name when each word matches one of the
  words the name is written in, split at a change of case or between a letter and
  a digit, so `kept reading` finds `keptReading` and `parse http response` finds
  `parseHTTPResponse`. A search index written before this is encoded again on
  the next read.
- 316e56f: A function written in front of an anonymous one no longer takes its tests

  An anonymous function is addressed by its place among its siblings. When you
  write a new one in front of a recorded one and run only the new test, the run
  used to carry the older tests' crossings by address onto the new function, and
  the function they ran read as entered by nobody. A run landed over such a shift
  now carries nothing across it, in the record and in the case index alike, and
  the tests that were on the module are run again, as a merged record already
  did.
- 3c91236: `variance select` decodes a path once per recording it reads. Finding a file's row searched the sorted path column and decoded every row it probed, and every search probes the same rows first, so one selection decoded the same few thousand rows tens of thousands of times. Whether a mock disowns a crossing now asks whether the test mocks the file before it reads which tests crossed the block, and a column read again in the run it read last no longer moves that run to the back of its cache. On a recording of 200,000 modules and 2,000 test files, answering a diff of 100 scattered files takes 27 ms instead of 117 ms on an M4 Max, with the same answer.
- f049a42: `variance select` reads each importer once per selection

  A changed file with no instrumented row is answered by the nearest files that
  import it, and a file many changed files reach was read again for each of them:
  two binary searches over the record's paths, each decoding a path at every
  step, then the crossings of its rows. It is read once, and every changed file
  that reaches it gets that answer under its own trail. The mocks a selection
  checks are read once per selection rather than once for the rows and again for
  the walk, and a test's path is decoded once per test rather than once per
  crossing.
- efaac7f: A selection reads the recorded texts of the files it checks, and not the rest of the diff

  `narrowByExecution` checks each changed module that has a recorded row against
  the text at the record's commit. Before, the reader from `textAtRecording`
  fetched texts over the whole diff. It read files that no test ran and that
  nothing would ask about, so it started more `git cat-file` processes than the
  check needed. Now the selection passes `sourceAt` a third argument, `asking`.
  It holds every changed path the selection reads a text under, and it is
  complete before the first ask. The reader fetches those paths together and
  nothing else. On a diff where most changed files have no row, `variance select`
  starts fewer `git` processes, and its answer is the same. A `sourceAt` you
  write yourself can ignore `asking`.
- 8694a2d: A run whose workers finish in a different order now folds the same way. The test-file journals Jest and Vitest workers write, the trees a Vitest case runner writes, and the contributions staged Playwright and Jest workers leave were read in whatever order the file system listed them, and the fold sums durations, joins what each case said it arranged and keeps one fixture digest per name in the order it reads. The same run could record a different duration, precondition or head order each time it ran. Each is now read in an order decided by what it holds, which no worker's finishing time changes.
- afa40da: Stitched shards keep two cases that share a name apart. A shard that ran only the second of them numbered it as the first, so the stitch joined them and the first case took the second's regions and preconditions. Each shard artifact now carries the runner's id for each case. The stitch joins cases by that id and numbers the union as one fold over every shard would.

  A fold now refuses a file where a repeated name would be numbered onto a case literally named that way, such as a second `pays` and a case named `pays#1`. The error names the file and both names.
- 4f8ce22: The case index stands at the lines a landing moves a module's rows to

  When a landing moves a module's rows to another text, it re-cuts them by
  address. A module edited on disk is moved this way by a local run that did not
  record it, and by a repin onto a newer milestone this checkout did not record it
  in. A shard that recorded the module but kept no case of it moves it in
  `variance land`. In all three landings the case index kept that module at the lines
  it was recorded at. Every reader asks the index by line: selection, `variance
  covering`, coverage, the MCP changed-tests tool and `variance review`. After
  two lines were written above a function, they all named the cases of the
  function that used to stand there. A change to the function's own body selected
  none of its cases.

  After each landing, the held cases of every module whose rows moved are now
  laid onto the rows' new cut. This is the rule a run's own recording of the
  module already followed: each region by address and kind, and a region new to
  the text takes the cases of the region around it. When no region's cases land,
  the module leaves the index, as a module no run kept cases of is absent from it,
  rather than standing at lines no text holds. An index that went stale this way before this
  release is repaired the next time a landing moves the module.

  `followRows`, exported from `@variance-authority/sense/test-selection`, lays a
  landing's case index onto the rows it landed; `variance land` calls it.
- 163ba37: A recorded Vitest 4.1 run no longer prints `Importing from "vitest/runners" is
  deprecated since Vitest 4.1` once for each test file. The case runner extends
  the `TestRunner` that Vitest 4.1 exports from `vitest`, and imports
  `vitest/runners` only on Vitest 2, 3 and 4.0, whose root does not export it.
- 55f1bc9: The Playwright and Vitest integrations keep the render cache out of the baseline directory

  The store the `variance` fixture opens, the store `createVariance` and `observe`
  open, and the store the Vitest plugin opens all paint into `renders/` in the
  checkout's cache, where `variance run` paints. Each one prunes that directory by
  the rules `variance run` applies: the fixture when a worker tears down, a
  `createVariance` session when it closes, once per process, and the Vitest
  plugin when the run closes. The baseline directory holds baselines only, so the
  `.variance/baselines/**/by-document/` line in `.gitignore` and a store built only
  to set `cacheRoot` are no longer needed: delete any `by-document/` directory
  left under your baseline root, since nothing prunes it there. A `store` you pass
  in is unchanged. Finding the cache reads the root `variance.config.json` the
  way `variance run` does, so a file that is not JSON, or a `cacheRoot` that is
  not a path, now fails the fixture and the plugin as it fails the CLI.

  `renderCacheIn(cache)` from `@variance-authority/store/durable` returns the
  `renders` directory inside a cache directory, so a store you build can share
  that cache and its bound. `cacheRootFor` from the new
  `@variance-authority/sense/cache-root` entry finds the checkout's cache without
  loading the rest of Sense. `@variance-authority/vitest-browser` now depends on
  `@variance-authority/sense` for it, which installs Sense's parser and resolver
  with the plugin; the plugin does not load them.
- 03e87d3: The Jest seam declares the packages it requires

  `@variance-authority/sense/jest-setup` requires `@jest/globals` and
  `jest-circus` inside Jest's sandbox, and the manifest did not name either for
  you: `@jest/globals` was a development dependency and `jest-circus` was not
  listed. Both are now optional peers at `^30.0.0`, beside `jest`. Your Jest
  answers both, as before: the runtime answers `@jest/globals` itself, and
  `jest-circus` is Jest's default runner, read only when it resolves.
- bcc9eaa: The README leads with the runner selecting itself, and the skill shows the edit loop

  `@variance-authority/sense`'s README now opens with a wrapped Vitest or Jest
  run that leaves out what a diff cannot reach once `VARIANCE_AUTHORITY_SINCE` is
  set, and the selection API follows as the way to ask for the skip list
  yourself. Its retirement paragraph describes how a run over an edited module
  reads the edit from both texts, rather than marking every test that ran it.

  The `variance-authority` skill's test-selection reference adds the loop an agent
  runs after each edit, nearest tests first, and says that a wrapped runner
  resolves `@variance-authority/cli` from the project.
- 8af638a: A module your own `enforce: 'pre'` plugin compiles is recorded on the lines you wrote

  `withTestSelection` placed its plugin after yours. Vite runs the `enforce: 'pre'`
  plugins in the order of the array, so a compiler of yours in that group, such as
  `vite-plugin-solid`, rewrote a module before the seam read it, and every region
  of that module was recorded on the compiled text's lines. A Solid component came
  out a line or more off, and its digest did not match the file on disk. The
  seam's transform now asks Vite to run first, so it reads each file ahead of every
  transform that does not ask the same, wherever its plugin sits: yours, and those
  a root config puts ahead of a project's under `extends`.

  A `load` hook, or a transform of another plugin that also asks to run first and
  sits ahead of the seam, still hands it changed text. Each test file that imports
  such a module now fails with an error that names the module, rather than
  recording it on lines you did not write. Let that file load as it is on disk, or
  leave it out of `include`. A variant of a file, such as `?raw` or any other
  query, is not the file and is not refused, and neither is a file whose
  `sourceMappingURL` comments Vite blanked after reading its map. When your files
  run in a page, `vi.mock` loads its mock under the file's own name, so there such
  a module goes through as it came and is not recorded.

  The same blanking reaches Storybook's probes: a module whose inline map comment,
  or a map in another directory, Vite blanked was recorded as not instrumented,
  and is now recorded on the file's own lines.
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
- 24a1932: `covering --where` narrows the cases listed, not the state

  `variance covering --where` reads the state of a line, a function, a range of
  the file or a changed region over every case that covered it, and lists only
  the cases that said what was asked. A line three cases ran no longer reads
  `alone`, or *the only case that could have*, because `--where` kept one of
  them; a region a stopped case could have reached stays a hole when `--where`
  leaves that case out. `stopped` names every case that could have reached it and
  stopped first, since it is the evidence for the state. In the whole-file text, a
  range none of the kept cases covered says so rather than that no named test
  covered it.

  `formatCoveringChange` takes an optional `state` on each region and words the
  region from it: a region only an unlisted case ran reads *covered only by cases
  not listed here*, not as a hole, and is not counted as nothing covered.

## 0.14.0

### Minor Changes

- b71e2ed: A checkout's record moves onto a newer mainline record its HEAD contains

  A checkout's record keeps a ledger beside it, `coverage.layer.json`: the mainline record it was laid on, and the test files its own runs observed with the commit and working tree each ran over. When `select` or `variance share --suite` reads a newer mainline record whose commit HEAD contains, the record moves onto it, and every test file this checkout did not run reads the newer one. A record of a commit HEAD does not contain changes nothing. The `record of "<suite>":` line names the mainline commit, the distance to HEAD, and the test files this checkout ran.

### Patch Changes

- d5a51ca: A partial clone fetches the texts at a recorded commit in one request

  In a clone made with `--filter`, such as `actions/checkout` with `filter: blob:none`, the files changed since a recording's commit are on the remote until something reads them, and `git cat-file --batch` fetched each one in a request of its own. Reading a recording's text now asks without fetching first, fetches every blob it found missing in one request from the remote that promised them, then reads those again. On a blobless clone of Material UI from GitHub, fifteen texts took 9.0 s fetched one at a time and 0.7 s fetched together. A fetch that fails falls back to fetching one object at a time, as before. A full clone runs nothing extra.
- cf7d8d4: A test a partial run did not observe runs again after its code was edited under that run

  When a run of some tests lands over an uncommitted edit, the record keeps the edited text and selection reads later changes from it. A test that was not in the run but had entered an edited region kept its crossing and stayed whole, and the next selection, diffing from the kept text, saw no change and skipped it — though it never ran over the edit. Landing now demotes every such test to incomplete, so it runs at the next selection and is recorded again. An edit at a module's top level demotes every test that loaded the module and was not in the run.

## 0.13.0

### Minor Changes

- ebbec80: A call the source leaves short is placed from what the case ran, and no test runner's config is read

  The journeys walk no longer reads Vite's or Vitest's `resolve.alias`. When an import resolves to no function, the walk places the call on the one function the case entered that a file of the checkout exports under the imported name. That is the default export for a default import, and the member for a call through a namespace import. When the import names a workspace package, the function must be exported from that package. An import of a Node builtin, or of a package a manifest declares and no workspace holds, is never placed this way. When several entered functions match, the call is reported as ambiguous, and the walk's other inferences still get a turn. An import that resolves to a function the case did not enter stays where it resolved. `variance index` counts both outcomes in its journeys line, and the orient legend names a recorded caller.

  `@variance-authority/sense` no longer exports `runnerAliases`, `runnerConfigs`, `runnerDigest`, `keptRunnerAliases`, `unlistedRunnerAliases`, or the types `RunnerAlias` and `RunnerAliases`. `NativeJourneysPrepared` loses the `aliased` and `runnerUnread` fields, and `prepareJourneys` on the native binding takes the Node builtin names as a new last argument.
- 7dda58a: A worktree's first test run lays the mainline record last fetched on this machine, with its runs record, into its own layer, and falls back to the primary checkout's record only when nothing was fetched. `seedTestCoverage` returns which one it laid and `noteSeeded` prints it. The runner integrations never fetch: `lastFetchedMainline` reads the name a fetch writes last, as `fetched.json` beside `<cache>/share/read/<suite>/`, and `layFetchedMainline` lays what it names. `FETCHED_MAINLINE`, `mainlineReadRoot`, `readFetchedMainline` and `writeFetchedMainline` are exported for a fetcher of your own.
- 573afba: A third-party name in `ask search` and `ask symbol` says whose manifest offers it

  Each installed third-party name in a `variance ask search` answer gives its version, the manifest that offers it, how that manifest declares it (`dependency`, `optional`, `peer` or `dev`), and how many times the code under that manifest imports it, with the first import as `file:line`. `variance ask symbol` prints the same line above the declaration. With `--from` or `--to`, `ask search` offers a name only when the manifest that owns one of those paths declares or imports its package. A package that only another workspace declares is left out, even when the path imports that workspace. When no third-party name matches, the answer says how many packages it searched and under which manifests. The next `variance index` rewrites the dependency lexicon with these fields.
- 573afba: `variance ask stack --from <path>` lists every third-party package a path can use

  It takes no words. `variance ask stack`, and the `docs_stack` tool on the workspace API server, read the manifest that owns the path and list each package it declares or that the code under it imports: the version, the role (`runtime`, `dev` or `types-only`), how the manifest declares it, and how many times the code imports it, with the first import as `file:line`. Imported packages come first, then the ones declared and not imported, then the ones whose imports were not read. A declaration the resolver could not read is listed with the reason. A page is 40 rows unless `--limit` says otherwise, and `variance ask` takes `--offset <n>` to skip rows. Each page ends with how many rows remain and the `--offset` that asks for the next page. The answer reads only the dependency lexicon that `variance index` writes and opens no installed package. `dependencyStackNative` in `@variance-authority/sense` is the call it makes.
- 573afba: Python, Rust, Swift, Java and Kotlin files store their size

  The source index stores the bytes and the lines of code of every file a tree-sitter grammar reads, as it does for JavaScript and TypeScript. A line of code is a line with something other than a comment or whitespace, and a comment is a node the language's grammar names as one, such as `line_comment` and `block_comment` in Rust. A Python docstring counts as code. A file with a syntax error is still sized, and a comment inside the part the parser could not read counts as code. A file the grammar cannot parse at all has no size. `fileSizes` returns these files without `blocks`, because the instrument does not cut them into regions. The source index format moves to version 15, so an existing index is rebuilt once.
- 573afba: `variance index` refreshes the dependency lexicon from what changed

  Each refresh records what the dependency lexicon was built from in `dependency-lexicon.built.json` beside it: the digests of the source index segments, the files beside `source-index.bin` that hold its data, and the modification time and size of every installed file and `node_modules` directory it read. When all of them are the same at the next `variance index`, the refresh reads nothing and prints `dependency lexicon: unchanged, nothing read: …`; `refreshDependencyLexiconNative` in `@variance-authority/sense` returns `unchanged: true`. When source files changed, `dependency-lexicon.merge.json` lists the import requests each source file writes. The refresh opens only the source index segments added since the record, replaces the requests of a file written again, drops those of a deleted file, and copies every workspace and package pair whose inputs are the same. A source index that does not extend the recorded one, a changed manifest, or a segment whose digest does not match makes the refresh read everything. Either way the lexicon it writes is the file a refresh from nothing writes. Workspaces that resolve a package to the same install share one reading of it, and import specifiers that resolve to the same entrypoint share one entry, so two refreshes over one install write the same entry and a refresh over an unchanged install reuses it rather than reading the package again. An edit that keeps an installed file's modification time and size is not seen until that stamp changes.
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
- 573afba: One `variance index` works at a time on a machine

  The update and the follow-ups of `variance index` each use every core, so two checkouts indexing at once, for example a repository and one of its git worktrees, take turns. The second waits for the first, and prints once on stderr which process it waits for and which checkout that process indexes:

  ```text
  waiting for process 48213, which is indexing /home/you/other-checkout: one index at a time uses this machine's cores
  ```

  The update and the follow-ups each take the turn separately, so a short update in one checkout does not wait for the follow-ups of another. The turn is an operating-system file lock at `<temporary directory>/variance-authority-<user id>/index-turn`: a process that crashes lets it go, and two users on one machine do not wait for each other. `variance index` stops with an error that names that directory when it is a link, belongs to another user, or others can write in it; remove it, or set `TMPDIR` to a directory of your own. `@variance-authority/sense` exports `inIndexTurn`, which runs a function in the turn, `indexTurnPath` and the `IndexTurnHolder` type.
- 573afba: `variance ask orient --files` names the cases that ran a file by importing it, and gives every share and package flow as counts

  The recording credits no case with code that ran while a module was evaluated. For such a file, `orient --files` finds the recorded test files that import it, over the source index, and counts their cases: `5 cases ran it, 3 of them by importing it`. When the source index names no importers, the line says so. In the packages part, every share has its count beside it, and a share over fewer than 10 uses is printed as the count alone, for example `3 of 7`. The package flows of the recorded cases are headed `Observed:` and count the packages each case ran code in together, as combinations and not as calls from one package to another. A `variance ask search` answer that lists exported names ends with the `variance ask orient --files` question for the first file it names. `orientAround` in `@variance-authority/sense` reads the packages and the external dependencies around a set of files in one pass.
- 573afba: `variance ask search` finds an installed package by what it says it does

  `variance ask search --query "state management"` lists, after the name matches, the installed packages that describe that job. When `variance index` refreshes the dependency lexicon, it stores the word stems each installed package uses: from its manifest `description` and `keywords`, its README headings, its package name, and its exported names with the first sentence of their documentation. A package is listed when those stems contain at least half of the distinct stems of the query. A package whose own description, keywords or headings contain them comes before one that matches only through its names. Each row gives the version, the manifest that offers the package and how it declares it, how many times the code imports it, the package's description, and the query words it matched. A question reads only the stored stems and opens no package. A dependency lexicon written before this release answers without these rows until the next `variance index` rewrites it.
- 573afba: `variance ask symbol --from <path>` answers as the workspace that owns the path

  For an installed third-party name, `--from` takes a file or a directory, and the answer uses the manifest that owns it: the version installed for that workspace and the signature declared in that version. Two workspaces that install different versions of one package each get their own signature. When that manifest neither declares nor imports the package, the answer says the name is not usable from the path and lists every manifest that offers it, each with its version.
- 573afba: `variance journeys` lands each shard's case index with its snapshot

  `variance journeys`, given shard snapshots, merges them into the record this checkout reads, which is landing them. It now also merges the `<coverageFile>.cases.bin` beside each shard into the case index beside the landed snapshot, replacing the cases of every test file that shard ran to the end, and `covering`, `coverage` and `review` answer from the result. The landing prints `cases of N snapshots laid over <index>`. A shard that ran a test file to the end with no case index beside it removes the index, and the landing says why. When another process holds the record's lock, nothing is written and `journeys` exits non-zero with `nothing landed at <path>: another process is holding <file>.lock. Land again once that run ends.`

  `@variance-authority/sense/test-selection` exports `landCaseIndexes` and `withIndexLock`, the two a landing of your own needs to write the snapshot and its case index under one lock. The Storybook and Playwright recorders merge a run's cases into the case index rather than replacing it. When another process holds the case index lock, they keep the snapshot they wrote and print `variance-authority recorded this run's files, but not its cases: …`. Every reader opens the case index beside the snapshot it reads.
- 573afba: `variance layers` gives each package its dependency layer and its tier, and against a base names the packages whose own code changed them

  A package that imports no other package of the repository is layer 1. Any other package is one more than the highest layer among the packages it imports. `variance layers` lists every package by layer, read from the code map that `variance index` writes beside the source index. `variance layers --against <index>` compares the checkout with a source index built at a base. It lists each package whose own dependencies changed its layer, with the packages it started or stopped importing, and gives the number of packages that import it and changed layer only as a result. Packages that appeared or vanished are listed apart. The command exits 0 whatever it finds. With `--format markdown` it prints nothing when nothing changed, and its first line is `<!-- variance-authority:layers -->`, so a CI job can post, update or delete one pull-request comment from it. `--format text` and `--format json` are the other two formats.

  Declare `tiers` in the root `variance.config.json` to also place each package by how much code it pulls in. It is a list of line budgets, largest first, for example `"tiers": [200000, 20000, 1000]`. Each entry is one tier, numbered from 0: here tier 0 is 200000, tier 1 is 20000 and tier 2 is 1000. A package is in the highest-numbered tier whose budget fits its size, so a package of 15,000 lines is tier 1 and one of 500 lines is tier 2. Tier 0 holds every package, whatever its size, so its budget only labels it. The size is the lines of code, without blank lines and comments, in the files the package ships and every file they import, through `import()` and through further imports, up to the imports of installed packages. The files a package ships are its files that are not tests and not used only by tests. Type-only imports are not counted. Nobody writes a package's tier down; its imports decide it.

  With `tiers` declared, `variance layers` prints each package's tier, lines and files next to its layer. When part of a package's code could not be sized, such as a stylesheet, a file the index could not parse or an import it could not resolve, the tier prints as `tier ≤ 1`: tier 1 or a lower-numbered one. It names, once, the packages whose manifest has no `exports`, `main`, `module` or `bin` naming a file of theirs, because their shipped code is then taken to start at the files the package's own code never imports. Against a base, it reports tier changes the same way as layer changes, with each package's own lines before and after.

  `variance ask orient` numbers dependency layers from 1. The code map format changes, so a checkout indexed by an earlier version has no layers to read until `variance index` runs again. `packageLayers`, `layerMoves`, `tierMoves`, `declaredTiers`, `parseTiers`, `tierOf` and `tierLabel` in `@variance-authority/sense` are what the command reads.
- 573afba: `variance restrictions` checks imports, import chains, layers and package sizes against the rules in `.relations.json` files

  A `.relations.json` is a list of rules, or an object whose `rules` is one. A rule is `{ "from": …, "to": …, "type": "allowed" | "restricted", "message": … }`, where `from` and `to` are a folder, a glob or `*`, written relative to the directory of the file. It is the `restrict` rule of `eslint-plugin-relations`, written as JSON and checked over the imports in the source index. For each import, every tracked `.relations.json` in the directory of either end, or in a directory above it, applies. The deepest file is read first, the first rule that matches decides, and an import no rule matches is allowed. `variance restrictions` prints each restricted import with the rule file that decided it and exits 1 when anything is restricted, 0 when nothing is. `--format json` prints the findings as `violations`, `chains`, `capped` and `tiers`.

  Three more kinds of entry are checked:

  - **`"transitive": true`** on a rule checks it along chains of imports, type-only imports included: from each file a package ships to every file its imports lead to. A test file never starts a chain. Each finding is the last import in the chain, the one into the restricted file, because that is the line to change. It is printed with the shortest chain and the number of shipped files that lead to it.
  - **`{ "for": "packages/*", "maxLayer": 5 }`** fails the check for each package under `for` whose layer is above 5, as `variance layers` numbers it. When several entries name one package, the lowest ceiling decides.
  - **`{ "for": "packages/*", "maxTier": 1 }`** fails it for each package whose size is over the tier 1 budget of the `tiers` in the root `variance.config.json`, the second entry of that list: 20000 for `[200000, 20000, 1000]`. When several entries name one package, the smallest budget decides. A package whose measured lines fit the budget, but with files that could not be sized, is printed as undecided and does not fail the check.

  A transitive rule or a `maxTier` stops and asks for `variance index` when the code map was built from an older source index. The command refuses, with the file and the rule number, an entry that mixes `for` with `from`, `to`, `type` or `transitive`; an entry with both `maxLayer` and `maxTier`; `maxTier: 0`; a tier the config does not declare; and any `maxTier` when the config declares no `tiers`. `relationBetween`, `chainBetween`, `restrictedImports`, `restrictedChains`, `cappedLayers`, `cappedTiers` and `shippedFiles` in `@variance-authority/sense` are what it reads.

### Patch Changes

- cbd3b60: A test run that fails before it ends takes its shims off

  The setup and case-runner modules the Vitest and Rstest seams write under `.variance-authority/` are now removed when the process exits, if the run's own end did not remove them. Before, a Vitest run that failed before any file ran — a typecheck whose checker could not start is one — exited without calling a reporter or closing its server, and left both files in the project.
- af7e1b5: `variance journeys <shard>...` now writes `coverage.runs.json` beside the snapshot it lands. Before, it left the record describing the runs before the landing. The fold counts as one run at the shards' commit and follows the same rules as `landRun`. At a new commit, `standing` is carried forward from the record it replaces, and `over` names the commit the snapshot stood at. A test that record cannot place is listed in `standing` at that record's `over`, marked `assumed: true`, and carried there, so a later run's `over` no longer moves where `test:since` reads it from; `test:since` reads an assumed entry as an assumption and says so. A test that last ran at the commit a run lands at, and that the run did not observe, is listed there rather than left out. At the commit the record already names, the fold's test files are added to `files` and `over` is kept. `over` is written whatever the history between the two commits, without asking git, so a landing outside the checkout records the same thing as one inside it. `variance review` now asks git, where it runs, whether the runs' commit descends from `over`. When it does, the change is read from `over`. When it does not, as when the main line's shards land over a branch's runs, the review takes the path it takes for runs laid over nothing: the mainline record, or a refusal. When git cannot say, because the clone does not hold `over` or is shallow and its history between the two is cut, the review is refused, naming the commit to fetch. A record with no `commit` is asked about the checked-out commit. A record whose `over` is its own `commit`, which a first run at a snapshot already at that commit writes, starts there. A record whose commits are not full object names is refused. The review sets `GIT_NO_LAZY_FETCH`, so git 2.45 or later never fetches `over` from a partial clone's remote; older git ignores the variable, and a partial clone that lacks `over` fetches it from its promisor remote when asked. A snapshot at the run's commit beside a record of another commit is read as a landing that renamed its snapshot and not its record: the run names the commit the record names as `over`, and carries `standing` from that record, so landing again repairs the runs record. The same shape is left by a snapshot landed by an earlier `variance journeys`, which never updated the record, and by a snapshot restored without its runs record beside an older one: the first run at the snapshot's commit then starts at the commit that record names, and a review whose runs do not descend from it takes the path runs laid over nothing take. Outside a checkout, where neither names a commit, no start is written. A runs record the landing cannot read is written afresh, as `landRun` writes one, and the landing names it on stderr. The record is staged and renamed under the snapshot's lock, like the snapshot. A landing that fails leaves both unchanged. `@variance-authority/sense` exports `commitRunsAfter` and `writeCommitRuns`, the rules and the write `landRun` uses, and the `RecordedTests` type they read.
- dd303b6: A line deleted above a module's first statement or below its last selects no test

  The recorder starts a module's region at its first statement and ends it at its last, so a license comment above the imports, or a comment after the last function, is in no region. Selection read a deleted line there as a line the recording never saw, and charged every region of the module: deleting a license comment beside a change to one function selected every test that ran any function of the file. That line now charges nothing, the same as a line inserted between two functions. Text inserted above the first line of such a file is read the same way.
- b3c1bdf: `variance ask uses` and `ask symbol` answer for a name that no entry publishes but that another package imports by the path of its file, such as `addTax` from `@acme/lib/src/internal/math`. They no longer refuse it. Each import is listed with its file and line and marked as a deep import, past the entry the package declares, or as an import by path from a package that declares none. `symbol` also says where the name is declared and why nothing publishes it. A name that is exported without being published and that nothing imports is still refused, and the refusal names the file and line that export it.

  A workspace package with none of `exports`, `main`, `types` or `typings` is no longer skipped. `ask packages` and `ask entrypoint` list it by the files and names other packages import from it, each with the importer's file and line, and none of those imports are called deep. A `.js` `main` with no `types` and no `.d.ts` beside it opens at the `.ts` or `.tsx` source of the same stem, as TypeScript reads it.
- e3a1af5: A `pnpm-lock.yaml` that opens on `---` compares its install

  A pnpm that pins itself writes the lockfile as two YAML documents: the package manager and its configuration dependencies first, the install second. TanStack Query's lockfile has this shape. The reader refused it at line 1, so every lockfile change made `variance select` and `yarn test:since` run the whole suite. It now splits the file where pnpm does, reads both documents, and a bumped package selects the tests that entered a module importing it. A byte-order mark and CRLF line ends read the same as pnpm reads them. A refusal names the line in the file, not the line in the document.
- a91e761: A test run recorded over an edit keeps the text it ran over

  A run's line ranges count lines in the text on disk while the suite ran, and the commit the recording names holds a different text whenever the tree was dirty. Selection used to charge every region of such a module and ask for a recording over a clean tree, so the ordinary loop — edit, `yarn test`, then revert or commit — ran every test that ever entered each file it touched. On Zod that was 2 of 199 test files skipped where 197 could be.

  Landing a run now keeps the text of every recorded module git reports as changed, in the cache under `.texts/`, named by the digest the recording already holds. `variance select`, `variance covering` and `yarn test:since` read a change to such a module from the kept text to the text on disk. A module is still charged whole when its text was not kept: edited again while the suite ran, or the cache cleared since. The note then says so, and that the next run that loads the module records it again.
- 573afba: A test run refused by a busy snapshot lock prints only that it recorded nothing

  When another process keeps `coverage.bin.lock` for the ten seconds a writer waits, the Vitest and Rstest plugins and the Jest reporter write neither the snapshot nor the case index, and print one warning: `variance-authority recorded nothing from this run: another process is holding <file>.lock: nothing was recorded rather than merged over whatever it is writing.` When the snapshot was written and the case index lock beside it is the busy one, they print `variance-authority recorded this run's files, but not its cases: another process is holding <file>.cases.bin.lock, and the cases were dropped rather than merged over whatever it is writing.` The warning that a run instrumented 0 modules, so selection from its snapshot will select nothing, is printed only when the run wrote a snapshot.
- db025cb: A worktree's first run, or its first landing, seeds a runs record beside the snapshot it copies from the primary checkout: a copy of the primary checkout's runs record, with no run of the worktree's in it. So after partial runs in the worktree, a test it never ran is read from where the primary checkout's record says it last ran, and is selected once a change reaches it. A test that record does not place is read from where its runs started and reported as assumed, in the worktree as in the primary checkout. When the primary checkout has no runs record, or one naming another commit than its snapshot, nothing is seeded. `variance review` in a worktree that has not run still asks for `--since`, and the worktree's first run at the primary checkout's commit starts its own change rather than counting as another run of the primary checkout's.
- f80460c: `variance index` keeps a file it declined until the file changes

  A file the scan declines by its bytes — over the size it opens (`largestFile`, one megabyte by default), or a module that is not UTF-8 — is recorded with its reason and no edges. That record names the bytes it declined, by Git's object name, so an update over an unchanged checkout keeps it and reports `0 read again`, without opening the file to decline it again. On Material UI that file is `packages/mui-icons-material/lib/index.js`, at 2.4 MB. A decline for size holds only while the checked-out file is still over the limit, because under `core.autocrlf` or LFS Git's object is other bytes than the file. A file that could not be opened or read is tried again on the next update, and so is a declined file Git names no bytes for: one reached through a symbolic link, an ignored file, or any file outside a Git checkout. A scan that passes its own `largestFile` counts that limit as part of its configuration, so raising the limit reads the declined files.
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
- 2f75494: `review --since` compares only the test files a run before this commit recorded

  After a whole run into an empty cache and a selected run at the same commit, `review --since HEAD` reported every region the unselected files entered as gained: 231 on TanStack Query, 153 on Zod, where nothing moved. A run laid over no case index now names its files as having no base until a run at the commit runs them again, and `review` leaves them out of the comparison and lists them: "Not compared, no case of these was recorded before this commit's first run".
- 9d9c635: `variance select` no longer skips a test that a partial run left out when a file it entered changed after it last ran. It reads each test from the commit `coverage.runs.json` says it last ran at, reads the files changed since then whole for that test, compares the install at that exact commit, and prints a note for each such commit. When the runs record does not say where a test last ran, the note says which commit it was read from instead. A test file that is no longer on disk is left out of the reading and named in a note; a test git does not list, such as a generated or untracked one, is still read from where it last ran. An install that cannot be compared, because git cannot resolve the commit it is compared from, skips nothing. A patch handed in with `--diff` is read as the whole change, and a note says so when some test last ran before the journal's commit. `readCommitRuns` refuses a `coverage.runs.json` that is there and cannot be read, or is not a JSON object, with an error that names the file; `variance select` refuses it too, except under `--diff`, where it leaves out the note and says why. The lockfile in the working tree is read and parsed once per selection. `@variance-authority/sense/test-selection` exports this reading as `standsAt` and `readingFrom`, with `askPerStand`, `withoutFiles` and `wholeEntry`, and `yarn test:since` uses the same code, so both read a `standing` entry marked `assumed` as an assumption and say so. A runner's `landRun` and `variance journeys` write a `coverage.runs.json` they cannot read afresh and name it on stderr, through `heldCommitRuns`, which is exported with the `StandingEntry` type of a `standing` entry.
- 1b227e5: `coverage.runs.json` carries `standing`: for each test in the snapshot that the runs at its commit did not observe, the commit it last ran at, oldest first. `landRun` carries it forward from the record it replaces, so after partial runs at two commits a test that neither ran still names the commit before both. A record written before this field reads as every such test standing on `over`. `over` and `files` keep their meaning.

## 0.12.0

### Minor Changes

- 0d67928: `symbol` names the README of a dependency that ships no declarations, and the passage that names the symbol
- 509e699: `variance coverage` lists the files no suite recorded. The source index now stores each JavaScript and TypeScript file's bytes, lines of code and the regions the instrument would cut from it, so the report adds a `source:` block: how many product files are in scope, which of them no suite recorded, by directory, and a second ratio over every region in that source. The files the test harness loads, which are what the preconditions every test declares reach through their imports, are listed apart as before reach, counted within the scope's own entry points, and counted as run in that ratio, which says what share of the run they are. Without `--from`, the source is what every declared directory's entry points reach, and each directory gets a row of its own. `--packages` gives every workspace the root `package.json` names a row, counted over its own files and over everything they import. `--from <dir>` measures one part of a monorepo apart: what the directory's entry points reach along its imports, with shared packages it imports included. Entry points are declared in the root `variance.config.json` under `entrypoints`, for example `{ "packages/apps/next": ["app/**"] }`; a directory with none declared starts from every file under it. `sourceScope`, `fileSizes` and `matchesGlob` in `@variance-authority/sense`, and `parseEntrypoints`, `declaredEntrypoints` and `sharedPreconditions` in `@variance-authority/sense/test-selection`, are what it reads. The source index format moves to version 14, so an existing index is rebuilt once.
- dad30ec: `journeysAmong` answers with the calls a chosen set of tests placed

  The prepared journeys now keep which cases placed each call, not only how many. `journeysAmong(root, cases, suite)` takes cases by their position in the recording and returns every call those cases placed, counted among them, with how many cases placed it in all and how the call is known. Nothing is truncated. So a question that kept 15 of the 50 tests through a file maps what those 15 reach, and a call only the other 35 made is left out. Journeys prepared by an earlier walk are prepared again on the next `variance index`.
- 63751d2: `variance ask orient --files` names the calls into and out of each file

  `variance index` now walks each case of the latest recording over the static call graph and writes the result beside the source index. `orient --files <path>[:<line>]` reads it: for each file, the functions the most cases ran, the functions in other files that call into it and those it calls, each with its case count and how the call is known, and the package flows those cases take through the file. With a line, the calls narrow to the function holding it, and a line written after the recording says so. When the recording or the index changed after the walk, the answer says `not prepared` and why, and never answers from an older walk. The walk resolves an import the way the test runner did, through each Vite or Vitest config's `resolve.alias`.

### Patch Changes

- 6cee6cf: The dependency lexicon no longer enumerates every file a package's `./*` export opens; a subpath through a pattern is read when a source file imports it
- 4bea04c: A region an edit beside it renumbered, such as the second of two callbacks after the first was deleted, is no longer read as one region lost and another gained. Siblings of the same name are paired by their cases first, and `caseMotion` returns the ones it paired this way as `renumbered`, which the motion text counts on a line of its own. Each test file's line now names the functions it entered and left, grouped by file, instead of a count of regions. `variance review --format markdown` draws the same motion as a Mermaid diagram, from test files to directories, above the folded text. `variance review --from-run <run id or URL>` downloads the `variance-review` artifact with `gh run download` and prints the review the run made.

## 0.11.0

### Minor Changes

- c2c4a55: `variance coverage` counts how much of the code your suites load each declared suite runs, from the case index each suite already records: one share per suite, all over the same total, how many regions more than one kind of suite runs, and how many only one kind runs. With a base, which is each suite's mainline record in the share, or `--suite <name> --against <record>`, it prints each count at the base and now, and the regions gained, lost, written and deleted that add up to the change. `--format markdown` prints a table for a job summary. It exits `0` whatever the numbers are. `countCoverage` and `coverageChange` in `@variance-authority/sense/test-selection` are the counts it prints.
- 7556a03: The cache is inside the checkout. Without `cacheRoot` in `variance.config.json`, it is `node_modules/.cache/variance-authority` at the repository root, so a coding agent whose sandbox allows writes only in the working tree records and reads the same cache as your terminal and CI. `XDG_CACHE_HOME` is no longer read; `VARIANCE_AUTHORITY_CACHE`, an absolute path, names the cache directory for a harness that keeps its runs apart. A recording under `~/.cache/variance-authority` is not read, so the first `yarn test` after upgrading records again. `variance index` also publishes the value `variance ask` answers from, so `ask search` answers in a fresh checkout, and prints a `questions:` line saying where it is or why it could not be written. [The cache](https://variance-authority.dev/docs/cache) page describes the order.

  `readWorkspace` in `@variance-authority/help` takes `packs`, whether the scan reads bytes from Git's object store, and `saveIndex`, whether publishing also writes the scan's records back to the source index; `variance index` turns it off, because it has just published that index itself.

### Patch Changes

- 73d6aff: Reading a journey file for a change decompresses only the runs the question reads: the changed modules' regions, their test sets, and the strings they name. A module is found by a binary search of the file's sorted paths, and a file whose module rows are out of order is answered through a table of every path instead. Every journey file is now written with its module rows in code-unit order of path.
- 2418e90: Instrumented code, worker journals and module records name every module by its repository-relative path, and the cache no longer keeps `names.bin`. Every record file already stores its paths in its own sorted table, so a `coverage.bin` or `journeys.bin` reads the same on any machine and needs no table from the one that wrote it. A Jest run no longer transforms a file a second time after its first recorded run, because the module's id is no longer part of the transform's cache key. The first run after upgrading transforms every file once, as Jest's cache key changes.

  A worker journal whose module row carries a number, and a module record filed under one, are no longer read: nothing writes either. The native addon is now installed by renaming a copy over the old one, because macOS kills a process that loads a `.node` file rewritten in place.
- 56282b1: `variance index` exits `2` with `source index not written: <reason>, at <path>` when the file system refuses the index, instead of reporting it built. `updateSourceIndex` returns the refusal as `refused`; a scan anywhere else still treats an unwritable cache as a cold next run. A `variance ask` question no longer narrows the source index it reads: a workspace whose path runs through a link, such as a checkout under macOS's `/var`, is scanned whole, and a scan of only some of a repository's directories publishes its answer without writing over the index of the whole. Before, either one could leave `variance select` unable to trace a lockfile bump to the tests it reaches.

## 0.10.0

### Minor Changes

- 947337c: A test-selection recording keeps each test file's and each test case's duration as its runner reported it

  The coverage file gains a `tests.duration` column: the whole milliseconds Vitest, Jest or Rstest reported for the file, or the `duration` you pass to `startRecording().finish()`. The case index gains the same column for each case: Vitest's task result, Jest's assertion result, Rstest's test result, or the `duration` of a case in the `cases` you pass to `finish()`. A file or case the runner reported nothing for has no duration, never zero, and recordings written before this open with every duration absent.

  `variance ask slowest-tests` (`docs_slowest_tests`) lists the files, then the cases, the latest recorded run spent longest in. `--from <path>[,...]` keeps the tests declared under those paths, `--to <path>[,...]` keeps the tests the recording says entered code in them, and the two combine; counts are within that scope, a `to` path the recording has no row for is named as unrecorded, and a path in neither the recording nor the checkout is refused with the nearest recorded path. `recordedDurations` and `recordedPaths` in `@variance-authority/sense` are the reading behind it. `didYouMean` and `nearest` move to `@variance-authority/mcp/tools`, so both binaries suggest a name the same way.
- 486caa3: Declare the test suites your repository runs, each with its kind, under `suites` in the root `variance.config.json`: `{ "suites": { "unit": { "kind": "unit" }, "stories": { "kind": "visual" } } }`. The kind is one of `unit`, `integration`, `e2e` and `visual`. Each declared suite records on its own, under `suites/<name>/` in the cache, with its case index and runs log beside it, so a run of one suite never replaces what another recorded. A worktree seeds each suite from the same suite in the primary checkout.

  Every recording integration takes a `suite` option: the Vitest, Jest and Rstest seams, `startRecording`, `recordExecution`, the Playwright reporter and `varianceExecution`, and the Storybook collector's `tests`. Once `suites` is declared, a run that names no suite, names one the file does not declare, or names both a suite and a `coverageFile` stops before it starts. A repository that declares no suites keeps its one record. `testCoverageFile` and `readableTestCoverage` take `{ suite, cacheRoot }` as their second argument, where they took a bare `cacheRoot` string, and `declaredSuites`, `parseSuites`, `recordFileFor`, `SUITE_KINDS` and `SuitesError` are exported from `@variance-authority/sense/test-selection`. The CLI refuses `suites` in a config file below the repository root.
- 75417b5: Python, Rust, Java, Kotlin and Swift are read only by the grammars built into the native addon, and a scan needs the addon to start. The WebAssembly readers are gone, and so are `web-tree-sitter` and the grammar packages that came with them. On a machine where the addon does not load, a scan stops before it opens a file and says why the addon did not load. It no longer lists files it cannot read. If the addon is built without the grammars, files in those five languages are recorded as unknown, with that reason. A scan whose native batch fails now fails with that error. It used to retry file by file without saying so.

  Kotlin files now read their package and imports. Until now the addon's Kotlin reader looked for node names from a different Kotlin grammar, so every Kotlin file was recorded as asking for nothing. It also publishes a top-level `typealias` and `val` now.
- daf1de1: A service with no host filesystem, such as a Cloudflare Worker, can now write journey parts. Set `parts` or `VARIANCE_AUTHORITY_PARTS` to an `http(s)://` address, and start `receiveParts(directory)` from `@variance-authority/sense/journey` on the host to serve it. Each journey's frame is sent before its scope's promise settles, so a runtime that ends a request's work with its response still delivers it.

  `testSelectionProbes({ journeys: true })` installs the journey head under the build's `label` before any instrumented module runs. A realm now holds one collector: `collectJourneys()` returns the installed one until it is closed. A part file is named on its first write, so a head can be installed at a Worker's global scope.
- d68ad38: A Playwright run's recording times its spec files and test cases with `testInfo.duration`

  Each test's `testInfo.duration` — the body, its `beforeEach` hooks and the fixtures set up for it — is recorded on its case in the case index and summed onto its spec file in the coverage file, so `variance ask slowest-tests` ranks Playwright tests beside Vitest, Jest and Rstest ones. A retried test is timed as the sum of its attempts. A run whose workers stage their contributions carries the durations, and each case's retry outcome, through the fold the reporter makes.
- 7b431e0: `variance review` says what a change did, after the suite ran it: how each changed module was edited, the changed regions no case covered and those only tests further than one import away covered, the cases added and removed, the changed files the tests declare as preconditions, and the installed packages the lockfile changed. It prints `text`, `markdown` or `json`, and `--out <dir>` also writes `review.json` and `review.md`. The markdown starts with a hidden marker line, so a pipeline edits its own pull request comment instead of posting another.

  Every run of the suite now writes `coverage.runs.json` beside the recording: the commit it ran at, the commit the recording stood at before the runs at that commit, and the test files they ran. A retry or a second shard at the same commit keeps that starting point. `variance review` with no `--since` starts there. `commitRunsFile`, `readCommitRuns` and `landRun` read and write it from `@variance-authority/sense/test-selection`, and `testsGovernedBy`, which names the test files that declare a given file as a precondition, is exported beside them.
- e6d586a: Runs at one commit add to `cases.before.bin` instead of replacing it, so a suite split over several invocations keeps the replaced cases of every file it ran. `cases.last.json` names the commit those cases were recorded at under `before`, and drops it once a run at the same commit runs a file again, because that file's replaced cases are then the commit's own. Its `files` lists every test file the runs at the commit announced.

  `variance review` compares with those cases and leaves out, and names, what the base's branch changed after their commit. `--against` is no longer needed in a pipeline, and no copy of the case index is either. `variance covering --cases last` names that commit too.

### Patch Changes

- 86e9f94: `variance select` and `variance review` read the record your mainline published when the root config gives the suite to the share with `"carry": "share"` and your checkout has no base of its own: `select` when the suite has no recording here, and `review` when the runs here were laid over no recording and no `--since` names a start. The record is kept under `<cache>/share/read/<suite>/<commit>/`, never where the suite records. `select` says on stderr which record it read, and its `--format json` journal adds `from`, `mainline` and `distance`. `review` starts at the commit the mainline published at and compares cases with that record's; for a record published past the merge base it starts at the merge base, names both commits, and leaves the record's cases out. Its `base` is `mainline`, with a `mainline` field naming the line, suite, commit, distance and kept path. When the mainline's record cannot be read — a share section that does not parse, a share that refused or could not be reached, a record that cannot be kept, or one that does not read, names no commit, or was recorded at a commit other than the one it was published at — a note says so and what the share answered, `select` skips nothing, and `review` is refused with the same note. A per-case index that does not read is named and left out. The record a branch published to its `branch/<name>` line is never read. `@variance-authority/sense/test-selection` exports `rootConfig`.
- e341793: A relative import of a declaration-only sibling resolves to its `.d.ts`

  In a package of shared types, where `config.d.ts` imports `./context` and only `context.d.ts` exists, the import was unresolved, and a change to one declaration reached none of the files that import it. A declaration file is now tried last, when the request finds no other file inside your repository or outside it, and `./context.js` finds `context.d.ts` the way `nodenext` writes the request. A module, a stylesheet or a `.json` file of the same name stays the target, and so does a `.js` beside the declaration, because the `.js` is what a runtime import loads. A declaration under a build's `outDir` never answers this way, so a request into built output resolves the same whether you have built or not. Stored records are read again once, because the rule changes what they hold.
- 68c9240: `export default name` records `name` as the export's `local`, where it recorded `default`. The exported name already says `default`, and the identifier is what joins the default to the file's own declaration or to the import it republishes, through that request's bindings. A default that is an expression or an anonymous declaration still has no `local`. Stored parses are read again once, because the source index they are kept in moves to a new version.

  Help follows `export default name` to its import by that `local`, so a comment between `default` and the name no longer stops it with "no declaration there says what it is". A name the file declares is still answered by its declaration: `export const logger = OriginalLogger` is a `const`, as TypeScript's declaration emit publishes it.
- 46bc11b: An import into a `build/` directory Git tracks lands on the file it names. The scan already read a tracked `build/` as source, but it declined any resolved target under a directory named `build`, so an import such as `./build/build` in Docusaurus's `src/commands/cli.ts` kept its specifier under `unresolved`, and an edit to that command reached nothing that imports it. A tracked `build/` file is now a target like any other, whichever way the scan reads the tree. An import of one that your change adds or removes lands on the same file, so selection walks from it when it asks the `sideEffects` field what loading it does. A `build/` your `.gitignore` covers stays declined, a scan with `digests: false` declines every `build/` because it does not ask Git, and `dist/` and the other output directories stay declined whatever Git tracks. Stored records are read again once, because records change where they point.
- c4b2e6e: A `tsconfig` whose `extends` names one of your workspace's own packages, such as `"@company/tsconfig/base.json"`, no longer makes every run cold after a file is added, moved or deleted. The source index follows that `extends` the way the resolver does, through the package's `node_modules` link and its `exports`, back to the tracked `tsconfig` it names, and reads the `paths` and `baseUrl` there. One added file then rebuilds only the records whose imports could have been answered from the directory it landed in. Until now any package `extends` removed that bound for the whole tree, so one added file rebuilt every record. The bound still does not hold when an `extends` names a package that is not installed, a base installed from a registry, a file outside your checkout, an absolute path, or a file not named `tsconfig*.json` or `jsconfig.json`. In a repository whose `tsconfig` extends a workspace package, the first run after upgrading rebuilds every record once, because the configuration digest the records are keyed on changes.
- fd1f3fc: An import that resolves into a workspace package's built output is read as the source file it is emitted from, taken from the `outDir` and `rootDir` the package's `tsconfig` names. A workspace whose manifests export only `./dist/index.js` now has file edges between its packages, so `variance reach` walks from a changed source file into the packages that import it, and the answer is the same whether or not the packages were built. Output whose source was deleted is not a target. A config that sets `noEmit` is skipped, so a package that type-checks with `tsconfig.json` and builds with `tsconfig.build.json` is read through the second. When two configs write into one `outDir`, the first whose `rootDir` holds the source answers. A config that sets `emitDeclarationOnly` maps only declarations, so code a bundler writes beside them is read as it is. A package under `node_modules` is never read this way. A `sideEffects` pattern that names built output, such as `./dist/register.js`, matches the source it is built from. Stored records are read again once, because the rule is part of their key.

## 0.9.0

### Minor Changes

- be8f5fa: `variance covering --since <ref> --against <record>` says which regions a change's tests moved

  Two case indexes are compared region by region, and each region whose cases
  moved is lost, hidden, thinned or gained. Each test file says how many regions
  it now enters and no longer enters. The files the base branch changed after the
  base was recorded are left out and named. `--cases last` makes the same
  comparison against the cases the last run replaced. `--format refs` names each
  moved region's cases by number. `caseMotion` in
  `@variance-authority/sense/test-selection` is the comparison, and each region
  carries the cases at both ends as the records hold them.
- 2f0b151: A changed JavaScript or TypeScript file whose edit is a comment, a type or formatting no longer seeds the file-graph walk. `variance reach` leaves it out of the list and names it on stderr, and refuses a diff made only of such files. `variance run --since` reaches no component through it and no longer runs the whole suite over it. `runsAsBefore` in `@variance-authority/sense/test-selection` reads, for each file of a diff, which of its exports changed since a commit; an empty list is a file that runs what it ran.
- 9b0c94d: `variance covering --cases last|<test file>` answers from the chosen cases instead of the whole suite

  `last` is the run that wrote the case index last. A test file is every case the
  index holds for it. The answer starts by saying which cases it was read from,
  and `--format json` names them under `scope`. `caseLayerFiles` in `@variance-authority/sense/test-selection` names
  the files beside the index that record the last run and what that run replaced.
- 0b81e06: Sense has one module reader now: the native addon. The JavaScript reader it used without the addon is gone. On a machine where the addon does not load, reading a module fails with the reason instead of falling back to a slower second copy. That copy had already fallen behind: it never recorded the names read off `import()` or a namespace.

  A React component in a `.js`, `.mjs` or `.cjs` file now reads with its JSX, both in the file graph and when test selection reads a change. The addon used to leave JSX off for those extensions. A scan without the addon hid the problem, and on a machine with the addon those files got no edges, and a change to one was charged as a file that does not parse.
- 2958674: `variance reach` and `variance run --since` walk from the exports a JavaScript or TypeScript edit changed, not from the whole file. A file that imports only exports the edit left as they were is not reached, and a barrel passes each changed export on under the name it republishes it as. Stderr names the changed exports of each file, and `variance reach --format json` lists them under `exports`. A namespace import, a `require`, a dynamic `import()` and an import that binds nothing are still walked whole. `affectedBy` in `@variance-authority/core/relate` takes `moved`, the exports each seed changed, and `relationsOfFiles` takes `uses`, the names each import binds; `readPublishedSources` in `@variance-authority/sense` returns that lookup, read from the parses the index already stores.

### Patch Changes

- A scan of a Swift package no longer crashes Node 24 and 25. `Package.swift` is now read by the addon's Swift grammar. The WebAssembly grammar made V8 abort with `Fatal process out of memory: Zone` while it compiled.
- fce1fd6: `variance covering --format refs` numbers each case once and names every range's cases by number

  The table at the end lists each test file once with its cases under it, and a
  range reads `1-5 walked: 1,3-11,2*`, where `*` marks a case that was inside only
  while the module evaluated. The text answer names each test file once, prints
  a case's id only when it is not the file and the name, and a range walked by
  cases already listed points at the range that listed them.
- f7e5b66: `variance select --execution` reads each changed module from both of its texts before charging its lines, as a selection from the snapshot already does. A comment added above a function sits between two declarations, in the region the module ran as it loaded, and it was charged to every file that imports the module: one comment in a widely imported file selected thousands of test files where the runtime change beside it selected six. The old text is the blob the patch names. A change that proves to run nothing now charges nothing, and one that leaves what the module does as it loads charges only the functions its lines fall in. A patch without `index` lines is charged by its lines, as before, and `select` prints each file's reading.
- f529451: A Vitest run started with `--reporter` records

  A command-line `--reporter` replaces the configured reporters, and an editor that runs a test from the gutter passes its own. `withTestSelection` now folds such a run when its server closes, from what its case runner wrote, so the record and the case index are written as for any other run. A project with its own `runner` is told the run recorded nothing, instead of getting no record and no message.
- c1fdf46: A `pnpm-lock.yaml` that aliases a package to a tarball URL is read. pnpm writes that key unquoted, `zod443@https://registry.npmjs.org/zod/-/zod-4.4.3.tgz:`, and the reader split it at the first colon, refused the file, and `variance select` ran every test on any commit that changed the lockfile. A plain key now ends where YAML ends it, at the first colon followed by a space or the end of the line.
- aa57273: `ask uses` finds a name your code reads off `import()` or `import * as`. It used to answer that nothing imported `narrowByJourneys` when `select-command.ts` read it as `selection.narrowByJourneys` after `const selection = await import(…)`. Such a site now names the line that loads the module, and an `import()` site says the module loads when that call runs, not when the file loads.

  The parse carries these reads as `members`, apart from each request's `bindings`, so test selection reads exactly what it read before. The source index moves to version 12 and the help snapshot to version 3, and each is rebuilt on the first question after the upgrade.
- 0580380: A subpath import such as `import { x } from '#polyfill'` is an edge in the file graph. Both scanners cut every specifier at its first `#`, which is right for a stylesheet's `url(#gradient)` and left a subpath import empty, so a change to the file a `package.json` `imports` map names reached none of its importers. A leading `#` in a module specifier now resolves through the `imports` field, a stylesheet fragment stays external, and `select --execution` can resolve a `#` import a diff added to ask whether its package declares `sideEffects`.
- b04ad08: A type in a decorated class is now read as a load-time change. Under `emitDecoratorMetadata`, TypeScript writes the types of a decorated class's constructor parameters and decorated members into metadata calls that run when the class is defined, and a dependency-injection container reads them. Changing the type of an injected service used to read as `none` and select nothing. A changed parameter decorator such as `@Inject(TOKEN)`, which also runs when the class is defined, used to read as a function body. Types inside method bodies, and in classes with no decorator, still select nothing.
- dea658f: A JSX pragma comment that is added, removed or given another argument (`@jsx`, `@jsxFrag`, `@jsxImportSource`, `@jsxRuntime`) is now read as a load-time change, so it selects every test that loaded the file. It used to read as `none` and select nothing, although it decides what every element compiles to and which runtime the module imports.
- f7d90dc: A project's configuration governs its own tests. In a Vitest run with `projects`, a project's config file, the local modules it imports and its setup files are preconditions of that project's tests only, and the setup files are resolved against the project's own root, so one named relative to it is declared rather than missed. Jest reads each test's setup and environment files from the project it ran under, and Rstest keeps a named project's setup files for its own tests. The configuration that lists the projects stays a precondition of every test, and a test whose project the runner does not name rests on every project's files.
- 28c7086: `@variance-authority/sense/runner` records a suite from a runner this package has no seam for. `startRecording` opens the run and folds it, `registerRecording` instruments ES modules, CommonJS and Node-stripped TypeScript through `module.registerHooks` (or `instrumentModule` from the runner's own transform), and `observeTestFile` brackets each test file and case. Processes a runner forks join the recording through `VARIANCE_AUTHORITY_RECORDING`, and the snapshot is the one `variance select` already reads.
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
- 9b0c94d: A run of one test file no longer erases every other case from the case index

  `cases.bin` held the last run's cases and nothing else. After `vitest run
  src/cart.test.ts`, `covering` and both editors marked every region that file did
  not reach as unwalked, even though the rest of the suite reaches it. The index is
  now updated the way the snapshot is. A test file that ran to the end has its
  cases replaced. A file that did not finish keeps its old cases, and the ones that
  ran again are updated. A test file that is gone from the checkout loses its
  cases. Every other case is kept. Kept cases are matched to the regions recorded
  now by name, structural path and kind. A region that no longer matches drops
  them instead of moving them to a guessed place.

  Two files now sit beside the index. `cases.last.json` names the run that wrote it
  last: its commit, time, test files and cases. `cases.before.bin` holds what the
  index had for those test files before the run replaced them.
- 743385a: A file resolves under the `customConditions` of the `tsconfig` that governs it, added to `source`, `import`, `require` and `default`. A workspace whose packages export source under a condition of their own, such as `"@tanstack/custom-condition": "./src/index.ts"` beside an `import` that names built output the checkout does not hold, now has edges into that source, so `variance reach` walks from a changed package into the packages that import it. `extends` is followed the way TypeScript follows it: a config that sets the option replaces what it inherits, and `null` or `[]` clears it. A named `tsconfig` supplies its own conditions, and `conditionNames` you pass stay the whole set. Stored records are read again once, because the conditions a record was resolved under are part of its key.

## 0.8.1

### Patch Changes

- 96a50bf: A changed file that one module imports as an asset and another declares with `/// <depends path>` selects the tests behind both. The walk from an asset now follows `depends` edges as well as `asset` edges.
- 96a50bf: `variance run --since` and `variance select` print one line per changed file saying how it was read, or why it was not, and name each test that loaded it through an import the file graph does not list; `variance select --format json` gives the same readings as `readings`, and `@variance-authority/sense/test-selection` exports the formatter as `readingLines`.

## 0.8.0

### Minor Changes

- 3cb0ce8: An edit at a module's top level is now charged by what it does, not by the
  lines it sits on. Before, any such edit selected every test that loaded the
  module. With `sourceAt`, each changed file is read from the recorded text and
  the text the diff makes of it, and gets one verdict. A comment, a type or
  formatting selects nothing. A new function, or an edit inside one, selects the
  tests that entered the changed regions. A changed top-level value, such as
  `LIMIT = 10` becoming `20`, also selects the tests that entered a function
  reading it, in the file or in a file that imports it. An edit that changes what
  the module runs as it loads still selects every test that loaded it.

  `narrowByExecution` returns `readings`, one per changed file: the verdict and
  the names whose values moved, or why the file could not be read (`source`,
  `hunk`, `parse` or `addon`). A test selected through a read carries a `reader`
  reason naming the value, the file that declares it and the file that reads it.
  `test:since` prints a line per reading.

  A change travels by use. A new module selects nothing until something calls it,
  and an import added to a file charges the functions that use its names, not
  every test that loads the file. With `root`, the nearest `package.json` of a
  changed file, and of every file an added or removed import loads that the file
  did not already load, is asked for `sideEffects`: a declared file, or an
  importer that starts or stops loading one, is read as `load`, and its reading
  lists the declared files in `effects`. A test that loaded a changed module through no
  importer the graph holds is listed in the reading's `unseen` and no longer
  selected.
- 97e1ce6: A module can name a file it reads without importing it:
  `/// <depends path="./schema.graphql" />`, anywhere in the file. The scan draws
  a `depends` edge to that file, so a change to it reaches the tests that load
  the module. TypeScript and every runtime read the line as a comment. A directive
  that names no `path` is reported in the file's `unknown`. The source index
  format moves to version 11, so an existing index is read again once.
- 956ef8b: A function's region now starts at its parameter list, not at its body. An edit
  to a parameter selects the tests that called the function. Before, it selected
  every test that loaded the module around the function. A function in a
  parameter's default value is now owned by the function whose parameter it is.
  The instrumentation ids are now `sense:instrument/presence-v5` and
  `sense:instrument/entries-v2`, so a recording made under the old ids is read as
  stale and recorded again.
- 4250eda: Every run records which case entered each region. The `cases` option is removed
  from `withTestSelection` for Vitest, Jest and Rstest, from the Playwright
  recorder and reporter, and from the Storybook recorder: each writes
  `<coverage file>.cases.bin` beside the file-level snapshot, or `executionFile`
  when you name one. A test file that runs in a page is still recorded per file,
  and says so.

  Without `continuations: true`, a file whose cases overlap no longer fails the
  run. It is recorded as a whole, so a change it reaches runs every case in it, and
  the run names the two cases that were open at once.
- e3f608d: Instrumentation now runs in the native addon only. `instrument()` without the
  addon throws and names the package that did not load, rather than recording
  nothing. The addon now names a regular-expression key as `String(regex)` does,
  and writes a lone surrogate in a key as `\uXXXX`. A source whose text holds a
  lone surrogate is left uninstrumented. The `Edit` type is removed from
  `@variance-authority/sense/instrument`.
- e4ee0da: The repository names its cache. Set `cacheRoot` in the `variance.config.json` at the repository root, for example `".variance/cache"`, and every command, every test runner integration and every function that takes a `cacheRoot` option uses that directory. The path resolves against the repository root. Without the key the cache is `$XDG_CACHE_HOME/variance-authority`, or `~/.cache/variance-authority`, as before, so an existing recording stays where it is. The key is read before the environment, so a sandboxed agent that sets `XDG_CACHE_HOME` to a temporary directory no longer splits the recording away from your own runs. [The cache](https://variance-authority.dev/docs/cache) page describes the location, what is in it, worktrees and CI.

  `@variance-authority/sense` exports `cacheRootFor(root)`, which returns that answer, and `CACHE_CONFIG`. `defaultCacheRoot` is removed; call `cacheRootFor(root)`. A `cacheRoot` option now names the variance-authority directory itself, and `test-selection/` is created under it. `testCoverageFile`, `seedTestCoverage`, `readableTestCoverage`, `moduleNamesFile`, `openModuleNames`, `recordStore`, `recordStores` and `repositoryLayers` take an optional `cacheRoot`. An empty or relative `XDG_CACHE_HOME` is ignored rather than resolved against the working directory. A root `variance.config.json` that is not JSON, or whose `cacheRoot` is not a non-empty string, is an error.

  `@variance-authority/cli` accepts `cacheRoot` in the config and in the schema, and refuses it in a `variance.config.json` below the repository root. `variance run`'s render cache and suite indexes are under it. `renderCacheRoot` and `suiteIndexPath` take the config.

### Patch Changes

- 3cb0ce8: A call that throws while a function's parameters bind now counts as entering
  the function. Before, `f('label')` against `function f(label, { required })`
  threw before the body ran, so the test was never recorded as entering `f`. An
  edit that gave the parameter a default then selected nobody. The function's
  `length`, its `arguments` and the order its parameters bind in are unchanged.
  The one exception is a first parameter that is an object pattern: its text
  stays as written, because Vitest, Playwright and Rstest read fixture names from
  it.

  An edit to any line of a multi-line `await` now also selects the tests that
  entered the function, not only the tests that resumed after it. The awaited
  expression is evaluated before the await settles, so a test whose promise
  rejected ran that line too.
- 3cb0ce8: A region that a transform writes with no source-map origin is now recorded with
  no lines. Before, it was given the line it had in the generated text. The main
  case is the helpers esbuild writes above the first line of a module with a
  decorator, which landed on the lines below them. An edit to a function after a
  decorated class then selected the test that ran the helpers instead of the test
  that called the function. Selection, `covering` and journeys skip a region with
  no lines. A module recorded before this change keeps the old lines until a run
  records it again.
- 1ce9a2e: `@variance-authority/sense-linux-arm64-gnu` carries the prebuilt scanner for
  Linux on arm64 against glibc 2.17 or newer, so Docker on Apple Silicon and arm
  CI runners load the addon rather than building it.

## 0.7.0

### Minor Changes

- c6543c7: A head's account that lands after the last spec is recorded

  A head reports a request when what its handler returned settles, which can be
  well after the response went out: a streamed body, a write behind, a log flushed
  after `end()`. When that happened in the last spec a worker ran, the account
  reached a worker that had already stopped listening, and it was dropped without
  a word. If every account from a head went that way, the run blamed the head for
  reporting nothing.

  A head now says a request opened before the handler runs, and every account
  says it settled. At teardown the worker waits up to five seconds for every
  opened request to settle before it records. One still open after that retires
  the run with a reason that names the head, as a silent head does.
  `unsettledScopes`, exported from `@variance-authority/sense/journey`, gives a
  driver of its own the same count to wait on.
- 6261ebe: `variance select --execution` traces a changed lockfile to the tests it reaches, and refuses a list of paths.

  A lockfile in the patch is compared as an install: the patch's `index` line names both blobs, git produces them, and every package that resolved differently is walked back through the packages resting on it to the files that import them. Those files' test files run, and so does every case the journey saw enter one of them. A lockfile the patch changes without naming its blobs keeps every test. `narrowByJourneys` and `selectJourneyFile` take the moved names as `packages`.

  A journey file selects by changed lines, so `git diff --name-only` handed to `--execution` is refused with a pointer to `variance reach`, which answers a list of paths from the import graph.
- dfab8cd: `variance select` reads a journey file against a change you hand in

  `variance select --execution journeys.bin` names the test files a change can
  skip, read off the journey file `journeys finalize` or `journeys stitch` wrote.
  The change comes from `--diff <patch>`, from `--diff -` on stdin, or from
  `git diff` against `--since`. A patch with hunks selects the cases that entered
  the innermost function holding each changed line. A case's crossings into a
  module it mocks do not select it.

  The reading happens in the native addon: `selectJourneyFile` answers a stitched
  file of hundreds of millions of crossings in milliseconds, where decoding it in
  JavaScript ran out of heap. `projectJourneyFile` returns only the regions a
  change lands on, and `variance covering --execution` reads through it.

  `variance covering --since <ref> --execution <journey-file>` diffs from the ref
  you give. It used to diff from the commit of the recorded snapshot, which a
  journey file does not have.
- 03d5589: `withTestSelection` records a browser-mode suite, under Vitest and under Rstest

  A test file that ran in a page recorded nothing. The setup module wrote its
  journal with `node:fs`, which a page does not have: Vitest stopped at the first
  import, and Rstest refused to build the suite.

  In a page, the setup module now installs the collector a Storybook preview
  uses. It attaches what the file ran to the file's own task in Vitest, or to the
  file's context in Rstest, and the runner carries it back to the reporter. The
  snapshot is the one a jsdom run writes, per test file, whether browser mode is
  set in the configuration or with `--browser.enabled`. Measured on Vitest 2, 3
  and 4, with and without isolation, and on Rstest 0.12.

  `cases` is not recorded in a page. A run that asks for it gets the file-level
  snapshot and a warning, rather than an empty case index.

### Patch Changes

- cb58788: A case index is replaced whole, never written in place

  `recordExecution` and the case fold wrote `.cases.bin` over the previous file.
  A worker killed during the write left an index the next `--since` could not
  decode. The index is now written beside the old one and renamed over it, as the
  snapshot already was.
- 3dc39cc: A mock no longer disowns what a case crossed. The runner installs a mock before the file's first case, so every crossing recorded inside a case or a hook ran the real module and selects that case, even in a module its file mocks. A mock still cuts what ran only while the module was evaluated, which is how a runner shapes an automock.
- 46f513e: A changed `package.json` is set aside only when the install comparison reads all of its change. A diff that moves `exports`, `imports`, `main`, `module`, `browser`, `type`, `sideEffects`, `name` or any field outside the dependency and publishing fields selected nothing and printed that the diff changed only manifests, while every importer of that package now loaded a different file. Each changed manifest is now read at both revisions, and one that moved a field the lockfile does not hold makes its package a changed directory: the walk reaches every importer, and a journal read charges every file of the package whole. `manifestMoved` in `@variance-authority/sense/lock` owns which fields the install speaks for.
- 66371ac: An update where nothing moved took about 2.8 s and 1.19 GB on 288,197 paths. It now takes about 1.5 s and 0.95 GB. Three things caused the extra cost. `updateSourceIndex` decoded the published chain twice, and now opens it once. At the top of a checkout the tree snapshot asked `git status --untracked-files=all -- .`, which git's untracked cache cannot answer. It now asks `--untracked-files=normal` with no pathspec, and lists each directory that `status` collapses with `git ls-files --others --exclude-standard`. With `core.fsmonitor` and `core.untrackedCache` set, that call costs 17 ms on a 41,171-path clone, down from 55 ms. The native snapshot no longer sorts a listing that git has already printed in order.

  This also fixes a defect in the native snapshot. A new directory in the working tree made `git hash-object` fail, and every path in the same batch was dropped, so files that existed were missing from the index. The directory is now expanded into its files before hashing.
- 846ab0d: A source index written before package names joined its dictionary could name a package after the file's first relative specifier. A package imported only by subpath, such as `@variance-authority/core/segment`, had no string of its own in the segment, and its id became row 0: whatever sorted first, which is usually a `../` request. The graph then held a package node called `../exit.js` whose importer never wrote `exit`. A cold cache showed nothing, because it encoded again with the fixed build. The index is now format 9, so every older segment is rebuilt rather than trusted. A decode refuses a stored package name that `packageOf` would not produce, and reads the segment as damaged. The source index, the execution indexes and the MCP source tree now intern through `intern` in `@variance-authority/core/segment`, which throws on a string the dictionary never collected rather than writing row 0.
- 6bb7386: What a handler's unreturned promise runs is recorded against its request

  A handler can start work it does not return: a write behind, an analytics
  call, a cache warmed after the response. That work still runs as the request,
  but once the request's scope had reported, the head forgot where the request's
  reports went. So everything the promise ran was dropped, with nothing counted
  and nothing said, and the next `--since` could skip the spec that caused it.

  The head now remembers where each journey reports after its scope closes, for
  the last 4096 journeys. What such a promise runs goes back as a scope of its
  own, which the driver waits for like any other. If a journey is too old to be
  remembered, the account is counted as lost, which retires the run.
- cf11776: The mock reader reads `jest.requireActual` and `vi.importActual` anywhere in a test file as an import of that module, and a mock of the same module no longer shadows it. A test that hands its mock the original implementation — `jest.fn(jest.requireActual('./x').X)`, or a `beforeEach` that restores it — is selected again when that module or anything under it changes. Cached mock readings from earlier versions are read again once.
- 23123e6: A driver a head first hears from late still gets every subject's initialization

  A head reported what ran outside any request, and what a module ran while it
  initialized, to whichever driver's request happened to be open. Under two
  workers the second never heard it, so its subjects missed the lines every
  request depends on, and a change to a module's top level could skip them.

  A head now keeps that account and sends each driver the part it has not been
  told, the first time that driver's request settles. `Channel.home` names the
  driver a channel reaches, which is what the head keys on.
- 2747428: A page with two instrumented bundles reports what it ran

  Every bundle built with `testSelectionProbes()` brings its own copy of the page
  collector. When a page loaded two of them, such as an application and a widget
  built separately, or a collector module that was evaluated a second time, the
  second copy wrote its crossings to the first copy's log. It then replaced the
  first copy's drain with its own, which reads a log nothing writes to. The driver
  then drained an empty journal, recorded that the page ran nothing, and the next
  `--since` skipped the subject over lines it had run.

  The drain now belongs to the collector that installed the log. A later copy
  adds its crossings to that log and leaves the drain in place.
- a2dac26: The scan now records what each file mocks in its parse, in both the JavaScript and the native reader. It does not apply the result: records keep every edge, including type-only and mocked ones, so a question such as which files a test imports gets the whole graph. `mockTaint()` gets its answer from the cached parse and no longer opens or re-parses test files, which matters in a repository with tens of thousands of them. A `mockTaint` given its own `callers` asks something the scan did not, so it still reads the file. `files`, `taintFile` and `taintTable` work as before. `updateSourceIndex` no longer runs a separate taint pass. The source index is now format 10, so an older segment is rebuilt rather than read without its mock columns. The module reader no longer treats a computed member (`vi[mock]`) as a mock, or a computed `['spy']` key as `{ spy: true }`.

## 0.6.0

### Minor Changes

- 1b4c0db: A changed file the record has no row for no longer runs the whole suite

  A changed path the record has no row or declaration for, and the graph does not
  list — a README, a fixture a test reads with `fs`, a script a test spawns — is
  listed in `unread` and selects nothing by itself. `unread` is a report: the skip
  list is `whole` less `entered` whatever it lists. `variance select` and
  `variance run --since` name those paths on stderr, and `variance select --format
  json` lists them under `unread`. A file the suite rests on without importing it
  goes in the `preconditions` option of the Vitest, Jest or Rstest integration,
  and a change to it then selects every test that declared it.

  A changed module with no instrumented row under any of its names — one the
  recording did not instrument, or one added since it — is walked to the files
  that import it along every runtime edge, never `type`, and each chain stops at
  the first test file or instrumented module it reaches. A module with a row but
  no probes is walked past, and the tests that declare it are selected. A test
  that mocked the changed module, or a file between it and the row, is cut. A
  stylesheet, image or JSON file is walked along `asset` edges, as before.

  Each importer answers for itself. A changed file whose importers the record
  measured only in part selects the tests of the measured ones: an importer with
  no row selects nobody and no longer voids what the chain beside it selects. A
  file known under two names, its source and its built twin, is answered when
  either name has a row, and each name selects the tests recorded under it.

  A bumped package is never `unread`. It is walked to every file that imports it
  at any distance; the measured ones select their tests, and one the record never
  measured selects nothing. Declaring that file as a precondition does not change
  this: a precondition selects on a change to the declared file's own text, not on
  a bump beneath it.

  `variance select` compares the install. It reads the lockfile at the diff's base
  and in the working tree, answers a bumped package through the files that import
  it, and declines to narrow when the lockfile cannot be compared. The lockfile
  and `package.json` are left out of `unread`, because the comparison has already
  said what moved. `variance run --since` reads the execution journal after the
  baselines and the file graph, and narrows past their whole-suite answers, except
  after a change to a `source.before` entry or an install it could not compare:
  the journal never saw either, so the run stays whole.

  `foldTestCoverage` keeps the instrumented rows where shards disagree about
  whether a module could be read. The tests another shard watched run that module
  keep their crossings and stay whole, rather than being demoted to incomplete and
  running at every selection; the tests that loaded the uninstrumented copy
  already declare it as a precondition.

  A workspace package imported only with `import type` is not a runtime import.
  The native scan records a package edge beside an unresolved bare specifier, with
  the kind it was read as, the way the JavaScript scan does, so a caller bridging
  workspace specifiers can tell an erased import from a loaded one. The record
  cache is discarded once, so a record the native scan wrote without those edges
  is read again rather than reused.
- c9a35ca: `@variance-authority/core/relate` exports are renamed, and the old names are removed

  The old names are removed, not kept as aliases:

  | Was | Is |
  |---|---|
  | `movedBy` | `affectedBy` |
  | `Reached` | `Affected` |
  | `MovedOptions` | `AffectedOptions` |
  | `movedBefore` | `changedBefore` |
  | `Reach` | `Traversal` |
  | `ReachOptions` | `TraversalOptions` |
  | `Reach.reached` | `Traversal.nodes` |
  | `Reached.reach` | `Affected.traversal` |

  `dependentsOf` and `dependenciesOf` return a `Traversal`, and `trailOf` takes
  one as its argument.
- 8adc864: Code that runs when a module loads no longer counts as covered by every test in the file

  A module's top level runs once per test file, while whichever test is running
  at the time. Before, every test in the file was recorded as covering it, so
  each line at module scope looked as covered as the function bodies in that
  module. The record now marks such a region as loaded and lists no test as
  covering it. `variance covering` works out, from the import graph, which tests
  loaded it, and leaves out test files that mock the module. When no import graph
  names a recorded test, for example a module that runs in the page and that a
  browser spec never imports, `variance covering` prints no tests for it rather
  than an empty list.

  Recordings written by an earlier version still read. Their module-scope regions
  are marked as loaded when the recording already said so, and are unmarked
  otherwise.
- 16f6dd6: Recorded file names are relative to the repository root

  The Jest, Vitest and Rstest wrappers, the Playwright reporter and the Storybook
  collector now name every file relative to the root of the git checkout the run
  starts in. Before, when the config was inside a package, file names were
  relative to Jest's `rootDir` or Vitest's `root`. A recording made from
  `packages/cart` said `src/cart.ts` where a diff says `packages/cart/src/cart.ts`,
  and the two never matched. `rootDir` and `root` still resolve the config and the
  relative paths in its options. Outside a git checkout, names are relative to the
  directory the run starts in.

  A recording that an earlier version made from a package-level config uses the
  old names, so record it again. `repositoryRoot`, exported from
  `@variance-authority/sense/test-selection`, returns the directory that file
  names are relative to.
- 1b4c0db: The Vitest integration declares the config file it ran under

  The config file Vite loaded, and the local modules it bundled into it, are
  preconditions of every test the seam records, beside the setup files. An edit to
  `vitest.config.ts`, or to a module it imports, now selects the whole suite; a
  package the config imports is read as the install. A configuration that lists
  projects declares its own file too. Jest and Rstest do not say which config file
  they loaded, so name it in `preconditions` there.
- 03984ae: A file whose imports could not all be read no longer widens selection

  A `require(name)` or `import('./' + name)` has no written target. The walk uses
  the edges that were read in such a file, and the recorded run answers the one
  that was not: the module loads under the test however it was named.
  `affectedBy` seeds only the changed files, the closure digest does not mark such
  a file volatile, and it does not void a deviation baseline.

  Removed, not kept as aliases: `Affected.opaque`, `Hole`, `ReachReport.opaque`,
  `ReachHole` and `ReachedComponent.throughUnread`.

### Patch Changes

- c92543d: Write the per-case execution index with far less time and memory

  When a Jest or Vitest run records cases, the reporter now writes the index
  beside the snapshot with the bounded fold, which reads the case journals a
  slice at a time. On a 200-case run over a thousand ambient modules it takes
  51 ms and 7 MB of heap, where building the whole index as objects first took
  440 ms and 158 MB, at the end of the run, when workers have used most of the
  memory. A late second frame for a case that had already settled is joined into
  that case, as before. An `executionFile` ending in `.json` is written as it was.
- 1b4c0db: `import { type X } from './x'` is a runtime import

  A request is `type` only when its statement is written `import type` or
  `export type`, and a re-export only when every statement naming it is. An import
  whose names are all marked `type` inline stays a runtime edge, because under
  `verbatimModuleSyntax` TypeScript emits `import {} from './x'` and the module
  loads; which setting applies is in a `tsconfig` the scan does not read. Each
  binding still says it is a type. The JavaScript and native scans agree on this,
  and the source index moves to version 7, so a parse cached under the old rule
  is parsed again rather than read.
- 76fdc4d: A test that mocks a module is no longer selected when that module changes

  `vi.mock` and `jest.mock` without a factory still evaluate the real module so
  the runner can shape the automock. The recording saw that evaluation, so an
  edit to a mocked module selected every test that had replaced it. Now, when the
  file graph carries the taints' shadows, a test is not selected for a module it
  mocks, or for anything it reaches only through the mock, whatever the record
  shows it crossing there: the test ran against the mock, and a mock whose shape
  drifted from the real module is a type error. `coveringChange` takes the graph
  as `relations` and drops those cases the same way. `auditTaints` reports
  `shadowed-but-entered` only when the test called into the real module, which is
  a mock that did not take; loading it to shape the automock is the mock working.
- 8adc864: `--no-git` reads source from disk, and a scan no longer makes Git fetch in a partial clone

  `variance select` and `variance reach` take `--no-git`: source is read from the
  disk rather than from Git's object store, and Git still supplies the diff. The
  scan walks directories instead of Git's list of tracked files, and cached parse
  results, which are keyed by Git object names, are not reused.

  Without the flag, a file whose object is missing from the local Git store is
  read from the disk. Before, in a partial clone, reading it made Git fetch the
  object from the remote.
- 83409da: A recorded test run spends less time in instrumented code

  The probe in each instrumented region now sets one flag the first time a test
  runs the region, where it used to increment a counter on every run. A hit costs
  1.2 to 3.2 ns, down from 2.6 to 4.4 ns. Recordings are byte-identical to the
  ones earlier versions wrote.
- fdc698f: Read the collector once per module, which makes recording under Jest much faster

  Jest runs each test file inside a `vm` context. Every global read there passes
  through an interceptor, and the probe read `globalThis.__VA__` on every hit.
  Now each instrumented module reads it once and keeps it. On the same loop in a
  `vm` context, 729 ms of probing drops to 12 ms or less. That read was most of
  what recording cost under Jest, and it was the likeliest reason recorded cases
  ran past their timeouts. Vitest runs in the main realm and gains nothing
  measurable.

  A collector must now keep the object on `globalThis.__VA__` for the life of the
  realm, and redirect counts through its `s` resolver instead of replacing it.
  Every collector shipped in this package now does. Jest's transform cache now keys
  on the probe text as well, so the first run after the upgrade instruments again
  rather than serving the old probe from cache.
- 1b4c0db: A recording made from a package is found from the repository root

  The coverage snapshot, the module-name table and every record store are now kept
  under the repository the directory you pass sits in, not under that directory
  itself. The recorders already wrote there. The readers — `variance select`,
  `variance covering`, the recording position `variance run` reports, and
  `testCoverageFile(root)` itself — used
  the directory they were given, so a suite recorded from a package-level config
  read as unrecorded from anywhere but that package, and a run from the package
  could not find a recording made from the root. `repositoryLayers(root)`, exported
  from `@variance-authority/sense/test-selection`, returns the directories a record
  of that repository lives in. The source index is still kept per scan root.
- 8adc864: Coverage from two builds that divide a file into different regions is recorded against the regions both have

  Two transforms of the same source can divide it into regions differently, so a
  region number from one build names a different region in the other.
  `variance journeys stitch` refused such shards, and folding them recorded
  coverage against the wrong region. Now a region that only one build has is
  recorded against the smallest containing region that every build has, or
  against the whole file when there is none. A changed line there selects every
  test that ran the containing region: the selection is wider, and it does not
  miss a test. `variance journeys finalize` and `stitch` print the files this
  applies to.

## 0.5.10

### Patch Changes

- 118424a: Write each case's journal when it settles, not when its file ends

  With per-case recording on, a test worker used to hold a counter array for
  every module every case touched until the file's `afterAll`. A file of a
  thousand cases held a thousand sets, mostly zeros. Each case is now written and
  dropped as soon as it settles, so a worker holds one case's counters and the
  file's union. What ran before the first test is closed in the first
  `beforeAll` as a record of its own, rather than copied. Work that outlives its
  case arrives as a second frame for that case, and the reader joins the two.

  Writing a journal reads each counter array once instead of six times, which
  takes the encoding of a thousand-case file 7.5 times faster, and byte for byte
  the same.

## 0.5.9

### Patch Changes

- 50be015: Instrument modules in the native scanner

  `instrument()` now parses, walks and splices in the addon, so the syntax tree
  never crosses into JavaScript: 64 µs a module instead of 161 µs over this
  repository's sources, byte for byte the same output. Without the addon, the
  JavaScript walk answers as before.

  A module whose first statement after its imports is a top-level `await` no
  longer loses its probe runtime: the header used to land inside the `await`'s
  probe and was not declared.

  The scanner on Apple Silicon hashes with the ARMv8 SHA instructions, five
  times faster than before, which every digest it takes shares.
- c52c84f: Say why the native scanner did not load

  Finalizing or stitching journeys without the scanner now carries the loader's
  own message — a missing package, or a `dlopen` refusal naming the glibc symbol —
  instead of only naming the addon.

## 0.5.8

### Patch Changes

- afafa47: Build the native scanner without the tree-sitter grammars when they are what failed

  The five grammars are C parsers compiled by whatever toolchain the machine has,
  which is a way for the build to fail that the rest of the crate does not have. A
  failed build is now retried with them dropped, and says so loudly. Python, Rust,
  Java, Kotlin and Swift are then read by the JavaScript readers that are the
  implementation of record; nothing else about the scanner changes.

## 0.5.7

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.6

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.5

### Patch Changes

- Finalize and stitch journey artifacts through `variance journeys`

  `variance journeys finalize <journey-file>` seals a Jest run after Jest exits,
  and `variance journeys stitch <shard-file>... --into <journey-file>` assembles
  downloaded CI shards. Both commands work without `variance.config.json`. Sense
  no longer publishes a second executable for these operations.

## 0.5.4

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.5.3

### Patch Changes

- Publish the Jest journey finalizer

  The Sense package includes the `sense-journeys` command and its native fold and
  stitch implementation. A Jest journey run can now be finalized after Jest exits
  using the files installed from the package.

## 0.5.2

### Patch Changes

- 1e64a5a: Record Jest journey coverage after the test run

  Sense seals each Jest shard's per-test region journals before Jest exits. The
  `sense-journeys finalize` command folds one shard into a compressed artifact,
  and `sense-journeys stitch` combines downloaded shard artifacts on another
  machine. Both commands process the crossing relation in the native addon and
  write the result without transferring artifact bytes through the JavaScript
  heap.

## 0.5.1

### Patch Changes

- 65374a4: Add recording-only Jest journey coverage, deterministic assembly of shard artifacts,
  and one case scope for table-driven tests.

## 0.5.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.4.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.4.0

### Minor Changes

- da23004: The per-case execution index is columns, and fits a CI artifact limit

  `cases: true` wrote its index as JSON, one object per crossing. On three real
  projects that measured 31 to 37 bytes per crossing: a suite whose snapshot is
  0.3 MB left a 27.2 MB file beside it, and every CI has a cap on what a job may
  upload.

  It goes through the same column codec the snapshot uses — a dictionary, parallel
  integer columns, zstd run coding — and the same three projects now write 0.46 MB,
  0.46 MB and 0.21 MB. Nothing about the model changed: `decodeExecutionIndex`
  returns the index `encodeExecutionIndex` was handed, field for field, and the
  optional `loaded` keeps the difference between unsaid and denied.

  The default path is `<coverage file>.cases.bin`. An `executionFile` you name
  `.json` is still written as JSON, at the size JSON costs, for a reader that has
  to have it — and `variance covering` and `variance distill` read either, telling
  them apart by the first byte, so a cache recorded before this still answers.

### Patch Changes

- 838f187: Layering a recording onto a snapshot costs the change, not the snapshot

  Publishing decoded every module the snapshot held. A path string and an array
  per row, a map from path to rows, and one object a module — so a run that
  re-recorded ten modules of two hundred thousand still built two hundred
  thousand of each, and the heap a publish needed grew with the file it was
  layering onto rather than with the run it was layering.

  The rows are in code-unit order and so is the dictionary above them, so a
  path's place among the strings decides its place among the rows. Both searches
  are now binary and integer, the modules nobody touched are never decoded or
  compared, and the output's order is one `Int32Array` — four bytes a carried
  module — in place of the objects. Heap is flat in snapshot size at 6.6 to 7.7
  MB, where it was 9.4 MB at ten thousand modules and 18.6 MB at eighty
  thousand. What still scales is the columns themselves: total live memory falls
  from 1.07 to 0.89 MB per thousand modules.

  The bytes are the bytes. This is an optimization of a function that already
  existed, and the gate test still asserts the output is identical to the merge
  and encode it replaces.

## 0.3.0

### Minor Changes

- fc59417: A case survives Vitest 4, and an uninstrumentable file says why

  `withTestSelection({ cases: true })` reported *no tests*, wrote an execution index
  with nothing in it, and exited zero. Green, and empty — which is the worst shape a
  failure can take, because nothing downstream has any reason to look.

  The setup shim and the case runner were virtual ids this plugin resolved and
  loaded. Vitest 4 loads `setupFiles` and `test.runner` through Vite's module
  runner, which resolves them *before* any plugin of the test config is consulted,
  so both came back `ERR_MODULE_NOT_FOUND`. They are real files on disk now, at
  absolute paths, written under `.variance-authority/` and named after the run — a
  path needs no plugin on any major, and the per-run name keeps a watch run and a
  CLI run over one project from writing each other's shim. The files are removed once the
  journals are folded, though the directory itself stays; git does not track an
  empty directory, but add `.variance-authority/` to your ignore file if you would
  rather not see it, or if a crashed run leaves a shim behind.

  The `vitest` peer range was `^2.1.9`, so installing beside Vitest 3 or 4 either
  failed outright or required an override to attempt at all. It is now
  `^2.1.9 || ^3.0.0 || ^4.0.0`.

  **A `globalSetup` file is no longer instrumented.** It runs once, in the Vitest
  process, before any test environment exists — the shim that installs
  `globalThis.__VA__` is a `setupFiles` entry and has never run there. Instrumented,
  such a file threw at its first probe and took the whole suite down before a single
  test loaded. The resolved config names these files, so they are excluded by path
  rather than guessed at from their names.

  **And when a probe does find no factory, it says so.** `globalThis.__VA__ is not a
  function` names a missing global and leaves you to discover that the global
  belongs to a transform you did not ask for, on a file you did not expect it on.
  The error now names the file, says an instrumented module ran outside the
  environment the shim initialises, lists the contexts where that happens — a
  `globalSetup` file, a config file, a build script — and tells you to narrow
  `include`.
- 208fff4: An import is not a use

  Distill read an entered file and nothing smaller. Any crossing anywhere in a
  module made the file entered, at the shortest depth observed, and which region
  had been crossed was dropped on the way out. That is the reading test selection
  needs and it is built to over-answer: a module's initialization is attributed to
  every test that consumed the module, so a change cannot skip a test.

  Reduction asks the opposite question. `import { A } from './B'` runs `B`'s top
  level and nothing else — a spy answers in `A`'s place, or the branch that would
  have rendered it is never taken — and the module root is crossed either way. Run
  through a conservative file-level index, a component nothing rendered came back
  as source the test reached.

  `EnteredModule` is the second reading of the same crossings, one region at a
  time. `loadedOnly` marks a module whose every crossing is a consequence of
  loading it; `unentered` names the declarations the test never reached, at the
  outermost declaration that owns them. A module root has no caller a test could
  be, so both are derived from the region's own kind and ask nothing new of a
  producer. `ExecutionCrossing.loaded` is there for a producer that watched the
  evaluation and can say the same about a region below the root — a function the
  top level called — and that mark is believed over the kind.

  `formatDistillation` names those modules and the substitution to try against
  each. The substitution is a candidate: mocking takes the top level with the
  rest, and a top level that registers a handler, installs a polyfill or builds a
  singleton is one the test may be standing on. Make it, rerun the exact test,
  compare the witness.

  `parseExecutionIndex` also stops rejecting a module root. It required every
  block name to be non-empty, and a module root is the one region with no
  declaration to be named after — so no index carrying one could cross the CLI's
  JSON boundary.
- f075738: The native scanner arrives prebuilt, for three platforms

  The Rust scanner that reads, parses, resolves and records a cold checkout used
  to exist only where somebody had a Rust toolchain and had run the build. It now
  ships: `@variance-authority/sense-darwin-arm64`,
  `@variance-authority/sense-linux-x64-gnu` and
  `@variance-authority/sense-win32-x64-msvc` are optional dependencies of this
  package, your package manager unpacks the one your machine matches, and nothing
  compiles on install — there is no install script here and no `cargo` in the
  picture.

  **Three platforms, not nine.** An Apple Silicon laptop, a Linux x64 CI runner,
  a Windows x64 desktop. The list is short because it can afford to be: the
  TypeScript scanner is the implementation of record and the addon is an
  acceleration of it, held to the same answers by differential tests, so a Linux
  arm64 runner or an Alpine image builds the same source index and pays what the
  TypeScript scan costs. Adding a platform is a decision about a machine somebody
  ships from, not a completeness exercise.
- 05d6683: Changes before and beyond reach

  A run reads left to right: the harness starts it, the tests enter your code,
  your code goes out into the install and never comes back. Selection lives in the
  middle, and both ends were invisible for opposite reasons.

  The far right already arrived — a package is a node, a bump is a seed, the same
  backwards walk answers it. The far left is this. Nothing imports a
  `vitest.config.ts`, a setup module, a CI workflow or a `.nvmrc`, so no walk
  reaches one and the honest structural answer about a change to one is *no
  component moved*: a skipped suite over the file that decides how every test in
  it runs. A diff that was *wholly* outside the graph already widened. The hole
  was a config edited beside an ordinary source file, where the walk had a seed
  and answered confidently about a change it never looked at.

  `source.before` names those files, repository-root-relative, and a directory
  claims everything under it. What a declaration buys beyond its own name is
  everything below it: `beforeReach` in `@variance-authority/core/relate` walks
  *along* the arrows from each entry — the one question whose subject has no
  dependents — and collects the setup module, the fixture only that setup
  imports, and the packages the environment rests on. The descent stops at the
  first file `source.dirs` already covers, because that file has dependents and a
  change to it is answered exactly by walking them; everything below it is
  reached through it and does not arrive either.

  The two ends meet there. A `jsdom` bump is named by the install comparison,
  reaches `jest-environment-jsdom`, and reaches a config no file in the
  repository imports — a change beyond reach arriving before it.

  `scanRelations` takes `before` to seed those paths by name, since a harness
  lives above every directory a component scan is pointed at. A named path that
  is absent or has no reader is dropped rather than recorded unreadable: an
  unknown file seeds every walk forever, so a typo would otherwise widen every
  run in the repository. A declared entry the graph does not hold contributes
  only its own name, which is the whole answer for a `.nvmrc` and a symptom for a
  harness config, so the run reports it as a note rather than guessing.

  `source.before` requires `source.relations: true`.

### Patch Changes

- 4bf6682: A file two projects both ran is one row, and a region the transform inverted keeps its span

  Two ways a recording was lost rather than narrowed, both found by recording
  public repositories that were not written with this in mind.

  **A test file matched by two projects destroyed the whole record.** A runner's
  projects exist to run the same files under different conditions — Zod reruns its
  entire suite with ahead-of-time compilation turned on — and each project
  announces its own finished file for the same path. The snapshot is keyed by
  path, so the second announcement met a key the encode already held and threw
  `duplicate test coverage observation`. Nothing was written: one project
  configured that way and the run produces no record at all, on a workspace where
  selection would otherwise have been worth the most.

  The unit is the path, because the unit of the answer is the path — a selector
  names files to skip, and skipping one skips it in every project that matched it.
  `complete` is now the conjunction of the runs: a file whose compile-mode run
  stopped early recorded less than it reaches, and the other project passing does
  not put the missing regions back.

  **A region could close above where it opened.** Solid's JSX compiler hoists each
  element into a template above the function that returns it, so a region opening
  inside the template reads back to a lower original line than it started on. A
  source map answers one position at a time and both answers are right; it is the
  pair that has to be an extent. The record now clamps the pair, where before the
  inverted span was refused when it was read back — quietly, and only for the
  files a JSX transform had moved.

## 0.2.0

### Minor Changes

- 8efba76: A run that changed ten files stops rewriting the whole selection index

  Every run after the first reads the selection index, lays its own recording over
  it, and writes it back. At a repository's scale almost all of that was spent
  making objects nobody reads: a run that re-records ten modules of twenty thousand
  decoded six hundred thousand regions into a model, merged ten of them, and
  encoded the model back — the other 99.95% of the index materialized and
  re-serialized to arrive at the bytes it was read from.

  `layerTestCoverage` does the merge and the encode as one pass over the columns
  the previous snapshot is already stored in. A module the run did not touch is
  never made an object: its rows are copied column to column as integers, its
  strings blob to blob as bytes, and the only thing that happens to either is the
  renumbering the new dictionary implies. Objects are made for what the merge has
  to reason about — the tests, the modules this run re-recorded, and the carried
  modules whose text moved on disk. Over twenty thousand modules that is 1855 ms to
  616, and it is byte for byte the same file, which a gate asserts across every
  case the merge distinguishes.

  The columns are now zstd rather than brotli, at two levels, because the runs are
  two kinds of data. A varint run is a dense stream of small integers and answers
  to a long search; a run of the string blob is file paths and hex digests, which
  zstd finds most of at level 1 and nothing more of above it. Against the brotli
  quality 4 it replaces, over the same snapshot: 319 ms to compress became 120, and
  the file got 86 KB smaller.

  `zlib.zstdCompressSync` arrived in Node 22.15, so that is the floor these
  packages declare. The snapshot's layout version moved with the codec, which means
  an index written by an earlier build is refused at its header and rebuilt — one
  full run, and nothing a reader has to think about.
- d50e020: A selection says how far the change travelled, and a loop runs the near end
  first.

  `distanceByExecution` reads the coverage file once and returns the narrowing
  together with, per selected test, the shortest path from the change to it
  **through the modules that test entered**. A walk over the import graph alone
  returns a shortest path from any change to any file, and it is the wrong one: it
  runs through modules the test never loaded, and a distance has to be true of the
  graph and of the record at once. `relations` is the graph, `knownAs` gives every
  name one module is held under so a built copy and its source are one node,
  `faces` says where a unit's public entry point is, and `enumerated` says whether
  the graph read a given file's imports at all. `distanceFromView` is the same
  reading over a snapshot already open, and `nearestFirst` is the comparison every
  consumer sorts by.

  Each `TestDistance` carries a `bearing`. `precondition` is the change being the
  test's own source — zero hops, and the only zero there is. `direct` and
  `transitive` are one hop and more, every hop landing on a module's public entry
  point. `reach-through` is a hop that landed inside a unit instead, and names the
  importer, what it reached, and the entry it went around. `unexplained` is a test
  the change reached along no chain of imports it executed, reported only when the
  rest of that run is accounted for. `unmeasured` is the opposite of a finding —
  the graph could not answer — and carries `because` saying which; a walk that was
  never possible is absent rather than zero.

  `indexFaces` reads the entry-point convention most repositories keep — a
  directory with an `index` module — and `eitherFace` stacks a caller's own
  provider in front of it, which is where a manifest reader belongs.

  `atDistance` takes the selected tests a given number of imports from the change,
  `remaining` names what a range left behind, `groupByDistance` reports the whole
  reading as one group per hop count, and `distanceRange` reads `2`, `0-2` and
  `3-` and refuses anything else rather than quietly running one distance. The
  range is hop counts rather than positions in a list, so it asks the same
  question whatever the reading turned out to hold: a change whose nearest test is
  five hops away answers `0-2` with nothing. Start a near range at `0` — zero is a
  test whose own source the edit touched, and a range starting at one leaves it
  until last. A test nobody could place runs with the range that reaches the end,
  so `0-2` and then `3-` runs every selected file exactly once.
- 0718464: Jest selects from a change.

  `@variance-authority/sense/jest` wraps a Jest configuration the way the Vitest
  seam wraps one: the project's transformer — `@swc/jest`, `ts-jest`,
  `babel-jest` — still runs first, its setup files and reporters stay in their
  order, and probes land on the transformed text. The probes ride Jest's own
  transform cache, so an unchanged module is neither transformed nor parsed again
  on a later run or in another worker, and the record of what its probes mean
  lives beside the cached text under the same key. Each test file journals to
  disk from `afterAll`, the reporter folds the journals when the run completes,
  and the result lands in the snapshot the Vitest and journal seams write. A
  file two projects of one run transformed under different options has two
  inventories, and the reporter records it as one the build could not read rather
  than fold one project's tests into the other's regions.
- 0718464: Fold shard snapshots into the one a checkout reads.

  A suite split across CI jobs recorded one execution snapshot per job, and
  nothing shipped could make them one: `mergeCoverage` was reachable only through
  the Vitest seam, layers rather than folds, and no writer was public at all. The
  README said a job combines shards with it, and no job could.

  `@variance-authority/sense/test-selection` now exports `foldTestCoverage`, the
  order-independent union of shards that refuses by name when two were not one
  run, `writeTestCoverage`, the whole-or-nothing writer every seam lands through,
  and `mergeCoverage` itself. `variance journeys` takes shard snapshots as
  positionals, folds them, layers the result over what this checkout already
  holds — or writes it where `--into` says — and reads the suite it just made.
- 0718464: A changed file no probe can sit in is asked of the module that imports it.

  The record decides what a change reaches. A module nobody executed — every
  test that imports it mocks it, or nothing loaded it — has no row, and the tests
  that import it never ran a line of it: it selects nobody, and so does everything
  only it imports. A stylesheet, an image, a JSON file can hold no probe, so it
  never has a row, and whether a test ran it is a question about the module that
  imported it. `narrowByExecution` and `selectTestFiles` now take `relations` and
  walk from every changed file through `asset` edges — the stylesheets that import
  the stylesheet, the modules that import those, and no further — and select the
  tests that entered each module reached; a module reached without a row is dead.
  A file whose own edges the scan could not read may reach the asset by an edge
  nobody saw, so its tests are selected as well. `knownAs` looks the changed file
  and every module reached up under every name the journal holds them by. `unread`
  names the changed paths nothing recorded holds — no row, no precondition, no
  place in the graph — as a report rather than a widening: a suite that depends on
  a file that way declares it as a precondition.

  A diff is read the way `git` writes it. A pure insertion is placed after the
  line it follows, additions past the count of lines they replace are charged to
  the gap they open after the last one, a file the diff names without a hunk — a
  binary, a rename, a mode change — is charged whole, a quoted path is decoded,
  and the narrowest region on a changed line is measured over regions that have
  source, so the `else` nobody wrote never decides a line alone. A module the
  runner evaluates again after a registry reset keeps what it counted before it,
  a module a runner shares across files without isolation is counted for every
  file that consumed it, and what a module did while evaluating is credited to
  the files that entered it rather than to every file the run ran; a file that
  only reads a module another file evaluated is reached through `relations`. A line that
  opens or closes the narrowest region — the condition of an `if`, the props
  beside a one-line handler — is the enclosing region's line too, and charges it.

  The CLI's `--since` lists files from the merge base of the ref and `HEAD` to
  the working tree, untracked files included, so a branch behind `main` is not
  charged with what others merged and a watch loop is asked about the edit that
  was just saved; the hunks the journal reads are taken from the commit the index
  was recorded at, whose coordinates are the only ones its line ranges are in;
  a module the run did not load, carried from an earlier recording, has its text
  on disk compared with what its rows were recorded over, and every test that
  entered a module that has moved is marked partial rather than left standing on
  lines that are no longer there. A rename's hunks are read under the old name.
  Paths are read unquoted and under `a/` and `b/` whatever the operator's git
  configuration says, and the index is looked for at the repository root as well
  as the run's directory.

  The Jest seam instruments every project of a `projects` configuration and
  leaves a setup entry that names a package out of the preconditions; the Vitest
  seam does the same for its setup entries.

  The runtime's counter factory is installed before the project's own setup
  files — first in Vitest's `setupFiles`, and in Jest's `setupFiles` rather than
  `setupFilesAfterEnv` — so a setup file that loads an instrumented module finds
  it. Jest projects that name `@variance-authority/sense/jest-setup` by hand keep
  working; it installs the factory itself when nothing has.

  Every selection now says why. `because` names, per selected test, the changed
  region it entered, the precondition it is governed by, or the trail of importers
  it was found through. The CLI's `--since` hands its `relations` scan to the
  journal reader when the config asks for one.

### Patch Changes

- e546e21: A run that instrumented nothing says so

  A vitest project inherits neither plugins nor setup files from the configuration
  around it, so the wrap that looks right — one at the root, projects beneath it —
  transforms no product module. Nothing fails: the suite runs, the reporter runs,
  the snapshot is written. It says every test reaches no source,
  `narrowByExecution` reads that as an answer, and every selection made from it
  narrows to the empty set. The first sign is a green pipeline that stopped
  testing.

  The reporter warns on the one state that is indistinguishable from a clean run
  and is not one: zero modules instrumented across one or more test files. Said
  rather than thrown, because zero is legitimate — a run filtered to a single test
  file that imports no source has nothing to instrument — and the message names the
  two misconfigurations it usually is, since "0 modules" on its own does not say
  which. Zero test files is left alone; the runner has already said that.

  Wrap each project, and keep one wrap at the root for the reporter that folds the
  run. The README carries the shape.
- f4b328b: A run leaves behind what its suite looked like, in bytes another checkout can read

  A run report answers about *this run*. Nothing answered about the suite from
  somewhere else: which components exist, which subjects hold them, which of them
  has an example of its own, and every name the run indexed. A branch asking any
  of that against `main` had nothing to ask, because `main`'s answers were computed
  on a machine that has since gone away — which is why *this component is not
  covered anywhere* was a question with no reader, and why a second run could only
  re-derive what the first already knew.

  `@variance-authority/report/suite-index` is that artifact. `suiteIndexOf` takes
  the baseline-bearing half of a report — the census, the subject denominator it is
  counted against, and the lexicon — and `encodeSuiteIndex` writes it as one
  segment, with `readSuiteIndex` and `writeSuiteIndex` beside the report's own file
  functions. The other half of a composition does not travel: `movements` is what
  moved since a comparison nobody else made, and `divergences` and `echoes` are
  readings of one commit's snapshots. None of the three is a fact about the suite.

  It carries the commit it was written at and nothing else about where it is, which
  is the rule the selection index already settled — a commit answers *what changed
  since this was written* exactly, and a timestamp says when a machine was rather
  than where a tree was. An index that cannot name itself is the honest record of a
  run that could not, and a reader holding one has nothing to diff.

  It is not JSON. A lexicon is the same few thousand strings written once per
  subject that holds them, and in JSON the repetition *is* the payload. Interned
  once and referenced by number it stops being one, and equal facts encode to equal
  bytes — a sorted dictionary, so a cache that keys on content actually hits.

  `@variance-authority/core/segment` is the arithmetic underneath: named columns,
  alignment, interned strings, and the validation a decode performs before it
  believes a file. A column's width comes from the array's own type, so a mismatch
  is a compile error rather than a decode against the wrong stride, and a malformed
  reference rejects the whole file — a segment is a cache or a baseline, both of
  which may be rebuilt, and half of either is worse than neither. The source index
  now reads and writes through it and keeps its own bytes; what it still owns is the
  part that is about source.
- 0718464: A layered run no longer turns a test's *entered this region* into *did not*.

  A subset run — one file by hand, a watch loop — layered over a full one
  positions the index where the subset stands and drops the crossings of every
  test it did not re-record on every region it rewrote, while still calling those
  tests whole. The next diff of such a region then skipped the one test known to
  have reached it. `mergeCoverage` now carries such a test incomplete: it runs at
  the next selection regardless of what changed, and that run records it whole.

## 0.1.1

### Patch Changes

- fe578c8: Record one coverage row for a subject the run read twice.

  Stabilization reads a subject again whenever the first read was not trusted, so
  a changed or unstable subject reaches `recordExecution` twice. It built one
  `CoverageTest` per observation and keyed them by owner, and the encoder refuses
  to intern two rows under one name: every second run of a moving Storybook suite
  died with `duplicate test coverage observation` and wrote no journal, which is a
  selection index that silently stops existing exactly when the suite starts
  moving.

  `recordExecution` now folds its subjects through `joinObservations` before
  anything reads them — the same join `@variance-authority/playwright-test`
  already applied at its call site and `@variance-authority/storybook-collector`
  did not. Folding inside the recorder rather than in each collector is what makes
  the one-row-per-owner invariant hold for collectors not yet written.

## 0.1.0

### Minor Changes

- 9587133: Stamp the coverage index with the commit it was recorded at, and read the module
  row that says the build never parsed a file.

  There is one master branch; every other checkout is that branch plus a diff, or
  minus one where it is behind. So the index now carries one field — the commit it
  stands at — and the distance from it is `git diff` and the working tree. Nothing
  is walked, nothing is scored, and a recording made outside a checkout carries no
  commit, which is the honest record of an index that cannot say where it is.

  `instrumented: false` was written to disk and read by nobody at selection time. A
  module the build could not parse has no blocks, so a changed line inside one
  selected the empty set and returned it as an answer — a subject that entered the
  file was skipped on the strength of a measurement that was never taken. That row
  is now read as the silence it is: the file comes back under `unread`, and
  selection widens the way the shape of the column always promised.

  Recording no longer refuses when the index it is about to write over cannot be
  decoded. That read happens under the index lock inside a runner's teardown, and
  refusing there stopped every later run from recording anything until somebody
  deleted the file by hand.
- f09528d: Carry announcements and coverage on one medium, under one execution id.

  A run said two kinds of things about the same execution and had two ways of
  saying them: journeys reported coverage, events announced decisions, and each
  had its own idea of where home was. Configuring one did not configure the other,
  and a service that could talk about what it decided still could not say what it
  executed.

  `@variance-authority/wire` is that one medium. It resolves the carrier from the
  realm — a sink the driver installed, for a server the suite started inside
  itself, or a loopback return address the request arrived with on a cookie — so
  the same `collectEvents()` and `collectJourneys()` calls serve a page, a service
  in another process, and an in-process server without knowing which they are in.
  Told neither, a participant reports to nobody, which is what a request the run
  did not drive should do. The return address is refused unless it is `http:` on
  loopback, because whoever is talking to the service writes that cookie.

  Two guarantees ride the one wire, chosen by what a loss costs. An announcement
  is fire-and-forget with per-endpoint ordering: a lost one is a wait that times
  out loudly in the driver, holding the diagnosis. A coverage account is
  acknowledged and retried: a lost one is a test silently skipped on the next run,
  so a head counts what it lost and carries the count on later accounts, and a
  head that lost everything is silent, which already retires the run.

  Nothing at this level writes a file. A service is handed a `Cookie` header
  naming the execution and where to answer, and nothing else; the driver alone
  writes the coverage index.
- cfb333d: Record what a driven page executed, so Storybook and Playwright select like Vitest.

  The execution selector had one origin: a Vitest run instrumented its own modules
  and wrote them down in the same process. A page cannot do that — the names and
  spans that make a block ordinal mean something are produced by whichever process
  ran the bundler, and for a driven run that process finished on Monday. So the
  two halves are now written separately and joined by the driver.
  `testSelectionProbes()` instruments product source in the adopter's own build
  and persists the block inventory; the collector it hoists counts crossings in the
  page; `recordExecution` merges drained journals into the same coverage
  index, with the same probes and the same ordinals.

  `@variance-authority/storybook-collector` records with `tests`, where a story is
  its own owner because this tool shows one at a time.
  `@variance-authority/playwright-test` records with the `varianceExecution`
  fixture option or `tests` on `createVariance`, where every observation in one
  spec file joins that file, because the file is the runner's unit of execution.
  Module-kind blocks go to every subject the run drained, since a module
  initializes once per page and charging it to whichever subject was first would
  leave the rest unselected by an edit they all read. Workers merge under a lock on
  the index. A missing inventory, a foreign probe recipe, and a page with no
  collector each record nothing and say why.

### Patch Changes

- 48d32eb: Select the tests a changed file governs, not only the tests that entered it.

  Selection asked coverage which module a changed file is and stopped when there
  was none. A test file is never a module — nothing enters a test — so editing or
  adding one selected nothing, and a CI job following the documented workflow ran
  zero tests on a commit that was entirely new tests. A declared `preconditions`
  entry is never a module either, so changing the runner configuration that governs
  every test also selected nothing. Both were silent: an empty list and a green
  run. A changed file with no module now selects every test whose recorded
  preconditions name it.
