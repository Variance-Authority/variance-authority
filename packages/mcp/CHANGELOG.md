# @variance-authority/mcp

## 0.44.0

### Minor Changes

- a2208d0: `variance run`, `variance report` and `variance_summary` name the change sheet,
  the diff and the before image under each changed subject. A new subject says
  that it has nothing to compare against and that accepting it sets the starting point. The
  agent skill shows the pictures before it asks for an accept.
- 8909a1b: Accepting a picture on a pull request no longer asks you again because another pull request changed the same picture somewhere else. With baselines in the CI cache, an accept now keeps the two pictures you compared, and a later run compares with the newest baseline on `main` and passes only the difference you accepted. It asks again when `main` or your branch changed the picture in that place, or when the picture changed size. Before, the accepted picture stood in for the baseline, so a change that reached `main` after your accept could pass on your pull request unseen. A subject passed this way is reported as `ignored` with `signals.accepted`, which holds the verdict it had (`changed` or `new`), and the run names it. Accepts saved by an earlier version are not read, so tick the box again on a pull request that is open while you upgrade. `observeAgainstBaseline` takes `accepted`, which looks up what a person accepted for a subject. `signals.document` is now optional: a subject with no baseline has no earlier document to compare. `promotionOf` and `whyNotWhole` take a second argument, `'pull-request'`, which answers for an accept a pull request keeps and adds the kind `settled-by-rule`. `@variance-authority/store` no longer exports `layBaselines`.

### Patch Changes

- a2b1f83: `variance accept --shape` and `variance ask changelog --shape` no longer tell you to accept a subject by name when the run's report already shows that `variance accept <subject>` would refuse it. They give the reason instead: the change did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it. Any other subject the shape does not settle is still offered by name.
- 50eba87: `variance accept --all` accepts the new subjects, and refuses a run that also has
  changed ones, with both counts. Add `--include-changed` to accept the changed and
  ignored subjects too, which replaces their baselines. Accepting says how many
  were new and how many replaced a baseline. The GitHub Action's tick, `accept` and
  `commit-baselines` still accept both; update the action together with the CLI,
  because an older action passes only `--all`.
- b9d235f: `variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file to name instead: the first on the way that declares something, loads a module for itself or is named by its package's `sideEffects`, however many re-exports stand before it. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a listed barrel says when its package declares an entry that leads to no source file, when its package's `sideEffects` names it, and when it loads a module for itself. `--from` asks about one barrel or one folder. The answer changes no file.

## 0.43.0

### Minor Changes

- a1ad93f: `variance serve` now runs the daemon while an agent is connected to it, and stops it with the connection. `"daemon": false` in the `variance.config.json` at the repository root turns that off. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI, with `--just-answer`, or outside a git checkout. With `false`, only a typed `variance daemon` runs one.

  A daemon no longer makes a deleted cache folder in the checkout again, so deleting a worktree with an agent connected no longer ends in "Directory not empty" while its index is at rest. After you delete the cache folder alone, run `variance index` once and the daemon goes on.

  `variance serve` now starts with no `variance.config.json`, or with one that renders nothing, and then serves the workspace tools alone. It refused both before. A file named with `--config` still has to exist.

  A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.

  A program that starts either server itself can now pass `mainline`, a function that says which branch a question such as `docs_landed` measures from. It is asked at each call, and what it throws is that call's error. `serveWorkspace` also reads a test run over uncommitted edits before it answers what ran, as `variance serve` does.
- 5adc1ff: `variance daemon` keeps the source index current while files change. While it runs, a question from `variance ask` or an MCP server waits until the index covers every change made before it, so an answer right after an edit or a branch switch is right without running `variance index`. It listens to Watchman where Watchman already watches the checkout, and to the operating system's file events otherwise. With no daemon running, questions answer as before.

  An update under a Watchman watch no longer slows down when thousands of files change at once.

  `variance index --wait` exits `2` when it could not write the questions, the dependency lexicon or the code map, which `variance ask` answers from. It printed the reason and exited `0` before. When a run without `--wait` could not write one of them, the next command that reads them now says why and exits `2`.

  `snapshotLine`, which words the line that dates an answer, is now exported by `@variance-authority/sense/source-index` and no longer by `@variance-authority/help`.

### Patch Changes

- b5a230c: The HTML report lists the components that changed in each subject, with every changed style property and its values before and after.
- de143b0: A subject whose region list the run cut short no longer counts as settled by a shape, since `variance accept --shape` refuses it. The HTML report, the pull request comment, `variance ask changes` and `variance adjudicate` leave it out of the count, and offer the command only when the shape settles another subject. The first three say that the run did not record every region there. A `Change` from `clusterChanges` lists such subjects in `cut`, and those where something else moved in `mixed`; `NOT_WHOLE` holds the words for both reasons.
- 78fb941: When `variance accept` would refuse a change, because it did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it, nothing offers to accept it. The HTML report, the pull request comment, `variance ask changes`, the MCP tool `variance_changes` and `variance adjudicate` print `variance accept --shape` only for a shape that settles a subject `accept` would take, and count only those subjects as settled. The report's list of commands for a subject leaves out `variance accept` where it would refuse. A `Change` from `clusterChanges` lists such subjects in `refused`, and `NOT_WHOLE.refused` holds the words for the reason.
- e0124a0: A changed subject names each element that was added or removed, such as `heading "Your profile" removed`, in `variance report`, its HTML page and the pull request comment.
- a6f96aa: A changed region that no component owns is no longer labelled `collateral`. On a page with no components, every change had that label, as if an edit elsewhere had caused it. The report page, `ask describe`, `ask changes`, the changelog and the review app now show such a change with its place, size and shape, and no label.

## 0.42.0

### Patch Changes

- 8ca0e22: Importing a file as text, such as with `?raw`, no longer marks the file as run whole. A test that loaded the text is selected by an edit anywhere in the file, and the tests that ran the file's code keep the functions they ran, where before one such import dropped them from the record. A raw loader under webpack or Rspack is recorded the same way instead of being refused. `variance covering` says of a file with no recorded line that the suite declares it or a module the test file loaded imported it as text, with `held` now `unrecorded` where it was `declared`, and `variance_ran` names a module that holds only a file's text. A page built before an edit and recorded after it now depends on the text it was built from, so the edit selects its tests, where it could skip them. Record again with this release to get the functions back.

## 0.41.0

### Patch Changes

- 6708293: `covering`, `select`, `review`, `history`, `grow`, `story`, the coverage page, the import-rule check and the repeated-break run, among others, group what they read in time that grows with the group and not with its square. Each group was copied whole, or searched whole, for every item added to it. `append` in `@variance-authority/core/append` adds to a list in place, and `include` to a set.
- 41ed6bd: An import from `@variance-authority/sense` loads only what answers its question. The two entries that exported nearly the whole package, `@variance-authority/sense` and `@variance-authority/sense/test-selection`, are gone, and each name they held is exported by the entry for the question it answers: `updateSourceIndex` by `sense/published`, `selectTestFiles` by `sense/selection`, `testCoverageFile` by `sense/record-location`. The Entrypoints table of the package's README lists every entry with its question.

  To upgrade, change the path of each import from the two removed entries. Both exported a function named `recordedCases`, and they are two functions: the one from `@variance-authority/sense` is in `sense/orient`, the one from `sense/test-selection` in `sense/cases`. Two names are gone. `journeysApart(file, options)` is `journeyDivergences(await readTestCoverage(file), options)`, both from `sense/coverage`. `defaultInclude`, the rule for which files a run instruments when no `include` is given, is internal. No other function changed its name or its signature.

  Two entries that stay also gave names away. `saidAcross`, `preconditionText` and the types `CasePrecondition` and `Said` moved from `sense/journal` to `sense/case-said`, and the types `InstrumentMode` and `ModuleId` to `sense/instrument`. `parseStackFrames` and `isVendorPath` moved from `@variance-authority/core/attribute` to `@variance-authority/core/format`, beside the type they return.
- 5622426: Flakiness rates and recency use sweeps with a recorded outcome for the requested subject. Earlier runs with unknown scope can still contribute occurrence counts.

  Upgrade the history service before recording scoped sweeps. For Tribunal on D1, apply migration `0023_sweep-examination-scope.sql` before deploying the Worker. Older services can acknowledge writes without preserving the scope.

## 0.40.2

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.40.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.40.0

### Patch Changes

- bd0d887: `variance story` answers a case of any length. A route of 200,000 steps used to stop with `RangeError: Maximum call stack size exceeded`. Now the native addon reads the route, folds it, draws it, picks the level that fits, and writes the text or JSON. The same addon writes what `ran` prints for a told execution and what `variance grow --values` reads from a story. JavaScript only gets back the finished answer, never the route. Every answer is byte for byte what it was before. `@variance-authority/sense/story` no longer exports the route reader or its pieces: `readRoute`, `drawRoute`, `drawToldRoute`, `foldSteps`, `numbered`, `drawings`, `pick`, the text helpers, `toldSpan`, `pageChanges` and `readRepeats`. Use `answerStory`, `toldExecution` and `readHanded` instead.
- a19a4ef: The Eyes tools name each journal from a record's case columns alone, not from every region and crossing. On a generated record of 200 thousand cases and 64 million crossings, that decode drops from 4.5 s and 4.6 GB to 0.1 s and 350 MB. `decodeExecutionTests` is exported from `@variance-authority/sense/test-selection`.
- 02476f0: Open the Map from a file or directory with `variance view --from <path>`. The Map follows indexed file imports at every distance, draws the cross-package imports those files make, and says how many reached files have incomplete import data. Package layers follow the imports shown, and the Starting packages table lists the owners of the starting files from the highest layer down. A dashed line and a Type only label mark crossings made exclusively through type imports.

  The source index now resolves package imports inside workspaces that declare their own members.

## 0.39.0

### Minor Changes

- e370610: In Tribunal you can write a note on any picture the deployment keeps: a build's before or after, or the picture the catalog shows. A note that asks for nothing is saved as *noted*, a fourth state of a concern, and can be opened later. `/notes` lists the project's notes and finds them by word and state. Each says which picture it was written on and whether that is still kept. One on a build's picture still says the commit and branch after the build is swept. `variance ask concerns` and `variance_concerns` read the new state. Run the new database migration when you deploy.
- 3df9114: `variance ask grep` and the `docs_grep` tool match a name no line holds as written again folded: a line's ASCII letters and digits alone, case aside, so `loaduser` reaches `LoadUser`, `load_user_by_id` and `LOAD-USER`, and a word of five letters or more one letter off — a letter changed, dropped or added, or two neighbours swapped — so it reaches `loadUsr` too. The name is read as written in the start point and every folder around it before any of them is read folded, under a page or several start points too, so an answer with a line written exactly anywhere on that walk is unchanged. A loose answer says how many lines match folded, how many only one letter off, and that none matches as written; a pattern is answered as before. `variance index` keeps, beside its parses and pruned with them, a signature of the three-letter runs of each file it parses, by git blob, and over a few thousand files `ask grep` leaves unread each file git's index records unchanged whose signature cannot hold a name, asked as written or folded. On Unix, where a Watchman server already watches the checkout and has caught up, `variance index` also signs every file in the index that Watchman lists and prints a `grep index:` line, and a query skips a file the watch reports unchanged whose signature cannot hold the name. The source index's format version moves, so the first `variance index` after upgrading rebuilds it once, reading and signing every file it reaches; after that, a parse a cache keeps with no signature beside it is read again rather than taken, and signed when the checkout reads the blob's own bytes; a parse another checkout keeps unsigned, where this one's bytes differ from the blob's, is read again on each update until a checkout that reads the blob as it is signs it. A `docs_intersection` operand that is a `docs_grep` question holds the lines its answer prints from the area asked, folded ones too.
- aca814d: `variance ask landed` and the `docs_landed` tool say what landed on an area — some files or folders, or the lines of one file — over a window, two weeks unless `--after` names a date or `1d`, `1w`, `1m`: the mainline's first-parent commits that touched it, the runs of lines more than one of them changed, carried into the numbers the checkout holds them in, and the exported names those lines declare. The answer names the window, the mainline and the commit it stood at, and says complete, or partial when a file was moved in during the window, the checkout does not hold a commit of the window, the clone is shallow, or a later commit rewrote lines beside a commit's own in one hunk, which git does not pair line by line, so the commit keeps the rewritten lines whole, or git reads a file a commit wrote as binary, as the commit wrote it or as the checkout holds it, or lines a commit deleted stood where a later commit changed the lines around them. Asked about lines, a commit that only deleted lines is listed when they stood inside the asked lines or at their edge. `variance ask landed` also joins the record `covering --since` reads, suite by suite, as a projection: of the lines the window's commits wrote, the recorded regions some case reached, with the first cases by name, those none did and those not known to be reached, read as `covering` reads reach, and the regions written in commits the record's commit does not hold. `landedChanges` in `@variance-authority/sense` is the reading, its `unpaired` names the commits so credited and `removals` where each commit's deleted lines stood, `binary` the commits whose file git reads as binary, `unheldBy` names the window's commits a ref does not hold, `changeReadOf` reads a `-U0` diff into its lines and hunks, `writtenOf` keeps the part of such a change that wrote lines, and `firstParentChanges` now takes paths to limit the log to, and reads its date as a filter over the whole first-parent line, which takes git 2.37, so a commit dated before the window no longer hides an ancestor inside it; `ask containment` reads it the same way, and reads `--after` as `landed` does, a date or a span back from today such as `1w`, where it took a date alone. `--files` takes a path from the file system's root or through `..` as the file the checkout spells, and refuses one outside the checkout. The mainline is one selection for every surface: `variance ask landed` and `ask concurrent`, and the `docs_landed` and `docs_concurrent` tools `variance serve` mounts, measure from the line the share selects, else the remote's head branch, and refuse with the same sentence when none is selected. A tool reads it, the tracking ref and the remote it tracks, from the new `mainline` of `ToolInvocation` in `@variance-authority/mcp`; `@variance-authority/help` no longer defaults it, so its own server and binary refuse both questions and name `variance`, `concurrentOf` takes the mainline it measures from with no default, and `MAINLINE` is gone. `spanOf` in `@variance-authority/core/span` reads a span such as `14d`, `2w` or `1m`, once for `view --since` and `--after`.

### Patch Changes

- d0937c2: `variance`, `variance-authority-help` and `variance-authority-mcp` now each watch their own memory, so a defect that grows without bound fails one command and leaves the machine running. This covers the standalone binary, its index worker, the Node entry and each process the Node entry relaunches. Past 10 GiB a process prints one warning on stderr, naming the command and the memory it holds. At 20 GiB it stops itself with exit 2, and the error names the limit and the memory it reached. `VARIANCE_AUTHORITY_MEMORY_LIMIT`, in MiB, moves the limit, and the warning moves with it at half. On macOS the guard counts compressed memory, on Linux resident and swapped memory, and on Windows it measures nothing yet.
- b5cba3f: The `offset` every paged help question takes is described once, by `OFFSET_SCHEMA` in `@variance-authority/mcp/tools`, and the `from` and `to` start points say their path forms in fewer words; the answer still names the next page. The help server's tool list is smaller by the bytes the repeated text took.
- 5e021c3: The `from` and `to` descriptions every start-point tool sends are shorter: the rules a refusal already states — case, globs, a path not in the repository, a bare folder name — are left to the refusal and the schema's docblock.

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

## 0.37.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.36.0

### Minor Changes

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

### Patch Changes

- 151f428: `variance ask packages` and `docs_packages` take `--limit` and `--offset` (`limit` and `offset` over `serve` and MCP), and show 20 rows of each list when neither is said. A list cut short ends with how many rows it left and the offset of the next page, `1168 more not shown; --offset 20 shows the next 20.`; one offset skips the same number of rows at the top of every list. On a workspace of over a thousand packages the first answer was every row of every list. In every paged answer, `discover` and `covering` included, an offset past a list of one row says ``past the last of 1 row.``, not `1 rows`.
- 6908574: Record a Playwright assertion made through `.not` as `negated: true`. Before,
  `expect(locator).not.toBeEmpty()` was journaled as `to.be.empty`, the opposite
  of what the test asserted. The archive accepts `negated: true` and refuses any
  other value, and both the story note and `variance_test_attention` print the
  matcher as `not.to.be.empty`.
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
- 79c91a2: A page fitted to its text no longer promises how many rows the next page shows: the next page fits its own count.

## 0.35.0

### Minor Changes

- 99f3ac3: `variance ask classify`, and `docs_classify` over MCP, rank the areas of the tree a request's words point to after its entities, ten at most, best first: a directory of at most 500 tracked files, scored by the words its path, its files' names and the top-level names its files declare, exported or not, hold, a word held by fewer areas counting for more. Each area names the package on the code map nearest at or above it, with that package's area and layer on the code map. A request that names no declared name, as most do, still points somewhere, and `search` is asked next from the best area that declares a name, or from the start point the asker said. `--from` and `--to` rank only the files a start point reaches along the imports: in a monorepo of many products, a product's folder and the shared code it imports, in a nested workspace whose members reach beside its directory as in any other.

  `saysStartPoint(input)` says whether a call named `from` or `to`, the `wants` of every tool that takes a start point. `saturation(held, length, total, rows)` is the BM25 saturation of a term's count in thousandths, which `search`'s described rows and `classify`'s areas share.
- bc5b496: `variance ask discover`, `grep` and `intersection` take `--offset` (`offset` over `serve` and MCP). When an answer has more rows than its page, it ends with how many remain and the offset that shows the next page, ``2023 more not shown; `--offset` 50 shows the next 50.``, instead of pointing to a higher `--limit`, which showed the whole list again. A page that does not start at the first row says which rows it shows, `Rows 51–100 of 2073.`, and an offset past the last row says so. `ask grep --test` pages each suite's ran, not taken and written lines as one list. `ask stack` writes the same lines, so over `serve` and MCP it names `offset` rather than `--offset`. Questions whose answer holds several lists, such as `symbol`, `uses` and `search`, keep `--limit`.
- 62c74b1: `variance ask classify` names a word shaped as an identifier — `ModuleLoader`, `child_process`, `utf8` — that is no package, entrypoint or published export by the lines `variance ask symbol --name` names as declaring it, as `declared lib/internal/modules/esm/loader.js:110`, and by the tracked file whose name before its first dot it is, as `file lib/child_process.js`. Ordinary source comes before tests, then the file more files import; three of each are shown and the rest counted, each in the package on the code map nearest above it, or in no package. A checkout with no manifest is no longer answered with the map alone. A plain lowercase word is never looked up so. The workspace tree gains `importers`, how many files import each of a list of paths, and `@variance-authority/sense` exports `filesNamed`, the tracked files named by a base name.
- 3f156b3: `ask classify` ranks its areas, and `ask containment` finds the trees holding source, in the addon: the files `HEAD` holds are listed and kept in Rust, and only the ten areas, or the trees, cross to JavaScript. `@variance-authority/sense` exports `classifiedAreas` and `pathKinds` in place of `trackedFiles`, which handed every tracked path to the caller: `pathKinds(packages, extensions)` reads a path's package, tree, and whether it is a test or source by one rule in the addon, `.of(files)` for a commit's files and `.sourceTrees(root)` for the trees `HEAD` holds source in. `packageOwner` and `isTestPath` read that same rule. When git cannot answer, the refusal names the command the addon ran and what git said, as `` `git ls-tree -r -z --name-only HEAD` said: fatal: … ``. `Tree` in `@variance-authority/mcp/tools` gains `walk`, the addon-held walk a question over every file it reached is handed.

  `rarity` and `saturation` are defined once, in the addon. The area ranking uses them there, and `@variance-authority/mcp`'s functions of those names call them through sense's new `rarityNative` and `saturationNative`.
- 2e70b99: `variance covering` answers in text a page at a time. A whole file names each test file whose cases called into it once, the most cases first, with its case count, instead of listing every range with every case under it. The ranges no case called into are one line per state; a range is named only when it has something of its own to say, such as lines that moved or text written over since it ran, and the regions no case entered are said once for the file. A line or a function keeps its file rows, nearest first. Either shows ten test files and three cases under each, counts the rest, and ends with the question that asks the next page, spelled whole; `--limit` and `--offset` page it as they page every `ask` listing. On a module 40 test files enter, the whole-file answer fell from 544 KB to 9 KB. `--format json` and `--format refs` name every case, so they refuse `--limit` and `--offset`; a whole file's JSON now also carries `files`, the same test file rows, and a case that only loaded the module on one range but called into another is counted as a caller.

  The `record of "<suite>"` line a checkout's own record writes names the latest state its runs landed over and counts the distinct test files of the earlier ones, instead of naming every state, so it no longer grows with every local run.

  In `@variance-authority/mcp/tools`, `nextPage` takes the question a caller can spell at a given offset, and then names that whole question as the next page instead of the bare `offset`.
- 70ef974: `discover --imports`, `--declares` and their `--except-` sets are answered by one pass over the source index's parses, on every core, rather than by building every file's names for JavaScript to filter. A file is turned into a row only when it matches. A `--declares` pattern is now read in the syntax of Rust's `regex` crate, which has no lookaround or backreferences; a pattern it cannot read is refused with its reason.

  An MCP host that hands `discover` the tree and the checkout now gets its name sets answered, and so do `variance serve` and the help server, which hand it the published index their generation was read off through `serve`'s new `sourceIndex` option; before, they were refused because no names were read with the tree. A tree read under some directories answers its name sets from its own files only.

  `namesFilterOf` is added to `@variance-authority/sense`, and `readSourceParses` with `IndexedParse` is removed. `@variance-authority/mcp` no longer exports `readIndexedNames`, `namesOf`, `DeclaredName`, `FileNames`, `ImportedName` or `SourceNames`, and a tool invocation carries `sourceIndex` — the index the tree was read from — in place of `names`, and a `Tree` read by `readTree` names that index as `index`. `@variance-authority/help` replaces `readGenerationNames` with `generationSourceIndex`, and `readNamedTree` no longer takes the question's input.
- 03a11a1: A path question walks the published source tree in the addon, and no file list crosses into JavaScript

  `ask discover`, `ask grep` and `ask search` with `--from` or `--to`, and the MCP `locate` start point, read the published source tree through `SourceTree`, a native handle the addon opens over the segment it writes. The walk, its distances and chains, the files a start point names and the unresolved files are answered there; JavaScript receives only what was reached. `openSourceTree` and `sourceTreeOf` are new in `@variance-authority/sense`.

  In `@variance-authority/mcp/tools`, a `Tree` no longer holds `files` as a set: it answers `size`, `has`, `files()` and `entries`, and `unknownFiles()` names its unresolved files. `decodeSourceTree`, `treeAtWorkspace` and `treeFromRelations` are gone: `publishedTreeOf(bytes, root, workspace)` opens published bytes, and `treeOf(records, root, workspace)` takes the workspace itself. The half-hop cost, `hopsFrom`, `hopsTo` and the `hops` field of a scope, is removed; nothing read it. Answers are unchanged.
- 80c3fa8: Intersection answers now label near and loose search candidates for each operand. File-set producers can supply a qualification that composition displays with their evidence. Candidate membership and pagination are unchanged.
- 6e4ecc9: `ask search` and `ask symbol` take `--limit`

  `--limit <n>` sets how many rows each list of the answer shows, so a cut list can be read whole. MCP clients pass it as `limit` to `docs_search` and `docs_symbol`. Without it, each list keeps its own cap. For `search`, that is 40 published names, 20 installed ones, 25 of each other kind, and 15 loose or described ones. For `symbol`, it is 5 declarations or members of each kind, and 100 installed declarations. `--format json` applies the same caps.

  Every line that counts the rows left out now says that a higher `--limit` shows them. In `symbol` it keeps what it counts: "2 more declarations of `keyOf` not shown." now reads "2 more declarations of `keyOf` not shown; a higher `--limit` shows them.". In `search`, whose lists are headed, "24 more matches not shown." now reads "24 more not shown; a higher `--limit` shows them.". Without `--limit`, the rows and the counts are unchanged. When `ask uses` finds no declaration of a member, its list of the containers that lack it takes `--limit` the same way.

  `@variance-authority/mcp/tools` exports `notShownPast` and the `Rows` a cut line names, and `notShown` takes `rows`.

### Patch Changes

- 43a695d: `ask` brings the source index up to date and reads its records, rather than scanning the whole checkout before it answers. On a warm checkout, a question after a one-file edit reads that file again and nothing else. `--changed-file` still asks for a new generation now, and an empty list still keeps the one published, but a list no longer narrows the read: the index finds what moved from Git and reads those files again, listed or not.

  An MCP host's source tree is read the same way: the index is updated, then read, and a start point's names come from the parses it holds. Without `index` it now writes the checkout's own source index, and a tree whose index cannot be written is refused rather than answered from memory.

  `scanRelations` and its `ScanOptions` are removed from `@variance-authority/sense`, with the scan caches it took: `openSourceIndex`, `openParseCache`, `openRecordCache`, `memoryRecordCache` and their types. The update does not take the scanner's `tsconfig`, `conditionNames`, `largestFile`, `digests`, `parsed`, `indexed`, `stores` or `changed` options: it reads the tsconfig `variance.config.json` names, the default conditions and the files Git says moved. Read a checkout with `updateSourceIndex`, then `readPublishedSources`, and narrow its records to your directories with `sourcesWithin`. `readPublishedSources` now also returns `indexed`, each file's parse with the target of every request it makes.
- 0d30371: `ask orient --files` shows three declaration entries per external dependency
  and counts the rest. Its printed `--declarations` command expands every entry
  without changing import evidence or the index.
  The expansion is spelled for the calling CLI or MCP surface; standalone CLI
  boolean switches are read from the shared question schema.

## 0.34.0

### Patch Changes

- 5d71e42: A changed region is graded by how much its pixels changed in colour: the mask byte is the grade, from 1 for a pixel past the policy's threshold to `SEVERITY_LEVELS.length` for one past 0.2 or a row with no partner, and each `DiffRegion` carries its highest `grade`. The verdict names regions at `STRONG_GRADE` first and counts the rest as faint, so a repaint by a few levels no longer reads like the change beside it. A mask byte is no longer always `1`: test it for non-zero. Regions the 32-region cap leaves out are counted as more regions, not smaller ones, since the faintest go first.

## 0.33.0

### Minor Changes

- 08f6331: `variance ask ran --story` shows what each function of a live execution was handed

  A server head started with `VARIANCE_AUTHORITY_STORY=1`, beside `VARIANCE_AUTHORITY_JOURNEYS` and a watcher, now tapes each execution it reports to the watcher and sends its story with the account: the functions entered in order, their branches, and `» handed name=value` for the arguments each was handed, spelled as a test story spells them. It shows arguments only, never a local or module variable. Two requests that run at once are taped apart, and a request whose promises run on after it settled is told again with only what it ran since. Without the variable nothing is taped and nothing changes.

  `variance ask ran --story` (`variance_ran` with `story: true`) prints those stories in place of each execution's regions, a step drawn as `variance story` draws it, with what the tape lost said above it. Asked of heads that told none, it says no head was started with `VARIANCE_AUTHORITY_STORY=1` and lists the regions as before.

  `variance ask` takes a true-or-false tool argument as a bare flag. The watcher keeps the first 8 stories a head sent of an execution, up to 1 MiB, as `stories` on that head, and counts the rest as `untold`. `@variance-authority/sense/story` exports the reading `variance story` draws a route by, so both draw a step the same way.
- 77bdb72: A name not found, and every other refusal of a source question, is answered from the generation the question read. It no longer rescans the checkout, rebuilds the dependency lexicon, or publishes a new snapshot first. Before this change, `variance ask symbol` or `ask uses` for an absent name took about ten seconds on a checkout of a hundred thousand files, and now takes about as long as a name it finds. When that generation was made before the question, the answer's last line says the checkout was not compared with it. A function written since then is reported missing until `variance index` runs or `--changed-file` names its file. A found answer whose files changed since its generation is still asked again of one made now, as before. This holds on `variance ask`, `variance serve`, `variance-authority-help` and its server. A server holding a generation, `variance serve` or `variance-authority-help`'s, reads the generation `variance index` published since on its next call, on the same connection and under `--just-answer` too, so the name is found without restarting it; seeing that one was published costs a read of the published value's head.

  `caughtUp` no longer takes a lexicon root, and its `again` reads a generation made now with no argument. `madeBefore` says whether a refusal's generation predates the question, and `readAgain` whether a server reads the workspace again before a call: when it holds nothing, a newer generation was published, or, without `justAnswer`, the one it holds has expired. In `@variance-authority/mcp`, `serve` hands `again` only an answer that `outlived` flags, never a refused call, and `answered` receives when the request started.
- b6f75d6: `ask grep --from` and `--to` walk the imports `variance index` resolved

  A scoped `ask grep` drew the import graph of the whole checkout at question time: every tsconfig and manifest read, every specifier resolved, every mock of every test resolved, to search the few thousand files a start point reaches. It now walks the source tree `variance index` publishes, and only ripgrep's search costs the area. On Kibana a search from one file whose area holds 14,686 files went from 10 s to 0.6 s.

  The published tree carries the modules a test loads for real beside its mocks (`vi.importActual`, `jest.requireActual`, a factory's `require`), resolved when the tree is published, so `ask uses`, `ask symbol` and `docs_search` with a start point reach them too, as `ask grep` did. Its format version moves to 2, and a tree published by an earlier version is read again.

  A `grep` answer now names the generation it was read from, and is asked again of the checkout as it is when a file of its area changed since; a file that just began importing into its area, or was written under a folder it starts from, waits for `variance index` or the hour.
- 68df956: `ask uses` answers from the imports the index resolved, and guesses nothing else

  `variance ask uses`, `ask symbol` and `docs_uses` no longer end with the files
  whose import the source index resolved to no file and that "could take the
  name", nor, for a name no file here declares, with the packages outside the
  workspace it is imported from and a `discover --imports` question. An import
  the index resolved to no file resolves to none when the question is asked
  either, so both lines were a guess at question time; the answer now lists the
  resolved uses alone. Breaking: `outsideSourcesOf` is gone from
  `@variance-authority/sense`, and `importersOf` no longer returns `unresolved`.

## 0.32.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.32.0

### Minor Changes

- 12e277d: `variance ask ran --at <address>` and the MCP tool `variance_ran` list what an application used by hand ran: one execution per request no test drove, each with the regions it ran as `file:line name`.

  An application reports when its build places the probes, its request handler runs inside `collectJourneys().enter`, and it is started with `VARIANCE_AUTHORITY_JOURNEYS=1` and the watcher's address in `VARIANCE_AUTHORITY_VANTAGE`. A head given an address that is not an http address on this machine refuses to start; an empty address is read as none. `--name` and `--limit` narrow the listing, and `variance ask self` counts the executions a watcher holds.

  A question only a watcher answers (`self`, `run-signals`, `test-signals`, `waiting`, `ran`) no longer reads `variance.config.json`, so it can be asked where no visual suite was configured.

## 0.31.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.30.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.29.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.28.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.27.0

### Patch Changes

- 7fefcf8: A start point such as `--from packages/help` that names a folder without its
  trailing slash is read as that folder when no file has that name, instead of
  answering that the path is not found.

## 0.26.0

### Minor Changes

- ce9c20a: `ask grep` and `ask discover --text` with no start point now say how to name one, the file or folder you are working in, and no longer send you to `rg`. A start point that says the root, as `.`, `./` or its absolute path, is refused as the root, not as a path the tree lacks, and `refusalFor` now takes the tree's root as its second argument.

## 0.25.0

### Minor Changes

- ea70ad3: `ask symbol` and `ask uses`, on `variance ask`, `variance serve`, `variance-authority-help` and its server, and `docs_search` over either server, look at the files their answer rests on: when one changed or went away after the generation, the question is read again before it is answered, so a renamed export is no longer given under its old name and a declaration, its members and each use `uses` lists are given at the lines the file holds today. The files are those that declare the name or pass it on, the entry that publishes it and each row `uses` lists, and for `docs_search` each row it prints with the entry and barrels that publish it, so a name a barrel stopped passing on is no longer called published. An answer whose files are unchanged keeps its `Snapshot <T>.`. When the checkout cannot be read again, or the read cannot be saved, or a file the answer rests on is saved during the read that answers it, the answer or the refusal stands and says it was not compared, and why, on its one date line. `serve` from `@variance-authority/mcp` takes `outlived`, which sends an answered call to `again`; `again` is given the call's arguments and may return `unseen`, which reaches the tool on `ToolInvocation`. `@variance-authority/help` exports `outlived` and `refusalFooter`, which gives a refusal the reason a look found. `variance-authority-help`'s server keeps no copy of a reading after a call, so a found answer's re-read fits the default heap. A generation now says when its read began, on `readStartedAt` beside `generatedAt`, and that is the time the files are compared with, so a file saved during the read counts as changed. `updateSourceIndex` answers it, `publishWorkspaceFromIndex` takes it, a refresh of `--changed-file` keeps the time of the read it refreshed and gives a listed file's names at the lines it holds now, with no generation to refresh the read is whole and the list is not used, and a value published before it is refused and read again once. A file written after the read gives no text of today's: a declaration and its members are listed by the names recorded, on every path including `--just-answer`. A read whose source index cannot be saved is dropped whole, so a value never pairs with the lines of the read before it. `refreshWorkspace` and `variance index` now keep a published name's entry only while what it was cut from is unchanged, so a declaration that moved or was rewritten, or an `export … from` that changed, the binding it imports included, is documented again; a generation records that on `forwardsDigest`, and `@variance-authority/sense` exports `forwardsDigest` and `HelpReading.exportedOf`. `Named` from `@variance-authority/package/help` gains `boundLine`.

### Patch Changes

- 43fd313: The docs print one way to connect an agent in a git repository with no config: install, `variance index`, an MCP entry that launches through `npx`, and a line that lists the tools. MCP entries no longer name a bare binary, which a client cannot find on its own `PATH`, and `variance serve` and `variance doctor` are named with the config they need.

## 0.24.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.24.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.23.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.22.0

### Minor Changes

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
- 1c40704: `ask uses` names the files whose imports the source index resolved to no file when one could take the name, since a use there is not listed. For a name no file here declares but a file imports from a package outside the workspace or a runtime module, the answer names each source and the `discover --imports <source>#<name>` question that lists the files; over MCP it names the command to run in the checkout, since `docs_discover` there refuses the question. A path alias such as `@/lib`, a `paths` or `baseUrl` mapping a `tsconfig` or `jsconfig` declares, and a package of this workspace are never named as outside sources; an unresolved one of them, or a `#` subpath import, is named among the files that could take the name. `@variance-authority/sense` publishes `outsideSourcesOf(root, name, index?)`, and `importersOf` carries `unresolved`. `@variance-authority/mcp/tools` publishes `conjoined`, which joins words as `a, b and c`.

### Patch Changes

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
- 84f98e4: `@variance-authority/mcp/tools` exports `rarity(population, holders)`, the integer from 0 to 1000 that `locate`, `orient` and the place line already ranked words by, so another word search ranks by the same count. `heldWeight(held, rarityOf, fieldOf)` sums each held word's rarity times the weight of the field it is held in, the weight `locate` ranks subjects by.
- 9e1e684: The source tree reads the mocks, as `variance covering --since` does

  The source tree `readTree` reads, which `variance ask`, the `docs_*` tools and
  an MCP host walk, now reads `vi.mock`, `jest.mock` and `sb.mock` calls off what
  the parse recorded: a mock subtracts its target from the test file's edges, and
  a real module its factory loads adds one. `@variance-authority/sense` exports
  `runGraphOf`, the one fold that graph and `variance covering --since` are both
  built by: the mocks, then the taints you pass, and the records folded with
  their shadows.

## 0.21.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.20.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.19.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.18.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.17.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.17.0

### Minor Changes

- 616287b: `variance_locate` marks a word most of the searched subjects have, and ranks two words said side by side

  A match on a word that more than half the searched subjects have in that field
  prints `(in N of M)`, and the answer names such words above the list. When every
  word of the question is that common, and so is every pair said side by side, the
  headline says that no subject is distinguished and that the order is no answer.

  Two adjacent words of the question found adjacent, in that order, in one
  recorded value rank a subject above one that has the same words apart; the
  value is cut into words as the index cuts it, so `ClearCompleted` says
  `clear completed`. The
  answer prints each such pair under its hit. `LocateHit` gains `pairs` and
  `together`, `LocateMatch` gains `holders` and `common`, and `Located` gains
  `searched`, `common` and `distinguished`.

## 0.16.0

### Minor Changes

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
- 009b089: A presentation signal with one side missing is `changed`, not `incomparable`.

  A side with no presentation reading, or a reading with no layout findings, now
  gives `verdict: 'changed'` with a `because` that names that side and no effects.
  This is the rule ADR-0090 already applies to one-sided accessibility evidence.
  The signal still changes no subject's verdict.

  `presentationSignal` returns `undefined` when neither side was measured, with
  no reading or no layout findings on both sides, so the member stays absent
  rather than holding a signal about nothing.
  `PresentationSignalRecord` no longer has an `incomparable` variant: tell a
  one-sided record from a compared one by `'because' in signal`. A run-report
  file whose presentation signal says `incomparable` is refused when read.
- bd27740: Importing a pure function from `@variance-authority/mcp` no longer loads the servers beside it

  The root entry exports `locateSubjects` and `readEyesRecord` beside `serve` and
  the `serve*` functions, and Node evaluates every static import of an entry. So
  `import { locateSubjects } from '@variance-authority/mcp'` used to evaluate
  every served tool set, the run report reader, Eyes, the execution-index reader
  and the live-run listener: about 400 modules, where `locateSubjects` needs 11.
  Each of those is now imported by the function that reads it, when it is called:
  `serveReportFile`, `serveEyesRecord`, `serveVantage` and `readEyesRecord`. The
  root entry evaluates 15 modules, and `@variance-authority/help`, which serves
  through `serve`, evaluates about 65 fewer.

  Nothing you call changes: every name is where it was, and each `serve*`
  function was already async. `serve` still starts synchronously; it reads only
  the framing, which `@variance-authority/mcp/protocol` exports as before.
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
- 0b6af81: A changed region is joined against the baseline's nodes as well as this render's

  A change that replaces an element paints over the old element's box and the new
  one's, and `attributeRegions` read only one snapshot. On todomvc's broken toggle,
  71% of the changed region is inside the checkbox that left and 88.75% inside the
  div that arrived. Neither reaches the 0.9 containment, so the region named the
  row around both.

  `AttributionOptions.before` is now required: the snapshot of the revision the
  pixels are compared against, or `undefined`. Each node is joined against the
  area its own box and the box of the node the differ's matcher pairs it with in
  `before` cover together: the two places, not the rectangle that holds both.
  A box that left is placed by where it was in its own image, whose corner is the
  new `AttributionOptions.beforeOrigin`: by default the before snapshot's root, so
  a subject the page moved between two clipped shots joins where its pixels are.
  A call that states `origin` with a `before` snapshot and no `beforeOrigin`
  throws, since a corner guessed from the other image is right only when the page
  did not move.

  A baseline keeps that snapshot. `Raster.snapshot` is a `PackedSnapshot`, the
  tree gzipped and in base64, written by the Playwright fixture, its promotion,
  the Vitest browser provider and the CLI's image sidecars. `packSnapshot` and
  `unpackSnapshot` are exported from `@variance-authority/observe`. Every store
  carries it as text: `sidecarFrom` keeps it, `variance push` forwards it, and
  tribunal stores it in new `baselines.snapshot` and
  `build_subjects.candidate_snapshot` columns (schema 21, migration
  `0019_baseline-snapshot.sql`) and promotes it on approval. On
  `cases/storybook-case` it adds 3.2–5.4 KB to each sidecar.

  A baseline without a snapshot says so. When a changed verdict has regions and
  its baseline kept no snapshot, or one that will not unpack, the reason ends
  *the baseline records no snapshot of its nodes, so regions were joined against
  this render's boxes alone: an accepting run records one on a revision where
  this subject is unchanged*. An accepting run — `--update-snapshots`, Vitest's
  `--update`, `variance accept` — now re-stamps an unchanged baseline that kept no
  snapshot, as it re-stamps one painted under another identity, and the
  observation marks it `signals.snapshot: 'unrecorded'`; `restamps` in
  `@variance-authority/core/judge` is the one rule all three ask. Every other
  verdict the mark is on ends *the baseline records no snapshot of its nodes, and
  an accepting run records this one*. Two images
  compared directly get the same clause, naming the before image, without the
  remedy, and are never marked.

  A subject whose document has not moved settles on its digest and builds no
  observation to mark, so `settle` now renders a pictured baseline that kept no
  snapshot when this run collected one, with the reason *the baseline records no
  snapshot of its nodes, so this run renders it for an accepting run to record
  one*. A suite of baselines accepted before this release renders them on every
  run until an accepting run re-stamps them. Tribunal records one on ingest
  instead: a pushed candidate's snapshot is written onto a baseline that has an
  image and kept none, when it was painted from the same document under the same
  identity, and never over one it kept, so such a subject renders once. The
  snapshot's runtime fields (`provenance` and its `createdBy`, `wiring`, `holding`,
  `styleProvenance`, `styleTokens`, `ignoredBy`) are then the recording run's: the
  first push, from a build on any branch, that drew that document, as they are the
  accepting run's on a re-stamp. `Described.keepsSnapshot`
  is the new required field it reads:
  the durable, LFS and tribunal stores derive it from the sidecar with
  `keepsSnapshot` from `@variance-authority/core/format`, and the remote store
  refuses a description without it. A packed snapshot now opens with a `v1:`
  header naming its format version, `PACKED_SNAPSHOT_HEADER`, and a snapshot
  without it counts as not kept. `unpackSnapshot` reads one as not recorded
  unless every node in it is one, with `isSemanticSnapshot`, new in
  `@variance-authority/core/format` beside `isRenderDocument` and
  `isSubjectRef`: the checks `@variance-authority/unit-test` already made of a
  capture file's snapshot, document and subject, which it now asks. Tribunal serves API 6, which describes a
  baseline with `keepsSnapshot`; `variance push` against an older deployment names
  the refused descriptions when the project's `remote` baselines are stored there,
  and the remote store's refusal names tribunal before API 6 and a
  `serveRasterStore` from an earlier `@variance-authority/remote`: upgrade the
  server, tribunal or your own, before the client. `settle` takes this run's snapshot as a
  fifth argument. `variance accept` and the MCP changelog call these subjects
  *unchanged and re-stamped* rather than re-stamped under this run's identity,
  which was untrue of them. The render cache no longer hands on a snapshot an
  entry kept.
- b1a5160: An excluded subject is reported as excluded on purpose

  The pull request comment, the MCP summary and the tribunal's coverage line
  said "excluded by configuration". A subject is also excluded by a story's tags
  or by a page's own `data-variance-exclude`, so they now say "excluded on
  purpose", and the run report keeps each exclusion's reason.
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
- b7be5b1: An unstable subject is described as read twice in a row, not seconds apart

  The second reading is taken as soon as the first has finished, each one once
  the page says it is ready. Nothing waits between them. The `[unstable]` reasons
  and the `UNSTABLE:` summary line used to say "seconds apart" and "seconds
  later", which read as a deliberate delay.

## 0.15.0

### Minor Changes

- 4426cef: A file argument names one file, spelled from the checkout

  `variance_run_signals` kept every test whose spec file contained the `file`
  argument, so `tests/cart.spec.ts` also took `tests/cart.spec.tsx`, and `cart`
  took both. It now keeps the tests of the one file named, spelled as the listing
  spells it, from the repository root: `tests/../tests/cart.spec.ts` and an
  absolute path name `tests/cart.spec.ts`. Through `variance ask run-signals`, a
  relative path is read from the directory the question is asked in, as a shell
  reads it; through `variance-authority-mcp --watch`, from the repository root. A
  path outside the checkout is refused.

  The `varianceWatched` Playwright fixture names each watched test's file from
  the repository root, as the rest of the record does, rather than from the directory the runner was
  started in: a suite run from `packages/web` lists `packages/web/tests/cart.spec.ts`,
  not `tests/cart.spec.ts`. The watcher and `variance ask` take their checkout from
  git the same way.

  `variance distill --from` reads its directory from `--root`, the working
  directory by default, and spells it the same way. An absolute
  directory, or one with `..` in it, names the directory it resolves to instead of
  finding no test file under it, and a directory outside the checkout, which was
  answered as holding no test file, is refused.
- d5cc0c3: A baseline painted under another identity is compared, and the identity is the cause

  There is no `incomparable` verdict: a subject with two images is always
  compared, and reads `unchanged`, `changed`, `new` or `ignored`. When the two
  were painted under different identities, such as another browser version,
  platform, scale factor, font stack or recipe of this tool, the observation
  carries `signals.identity` (`recipe` or `machine`) and `signals.moved`, each
  moved field with both values, and its `because` opens with that cause. A
  `changed` subject fails the gate whatever its cause, and `variance accept --all`,
  Playwright Test's `--update-snapshots` and Vitest's `--update` adopt it like any
  other change. An `unchanged` subject under a moved identity is re-stamped
  under this run's identity by the same three, so an upgrade is named once rather
  than on every later run. A re-stamp approves nothing: `variance accept` counts
  it in `restamped` and its summary, not among the accepted subjects or the
  commit message, and the `variance_changelog` preview says so. A durable store's
  `put` moves a baseline along its line, one engine family on one platform at one
  scale: the line's older copy is removed, so a lookup never compares against a
  superseded image, while a matrix of engines or machines keeps one baseline
  each. A lookup that misses its own identity reads its line first. `variance_explain` names the moved identity as the
  cause of a change, and the tribunal no longer counts or lists an
  `incomparable` verdict. `@variance-authority/raster` exports `identityCause`,
  which says whether two identities differ in the recipe alone or in the machine,
  with its `IdentityCause` and `ComparedSides` types. `variance doctor` reports a
  store painted by another machine as `PAINTED ELSEWHERE` and exits `0`: the run
  compares it. Its `baselines.comparable` field is now `baselines.paintedHere`.
  The pull-request comment groups these
  subjects under "Painted under another identity", one line per identity that
  moved. Its section for subjects with no image to point at is headed "Nothing to
  point at", which was "Not compared".
- 23d783b: `variance story`, `variance journeys`, `variance distill` and the test tools read a file and a name exactly

  `variance story --file` and `--name` kept every story whose test file path or
  test name held the text you typed, so `--file a.test.ts` also kept
  `data.test.ts`, and `--name adds` kept `data > adds one`. `--in` kept every
  step whose file held its text, and `variance journeys --file` kept a module
  whose path ended with, or whose name held, the text in any case. Each now
  names one thing. `--file` and `--in` are a path in the checkout, read as
  `variance covering --file` and `variance distill --file` read one, and a path outside the checkout is refused
  as one. `--name` is the test's whole name as the runner reports it, its
  `describe` blocks and its own name joined with ` > `. When nothing is that
  path or name, the answer says so, and `variance story` alone lists the stories
  that are written.

  `variance distill --test` took a case's id, its whole title, or any part of
  the title in any case, so `--test submits` read `checkout > submits` when it
  was the only title holding the word. It now takes the id or the whole title,
  `--test 'checkout > submits'`, and a part of either is answered as no case.
  `variance_test_signals` (`variance ask test-signals --test`) and
  `variance_test_attention` did the same and now take the id or the whole title
  too.

  The steps through one workspace package, which `--in @acme/ui` used to open by
  matching the package name as text, are now `variance story --package @acme/ui`.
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
- f65a928: The share token reads what review settled, and never decides

  A Tribunal deployment now serves `GET /review/changelog`, the new
  `GET /review/decisions` and `GET /review/concerns` to the share token as well as
  the review token, and refuses the ingest token there with 403. Every route that
  decides, or raises or moves a concern, still wants the review token. The
  deployment's API is 5. A share token you already handed
  out reads reviewer names and notes once you redeploy.

  `variance changelog` on a `remote` store reads the deployment's changelog with
  the share token instead of refusing; `--since` takes an instant there.
  `variance ask decisions` and the MCP tool `variance_decisions` on
  `variance serve` list the approvals and rejections on a subject or a build,
  newest first, with who made each and their note. Declare the share token as `{ "env": "VARIANCE_SHARE_TOKEN" }`.
- c337278: The share token reads what reviewers flagged, and why

  `variance ask concerns` and the MCP tool `variance_concerns` on `variance serve`
  list the concerns reviewers raised on a render: the title, the state (open,
  investigating or resolved), the region and component it is about, what the
  reviewer pointed at, and every step since with its note and hypothesis.
  `--subject` or `--build` names which; `--build` reads the concerns on every
  subject the build showed, whichever build raised them, and counts them by state;
  `--state` keeps one state. It reads the same deployment with the same share token
  as `variance ask decisions`, and raises, moves or resolves nothing.

  Every tool in `REVIEW_TOOLS` is a `ReviewTool`, naming the route its subject is
  read from and the query a call sends there, so a host reads each one the same way.
- 8187fb1: `didYouMean` and `nearest` are exported from `@variance-authority/core` and no
  longer from `@variance-authority/mcp/tools`. Import them from
  `@variance-authority/core`. A mistyped command or flag is refused, with the
  nearest right one, without loading the MCP server's tools.

### Patch Changes

- 73f40a8: `variance_changed_tests` prints what each case said, with the call that said it, on the case's line, as `variance covering --since` does.

  `variance covering` prints what each case said, and its twin, in every answer that lists cases. The `--since` text carries them on each case line, and the whole-file and plain `--line` or `--function` answers print each case's twin without `--where`; under `--format json` the answer carries `twins` in every form. A twin comes from the case's own test file, and a large set prints as its count and the first three names. `--where` counts out of the cases that covered what you asked about, not the whole record. When a case says one value twice, the row keeps the site that said it first. The `afterEach` warning, the invalid-value warning and the misplaced-call error name the call site from the checkout, as the row does, under every host that knows the checkout, including a runner built on `@variance-authority/sense/runner`.
- 9bb6f47: A moved identity names only the fields that differ

  When the baseline was painted under another identity, the `because` sentence
  names only the identity fields that differ between the baseline and this run,
  and says whether they are the machine (renderer, engine, platform, scale, fonts)
  or only variance-authority's recipe (the stabilization or rasterization digest).
  `recipeOnly`, exported from `@variance-authority/raster`, answers which.

  An observation from `@variance-authority/observe` carries `signals.document`,
  saying whether the document is the one the baseline was painted from, so a
  recipe change over an unchanged document reads apart from one that moved the
  page too. `signals.pixels` is optional, since a subject that occupies no pixels
  has none to measure; TypeScript code that reads `Observation.signals.pixels`
  must handle it being absent.

  `variance ask summary` prints a reason that several subjects share once, with a
  count, and lists the subjects under it, so an upgrade that moves every subject
  reads as one line rather than one per subject. It groups the same way the
  pull-request comment does, through `byReason`, exported from
  `@variance-authority/report`.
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

## 0.14.0

### Patch Changes

- 644520a: `variance_locate` and `variance_composition` name the run that has no lexicon or composition by what it read, not by its retention

  A run writes its lexicon and its composition whenever its collector gives a semantic snapshot, whatever its retention. When a report has neither, `variance_locate` and `variance_composition` said the run was raster-only or ephemeral. They now say the run read no markup: a raster-only capture, or a run whose collector gave only images. `variance_composition` also names the other report with no composition, a report merged from shards, instead of saying that no subject gave a snapshot.
- a7e7c9e: A changed subject with no difference shape is explained by what the run read, not by its retention

  A run fingerprints the regions of a changed subject whenever its collector gives a semantic snapshot, whatever its retention. When a subject has no shape, `variance_changes`, the PR comment and the review service's changelog page said the run compared without a document, in the ephemeral mode or on a raster-only path. They now say the run read no markup for that subject, or only its accessibility tree changed.

## 0.13.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.12.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.11.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.10.0

### Minor Changes

- 947337c: A test-selection recording keeps each test file's and each test case's duration as its runner reported it

  The coverage file gains a `tests.duration` column: the whole milliseconds Vitest, Jest or Rstest reported for the file, or the `duration` you pass to `startRecording().finish()`. The case index gains the same column for each case: Vitest's task result, Jest's assertion result, Rstest's test result, or the `duration` of a case in the `cases` you pass to `finish()`. A file or case the runner reported nothing for has no duration, never zero, and recordings written before this open with every duration absent.

  `variance ask slowest-tests` (`docs_slowest_tests`) lists the files, then the cases, the latest recorded run spent longest in. `--from <path>[,...]` keeps the tests declared under those paths, `--to <path>[,...]` keeps the tests the recording says entered code in them, and the two combine; counts are within that scope, a `to` path the recording has no row for is named as unrecorded, and a path in neither the recording nor the checkout is refused with the nearest recorded path. `recordedDurations` and `recordedPaths` in `@variance-authority/sense` are the reading behind it. `didYouMean` and `nearest` move to `@variance-authority/mcp/tools`, so both binaries suggest a name the same way.

## 0.9.0

### Patch Changes

- 47e6664: What the CLI, the MCP tools, the servers and the GitHub action print is shorter. An explanation that repeated on every row now prints once, as a header or on the first line that needs it. The reasoning behind an answer stays in the source and is no longer printed. The source snapshot footer is one line, `Snapshot <time>.`

  A changed file in a language the verdict does not read, such as Rust or Python, now reads as `unread (not a JavaScript or TypeScript module)` instead of as a file that does not parse. It is charged the same way.

## 0.8.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.8.0

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.7.0

### Patch Changes

- 846ab0d: A source index written before package names joined its dictionary could name a package after the file's first relative specifier. A package imported only by subpath, such as `@variance-authority/core/segment`, had no string of its own in the segment, and its id became row 0: whatever sorted first, which is usually a `../` request. The graph then held a package node called `../exit.js` whose importer never wrote `exit`. A cold cache showed nothing, because it encoded again with the fixed build. The index is now format 9, so every older segment is rebuilt rather than trusted. A decode refuses a stored package name that `packageOf` would not produce, and reads the segment as damaged. The source index, the execution indexes and the MCP source tree now intern through `intern` in `@variance-authority/core/segment`, which throws on a string the dictionary never collected rather than writing row 0.

## 0.6.0

### Minor Changes

- 03984ae: A file whose imports could not all be read no longer widens selection

  A `require(name)` or `import('./' + name)` has no written target. The walk uses
  the edges that were read in such a file, and the recorded run answers the one
  that was not: the module loads under the test however it was named.
  `affectedBy` seeds only the changed files, the closure digest does not mark such
  a file volatile, and it does not void a deviation baseline.

  Removed, not kept as aliases: `Affected.opaque`, `Hole`, `ReachReport.opaque`,
  `ReachHole` and `ReachedComponent.throughUnread`.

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

### Minor Changes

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
- ff718d3: Distil one test to the behavior it witnesses.

  `@variance-authority/distill` combines an Eyes attention journal and a Sense
  execution index by exact test identity. It keeps authored Arrange, Act and
  Assert attention, React update initiators, and whole-test source entry separate,
  then names entered files without addressed source attribution as opportunities
  for a counterfactual check rather than safe mocks.

  `variance distill` reads the portable files from a shell and can emit text or
  JSON. A combined MCP connection exposes the same analyzer as
  `variance_distill`; the former `variance_testing_surface` name is replaced.

## 0.1.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.1.0

### Minor Changes

- 1d402d1: Carry the narrowing coordinate in the report, and print it in the summary header.

  A `RunReport` now holds `narrowing`: the ref the run was told to observe from,
  and where the recorded execution index stands — the commit it was written at and
  how many files the working tree differs from it by. A run that narrowed nothing
  carries the second half alone, so the coordinate is present whether or not it was
  spent.

  `variance_summary` prints it. Narrowing is an option and stays one; what this
  refuses is the state where an agent works against a suite for weeks without ever
  learning that an index is on disk and that the distance from it is a number. The
  line names the commit and spells out the `variance run --since` that would use
  it, and is omitted when there is no index, no position, or no distance.

  `run` takes the coordinate as `index` and acts on it for nothing else.
  `narrowingFor` resolves `since`, `against` and `index` together, so a caller
  assembling a run reaches one call rather than three.
- 26ae9ed: Distinguish the React component instance that initiated a commit from every
  component whose render body ran because of it.

  The commit tap retains `memoizedUpdaters` as bounded structural component paths,
  and Eyes records those commits in the authored test chronology. The MCP testing
  surface places update initiators inside or outside the component paths a test
  addressed while keeping whole-test source execution separate.

  Export bounded read-only Fiber subtree, parent-chain, component-path, and source
  location helpers for diagnostics that already hold a Fiber.
- a87d008: Hold what a running suite is saying in a process an agent can ask, so a test in
  flight is something to look at rather than something to wait for.

  A suite already knows what nothing outside it can see: which realms answered and
  in what order, which work began and never finished, that a service is plainly
  talking while the test hearing it hears nothing. All of it is spent settling
  waits and then discarded, so nobody can ask it while it is true. A runner's
  timeout reports what a test *wanted* — the last thing the failure knows and the
  first thing the reader already knew.

  `@variance-authority/vantage` is the second reader. A watching process listens,
  the run reports, and the signals live in memory that outlives the test.
  `variance-authority-mcp --watch` is that process for an agent: it prints the one
  line the suite has to be started with, then answers `variance_run_signals` for
  where the run has got to and `variance_test_signals` for everything one
  execution has heard, in order, with the realm that said each and the work that
  started and never ended. Both answer while the test is still running, which is
  the point.

  The address is in the handshake, not only on stderr. A `Served` may carry
  `instructions`, and the watching one does: a set of tools about a run nobody has
  started yet reads as broken, and an agent told the variable after it has started
  the suite has been told one run too late.

  None of it is about visual regression. A test that takes no screenshot reports
  exactly what one that does reports, and a run started without
  `VARIANCE_AUTHORITY_VANTAGE` pays one environment read per worker.

  The medium is the wire the announcements already travel: one participant, `run`,
  and `channelTo` for a participant handed an address rather than sent one.
  `createEventLog` takes `onRecord` and `onRemark`, called at the moment of
  recording rather than at teardown — an answer that arrives when the test
  finishes answers a different question. `varianceWatched` is automatic so a
  listing has no holes.

  Still nothing written down. There is no report directory and no artifact to
  mistake for evidence later; what changes is only how long one execution lasts
  when somebody is watching.
