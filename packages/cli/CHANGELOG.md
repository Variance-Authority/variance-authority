# @variance-authority/cli

## 0.44.0

### Minor Changes

- 8e405a7: `signOff` in the root `variance.config.json` names the bots that may accept a change by ticking the box in the pull request's comment, such as `["acme-reviewer[bot]"]`, so an agent or a CI job can sign off with no person in between. The tick reads it from the default branch, and the accepted change carries the bot's name. Without it, no bot's tick accepts, as before. A tick workflow you copied earlier skips every bot: take `if` and `permissions` from [the page that prints it](https://variance-authority.dev/docs/placement#the-whole-job) again.
- 1cfb015: The pull request comment raises a changed subject as a concern, with its picture,
  when no import path leads to it from the files changed since a ref. It reads the
  walk `variance run --against <ref>` records, and the action has an `against`
  input that asks for it. When the run could not walk the diff, the comment says
  the changes were not checked, and why.

  A subject whose baseline names no component is no longer reported as not
  reached, and `variance run --since` observes it instead of skipping it.
- e7682e0: `variance comment --lost-baselines <text>` prints your text at the top of the comment, for a run that found no baselines although your repository recorded some.

  The action passes it when the base branch's baselines are gone from the Actions cache. The comment then says what the failed check says, including how to record the baselines again, and it has no box: a tick there recorded images that nobody compared with anything, and the check passed. An older CLI writes the comment it wrote before.
- 50eba87: `variance accept --all` accepts the new subjects, and refuses a run that also has
  changed ones, with both counts. Add `--include-changed` to accept the changed and
  ignored subjects too, which replaces their baselines. Accepting says how many
  were new and how many replaced a baseline. The GitHub Action's tick, `accept` and
  `commit-baselines` still accept both; update the action together with the CLI,
  because an older action passes only `--all`.
- 8909a1b: Accepting a picture on a pull request no longer asks you again because another pull request changed the same picture somewhere else. With baselines in the CI cache, an accept now keeps the two pictures you compared, and a later run compares with the newest baseline on `main` and passes only the difference you accepted. It asks again when `main` or your branch changed the picture in that place, or when the picture changed size. Before, the accepted picture stood in for the baseline, so a change that reached `main` after your accept could pass on your pull request unseen. A subject passed this way is reported as `ignored` with `signals.accepted`, which holds the verdict it had (`changed` or `new`), and the run names it. Accepts saved by an earlier version are not read, so tick the box again on a pull request that is open while you upgrade. `observeAgainstBaseline` takes `accepted`, which looks up what a person accepted for a subject. `signals.document` is now optional: a subject with no baseline has no earlier document to compare. `promotionOf` and `whyNotWhole` take a second argument, `'pull-request'`, which answers for an accept a pull request keeps and adds the kind `settled-by-rule`. `@variance-authority/store` no longer exports `layBaselines`.
- f3aca59: An edit to an Angular component's template or stylesheet reaches the component and its tests. The source scan reads the strings in `templateUrl`, `styleUrl` and `styleUrls` of a class decorated with `Component` from `@angular/core` as requests from the component's own file, and one that names no file is listed under `unresolved`. `variance reach` walks from a changed file in a language it does not read when a file it does read names it, such as a template or an imported `.json`, where it left the file out and refused a diff of nothing else. A `/// <depends path=".github/check.yml" />`, whose first folder starts with a dot, is read from its own file and not as a package's name. The source index is written in a new format version, so the first `variance index` after the upgrade scans the whole checkout.
- b9d235f: `variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file to name instead: the first on the way that declares something, loads a module for itself or is named by its package's `sideEffects`, however many re-exports stand before it. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a listed barrel says when its package declares an entry that leads to no source file, when its package's `sideEffects` names it, and when it loads a module for itself. `--from` asks about one barrel or one folder. The answer changes no file.
- edd9a3e: `variance ask describe --subject <id> --element <name>` prints what the baseline and the run each recorded of one element of a changed subject: computed styles, the sheet and selector behind each, the custom properties they used, attributes, role, name and text. An element is named by its component, tag, role, accessible name, text, attribute value or path, and is one row on both sides when it only changed position. `--limit` and `--offset` page through every element. A run now leaves the baseline's record beside the report, so the answer stays the same after the change is accepted. The `variance-authority` skill explains how to read the rows and what they cannot tell. A question a report's answer refuses is now said in one line, without a stack trace.
- 92ca373: `variance coverage --deferrable-imports` lists the imports that only the top level of a file uses, the one that brings in the most code first, with the line of each use.
- ed63390: `variance review --format markdown` says whether the change edited the code that lost cases. Functions no case runs any more, and functions fewer cases run, are named under "in code the change edited" or "in code the change did not edit". Before, code run by fewer cases was counted as changed even when the change touched only documentation. In `review.json`, in `covering --against <record> --format json` and in what `caseMotion` returns, each such region carries `edited`. It is left out, and the comment says it is not known, for a function whose only changed line also opens or closes a function nested in it, as in `xs.map((x) => {`, and for a `review.json` kept by an older version.

  A list of moved functions in `covering`, `coverage` and `review` names the first four and counts the rest, where past four it gave only a count, and it names a method apart from its class.

  `variance grow` marks as changed only the branches of the callback a change is in. Before, it marked those of every callback of the same name in the file. A branch outside every function is marked when the change edited the top level.
- 69a3dd9: `variance comment --edits-file <path>` writes a comment for each edited file that
  `variance run --against <ref>` followed to a changed component: the picture, the
  component, how many subjects changed, and the imports between. A file
  with no picture gets none. It needs `--diff <path>`, the pull request's diff, for the
  lines the comments go on. The action posts them on the pull request's diff, on at
  most three files, and a later run edits them in place.

  The action posts them by default in a job that already sets `against` and
  `image-ref-prefix`, with `comment` on. Each comment opens a review conversation, so
  none is added where GitHub says the base branch requires conversations to be
  resolved before merging. `comment-on-edits: 'false'` turns them off, and `'true'`
  posts them there too and warns about what the job lacks.

  The action no longer overwrites a person's comment that quotes its hidden marker.

  `@variance-authority/report` exports `reachedByEdit`, the components each
  changed file leads to, with their chains.
  `report.reach.directory` holds the run's directory from the top of the repository.
- 07485c4: `variance comment` shows the first three entries of its cause list without expanding anything, each with its file and one picture, and counts the rest. Named causes come first. Where the run named no cause, the line starts with `Changed:` and says which subject changed and where its largest region is. The comment showed one named cause, and the pictures of the others were inside the collapsed section. A subject is still pictured once. A cause whose first subject has no image now shows the picture of another subject it was named in, where it showed none, and a cause is no longer pictured with a subject where it is only the largest region. A label built from the page's own text, such as `a region in main`, is printed as inline code, so the page cannot add markup to the comment. Where subjects of one cause sit in different places, its label, here and in the HTML report, is now the place in a subject the cause was named in.
- 2562109: The index reads Vue and Svelte single-file components. What a `.vue` or `.svelte` file imports in its script blocks, and what its style blocks import, is now in the graph, so `ask uses` lists the component at its own line, `reach` walks through it, and a change to a module it imports selects the tests that load it. The template is not read: a component used only in markup, without an import, is not listed.

### Patch Changes

- a2208d0: `variance run`, `variance report` and `variance_summary` name the change sheet,
  the diff and the before image under each changed subject. A new subject says
  that it has nothing to compare against and that accepting it sets the starting point. The
  agent skill shows the pictures before it asks for an accept.
- b3a129b: On macOS, the first `variance ask symbol`, `ask uses` or `ask search` after the
  source index has left memory answers sooner: the system is asked for the whole
  index at once. On Kibana, 115,177 files on Apple silicon, a cold `ask symbol`
  went from 573 ms to 324 ms. Linux is asked the same way, and was not measured.
  Windows is unchanged.
- acd8ddc: `variance shards --hand <file>` makes the folder of the file. It failed with an internal error when the folder did not exist.
- e8813ca: The skill's CI setup says what to do when a commit with accepted images has no check: GitHub holds the run for a commit pushed with `GITHUB_TOKEN`, and somebody with write access starts it with **Approve workflows to run**. It said no run was created.

  It also no longer says that a run which accepts and commits baselines stays red: the action accepts before it compares, so the run is green when the accepted images render the same way again.
- b664665: A job recorded with `variance job` now runs when a package it read is updated. The files under `node_modules` are not in git, so the record dropped them, and a change to the lockfile alone skipped a job that reads installed packages without opening the lockfile. The record now holds the nearest tracked lockfile for each install the job read, and both where two stand in one folder. It knows the lockfiles of npm, Yarn and pnpm; a Bun lockfile has to be named under `before`. Record the job again to get this.

  `@variance-authority/sense/lock` exports `lockfilesNear(folder, has)`: the lockfiles of the nearest folder, from that one up, where `has` finds any.
- 147a80a: `variance select` keeps a Rust test that takes a function sharing its name with a module, as `tiny::add(1)` or `use tiny::add`, whether the crate's root declares the function beside `pub mod add`, or re-exports it with `pub use add::add` or a `pub use` that ends in `*`. Before, a selection made from imports left the test out when the function changed, or when the file declaring or re-exporting it did. A path that only passes through a module, as `tiny::add::helper()`, is not taken for the function. The source index moves to format version 73, so the next command builds the index again.
- 433506f: A named re-export added to a file, removed from it or pointed at another module, such as `export { Button } from './button'` or `export * as icons from './icons'`, selects the tests that read that name through the file. It used to select every test that loaded the file, which for a package index is most of the suite. When loading the module does something, declare it in the package's `sideEffects`, as for an import. `export * from` and `export {} from` still select every test that loaded the file, and so does any re-export when `variance select` reads a journey file, which goes by changed lines.

  `variance reach`, `variance run` and `variance select --precision symbol` now reach every importer of a changed file that its package's `sideEffects` declares, or that starts or stops loading a declared one. They followed only the exports that moved. `variance reach` brings the source index up to the checkout before it reads it, so on a workstation it no longer needs `variance index` after each edit; in CI the index still has to be published once. With `source.relations` off, `variance run --since` reads the source index when a change adds or removes an import, to see what the import loads, and where it cannot, observes every subject that loaded the file and prints why. `seedPaths` and the taint reader refuse with an error where the native addon is unavailable, as a scan does. The line `select` and `run` print for a file names an import no file graph could follow, and a selection from a journey file says when it charges the changed lines alone.
- ec049b9: `variance select` keeps a Rust test that names a crate only in the body of its own `macro_rules!`, or only by a path with a leading `::`, as `::tiny::add::a(1)` does. An edit to that module left the test out. A leading `::` now starts at the crate even where the file has a module of the same name. Still not read in a macro: a path built from its variables or from `$crate`, and a `use` of a list, as `use tiny::{add::a};`. The source index moves to format version 75, so the next command builds the index again.
- 872c775: `variance ask` finds a `pub` or `pub(crate)` Rust item inside `pub mod … { }`, by its own name or by its module path, and says it is exported. `ask symbol` and `ask uses` said that no file declared it, and `ask search` left it out.

  The list `ask search` headed "without being exported" now holds such an item too, and is headed "outside the file's exports".
- e50cd0d: `variance select` keeps a Rust test that names a changed module or crate by a word of the language, as `tiny::r#gen::a(1)` does. `r#` was read as part of the name, so `mod r#gen;` found no `src/gen.rs`, and the tests that reach that file were left out. `r#gen` and `gen` are now one name in a `mod`, a `use`, an `extern crate`, a path and a macro's arguments, and `variance ask symbol`, `ask uses` and `ask search` take either spelling. A recording made by `variance cargo` names the function `r#gen` as `gen` too, the name `ask` prints, so `covering --function gen` finds it. The source index moves to format version 74, so the next command builds the index again.
- fab729f: The HTML report says what its labels count. Each change reads `1 of 2 subjects can
  be accepted with this change` where it read `1/2`, the three pictures in a row are
  `before · diff · after` instead of `trio`, and `held still`, `held` and
  `joined at one commit` are written out. A run that was not told what changed names
  the option to pass: `variance run --against <ref>`.
- fcc68b7: An updated source index gives the same answers about Rust as a new one when an edit adds or removes a function, a `mod` line or a `pub use` line, and when a crate gets its first root file or a new name, or a `#[path]` target in a new folder is added. Before, a test that names the function by its whole path, as `tiny::add::extra()`, and was indexed before the function existed kept its old answer: `variance select` left the test out, and `ask uses` did not list it. The files whose paths pass through the edited one are resolved again, without being parsed again, and an edit inside a function body resolves nothing else. The source index moves to format version 77, so the next command builds the index again.
- dabefe9: The skill says where a shard that selects gets its starting order: from the plan's reading, with no index of its own.
- a2b1f83: `variance accept --shape` and `variance ask changelog --shape` no longer tell you to accept a subject by name when the run's report already shows that `variance accept <subject>` would refuse it. They give the reason instead: the change did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it. Any other subject the shape does not settle is still offered by name.
- c1bb80b: The `variance-authority` skill tells an agent how to make CI faster: measure the wait from recent pull request runs, match each delay to its cause, then report and stop for your choice. Ask for it with [the prompt on the site](https://variance-authority.dev/docs/agent-faster-ci).
- 527089a: With `share.sourceIndex` on, a directory or HTTP share is sent CI's source index
  compressed: 85 MB instead of 293 MB for Kibana's 115,177 files. Each job or
  checkout that fetches it downloads that much less. A git share is unchanged,
  because git compresses what it stores.
  `carriedSourceIndex` takes `'zstd'` to carry its pieces so. The first publish after
  the upgrade sends the whole index again.

  A checkout on an older release that reads the same index format cannot place a
  compressed index, and keeps its own or reads every file until it is upgraded.
- 375e3ce: The pull request comment no longer says that a changed region outside every component moved because of another change. It counts such regions in a line of their own.
- 39b998a: `variance coverage` counts what a test ran over uncommitted edits, as `variance covering` already does. Before, a region that only such a run entered was counted as never run, and a suite that had run only before a commit was refused as not recorded. `variance review --coverage` counts such runs too.
- aad801c: `variance covering --file` answers a file from the mainline's record in a checkout whose own record holds part of a suite, where it refused the file as never loaded. A record now says it holds part of the suite when its first run, and every run since, left test files out and said so: a shard, a selection that skipped test files, or a file filter under Vitest. A file named to Jest, Playwright, rstest or `node:test` is not said, nor is a run of some of a runner's projects, nor any `variance run` over stories or pages. A file none of those runs loaded is asked of the mainline record this machine holds, which frames the file by its own text and says where each of its tests ran; the test files this checkout ran whole, and those it no longer has, are not named from it, and one it ran only in part still is. A record of the whole suite, or one whose runner did not say what it left out, still refuses the file. The note that opens the answer names the mainline and its commit.
- c863812: `variance distill` no longer says that a line uses an import when the name on it is a parameter or a local variable spelled the same.

  `variance select` no longer runs a test because a parameter or a local variable is spelled like the constant that changed.
- f7c4df4: `variance doctor` says when a suite has run only over uncommitted edits, and that
  a run with the edits committed writes the record a selection reads. It said the
  suite was not recorded yet.
- a157220: When several components caused the change in one subject, the pull-request comment and the report page name each of them, with its file and line. They named only the first, and the comment counted the others as collateral. The comment shows one picture for such a subject, and lists each added or removed element once. When the run named no cause, the largest region has its picture too.
- 0156854: `variance run` writes `diff.png` and `change.png` through `sharp` where `sharp` loads, and through `pngjs` where it does not. Writing the difference image of a 1280×21359 page took 805 ms with `pngjs` and takes 98 ms with `sharp`, and the file is less than half the size. The pixels are the same; the bytes of the two files are not.

  A `PngDecoder` now has `encode` beside `decode`, and `diffImage` writes through the decoder you pass. `changeImages` returns a promise and takes the encoder as its last argument, `pngjs` by default.
- c88ca09: The agent skills ask about a change with `--since origin/main`. With
  `--since main`, a local `main` left behind put other people's merged files in
  the answer as part of your change.
- 4309eff: `variance accept --message-file` and `variance comment --body-file` make the folder of the file when it does not exist. `accept` used to save the baselines and then fail without the message.
- d1a3f40: The `variance-authority` skill says how an agent downloads the HTML report a run
  uploaded: `gh run download` fails on it, because it is not zipped.
- 6cb33e5: The CI setup reference says that the example with images in git is accepted by the box too, and the Playwright README names the format the accepted image is written in.

## 0.43.0

### Minor Changes

- f4b3792: A pull request whose run did not happen now says so. When the run exits `2` or
  crashes, or an earlier step of the action fails, the action writes that no
  verdict was reached and links the job whose log says why, in the same comment
  the next run replaces. A step of your own that fails before the action still
  leaves no comment, because the action never starts. Before, the check was red
  and the pull request said nothing, or still showed an earlier run's pictures.
  `variance comment --did-not-run` prints the text for any other poster.
- 9288b6d: `variance select` in a pull request that merges into another pull request's branch runs the tests its own change needs. The tests that only the pull requests below it reach are left to them and counted. When the base branch is not in the checkout, the output names the branch to fetch and those tests run.

  A later push of any pull request, stacked or not, no longer runs the tests that its first push left to the mainline. A test that a commit of the branch below now calls into your change through still runs.
- edc29c2: After you accept a pull request's changes by ticking the box, its comment says who accepted: ``Accepted by `ana`. A later run found nothing to review.`` The Variance action writes it, and a poster of your own gets the same text from `variance comment --cleared --by <name>`. With a CLI older than the action, the comment is cleared without the name.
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
- a1ad93f: `variance serve` now runs the daemon while an agent is connected to it, and stops it with the connection. `"daemon": false` in the `variance.config.json` at the repository root turns that off. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI, with `--just-answer`, or outside a git checkout. With `false`, only a typed `variance daemon` runs one.

  A daemon no longer makes a deleted cache folder in the checkout again, so deleting a worktree with an agent connected no longer ends in "Directory not empty" while its index is at rest. After you delete the cache folder alone, run `variance index` once and the daemon goes on.

  `variance serve` now starts with no `variance.config.json`, or with one that renders nothing, and then serves the workspace tools alone. It refused both before. A file named with `--config` still has to exist.

  A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.

  A program that starts either server itself can now pass `mainline`, a function that says which branch a question such as `docs_landed` measures from. It is asked at each call, and what it throws is that call's error. `serveWorkspace` also reads a test run over uncommitted edits before it answers what ran, as `variance serve` does.
- 5adc1ff: `variance daemon` keeps the source index current while files change. While it runs, a question from `variance ask` or an MCP server waits until the index covers every change made before it, so an answer right after an edit or a branch switch is right without running `variance index`. It listens to Watchman where Watchman already watches the checkout, and to the operating system's file events otherwise. With no daemon running, questions answer as before.

  An update under a Watchman watch no longer slows down when thousands of files change at once.

  `variance index --wait` exits `2` when it could not write the questions, the dependency lexicon or the code map, which `variance ask` answers from. It printed the reason and exited `0` before. When a run without `--wait` could not write one of them, the next command that reads them now says why and exits `2`.

  `snapshotLine`, which words the line that dates an answer, is now exported by `@variance-authority/sense/source-index` and no longer by `@variance-authority/help`.
- 7bbeb16: `variance doctor` starts with a `config` section: the file it read, or `none`, and each setting that has a default, with the value in force and whether a file set it. In a repository with no config, `doctor` answers instead of exiting 2.
- c9cd59a: `variance init` writes a `variance.config.json` at the repository root that explains its own settings. `daemon` is on, and the settings most projects meet first are comments, each saying what it does. A file that is there already is left unchanged.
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

- ede6e0f: When `tick-to-accept` is on and no workflow on your default branch listens to `issue_comment`, the pull request comment says under the box that ticking it does nothing until one is merged, and links to the workflow to add.
- b5a230c: The HTML report lists the components that changed in each subject, with every changed style property and its values before and after.
- 3e2f383: `variance.config.json` may hold comments and trailing commas, and every command and test runner reads it the same way. A command refuses a file that still does not parse by its path, line and column, and no longer reported as a defect in the tool.
- de143b0: A subject whose region list the run cut short no longer counts as settled by a shape, since `variance accept --shape` refuses it. The HTML report, the pull request comment, `variance ask changes` and `variance adjudicate` leave it out of the count, and offer the command only when the shape settles another subject. The first three say that the run did not record every region there. A `Change` from `clusterChanges` lists such subjects in `cut`, and those where something else moved in `mixed`; `NOT_WHOLE` holds the words for both reasons.
- ed812ee: In the HTML report, the tooltip of a subject's `diag` mark gives the message of each diagnostic. It said `[object Object]`.
- 8c8f02c: The `variance-testing` skill tells an agent what to settle before it edits
  anything for a failing test: what the requirement says should be true, and
  whether the code or the test breaks it. Fixing the wrong one also makes the test
  pass, and leaves the test protecting the mistake.
- c0c4766: The `variance-testing` skill names the command that lists the changed code a failing test's file ran, for a test that passed before the change: `variance covering --since <ref> --cases <test file> --format refs`.
- 4a6d325: The `variance-authority` skill links the path for a team that merges many changes a day: which tests run on the pull request, in the merge queue and on main, and what reverts a break.
- 603f2ec: `variance share --publish` on a git share no longer slows down as the mainline's history grows. The push fetched one tree from the remote for each commit a ref there points at, such as a pull request's; now it fetches none of them.
- 78fb941: When `variance accept` would refuse a change, because it did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it, nothing offers to accept it. The HTML report, the pull request comment, `variance ask changes`, the MCP tool `variance_changes` and `variance adjudicate` print `variance accept --shape` only for a shape that settles a subject `accept` would take, and count only those subjects as settled. The report's list of commands for a subject leaves out `variance accept` where it would refuse. A `Change` from `clusterChanges` lists such subjects in `refused`, and `NOT_WHOLE.refused` holds the words for the reason.
- d53214c: `variance select` keeps a Rust test that calls a crate of the repository by its path, as `tiny::a::a(1)` or `assert_eq!(tiny::a::a(1), 2)`, with no `use` above it. Before, a selection made from imports left that test out when the crate changed, and `variance ask uses` did not list the call. The source index moves to format version 72, so the next command builds the index again.
- a690046: `variance report --format html` prints `variance accept --shape` only for a shape that settles at least one subject. For any other shape it says which subjects can be accepted by name, if any, since the command would refuse them all.
- ecc5a7e: The skill offers the tick box to a project that keeps its images in git: with `tick-to-accept` on, a tick in the pull request's comment commits the accepted images to its branch, and the commit message names who ticked.
- b646026: `variance run --against <ref>` without `--since` needs only `source.dirs` in the config: it reads the file graph itself, and no longer asks for `source.relations: true`. It first brings the source index up to the checkout, so the report no longer misses a component reached through an import newer than the index. When the index cannot be updated, the report gives that reason instead of naming the components an older index reaches, under `--since` too. In CI the index is still a step of the pipeline: with none published, the run names `variance index`.
- a90ec32: Accepting on a pull request that keeps its baselines in the Actions cache no longer hides the baselines `main` saves afterwards: only the subjects you accepted compare against your accept, and every other subject compares against the newest baseline on `main`. Upgrade `Variance-Authority/action` together with the CLI. If your own workflow restores and saves the cache, also restore and save the entry that `variance carry` prints as `accepted-path`, `accepted-key` and `accepted-restore-keys`. Without it, an accept on a pull request is not kept.
- 7d33372: The `variance-testing` skill says how an agent answers a revert opened for a red main branch: what it checks before it merges, how it proves the branch recovered, and when it stops.
- e0124a0: A changed subject names each element that was added or removed, such as `heading "Your profile" removed`, in `variance report`, its HTML page and the pull request comment.
- 97db754: In the HTML report, a changed or new subject whose render has no defect says "0 defects read from this render, with no baseline compared".
- dda4272: The `variance-authority` skill says how a reviewer accepts in each of the two example repositories its CI page links, and that they show a smaller setup than the one to copy.
- da0ed48: A selected run that keeps no test because no recorded test entered the edit to a
  function now names the changed file and the `variance covering --since` command
  that lists the lines no test covers. A comment edit prints neither, and neither
  does a file the record holds no row of, or a change that any recorded test
  entered.
- a6f96aa: A changed region that no component owns is no longer labelled `collateral`. On a page with no components, every change had that label, as if an edit elsewhere had caused it. The report page, `ask describe`, `ask changes`, the changelog and the review app now show such a change with its place, size and shape, and no label.
- c84c345: `variance comment` counts the subjects that logged an `error` diagnostic in its heading, and lists the errors with the first subjects that logged them. Such a subject makes `variance run` exit `1` even when its picture is unchanged.
- d757ae8: `variance comment` with no `--run-url` prints no `variance report` or `variance accept` command. Both read the run's files, which a reviewer on a pull request does not have.
- e0e872f: `variance culprit --records` reads the run's records in a project that declares no suites, so its red run gets a verdict and the action can open the revert. It answered that the run kept no record. Which files in the artifact are records follows from the suites the root config declares at the commit the run tested, and a record made at another commit, such as one a restored cache left there, is no longer read as this run's. The command says on stderr how many it passed over. `variance share --from-queue` passes over a record of a suite the checkout does not declare, where one stopped the publish of every other, and a merge queue run that kept only such records counts as one that kept none, so the pull request's run is asked. It reads the one record of a checkout that declares no suites. `@variance-authority/sense/record-location` exports `isRecordFile`, which says whether a file is where a checkout with those suites keeps a record, `@variance-authority/sense/coverage` exports `recordMadeAt`, the commit a record was made at, and `@variance-authority/sense/suites` exports `suitesIn`, the suites a root config read at any commit declares.
- 5c0432b: The CLI's skill says that `declined:` also answers a change to a file under a directory named in `before`, to a file or an installed package that a `before` file imports (`import type` aside) or names in `/// <depends>`, directly or through others, and to a `package.json` that could change how one of those files loads, and that `widened` under `--format json` holds the reason everything runs. The README of `@variance-authority/sense` says the line names the affected file the suite rests on and the `before` entry that reaches it.
- 910fdd7: A pull request cut from the mainline after its record was made no longer lists code another pull request merged. After `variance carry merge`, `carry restore` prints as `base` the commit where the head left the branch it targets, and the record is still restored from the commit it was made at. A `variance run --since` given that `base` leaves out the tests only the other pull requests' commits reach.
- da280f0: The `variance-testing` skill says how many times to repeat a flaky test after a fix, from how often it failed before.
- 8ad427c: After an edit to an installed package or to a workspace's dependencies, `variance index` keeps the dependencies whose answer came from files and directories that did not change, and resolves the others again. Before, it resolved every dependency of every workspace. On an Apple M4 Max, in Material UI enlarged to 18,429 dependencies, an edit to 44 files took 9 to 14 s where it took 26 to 28 s, 7 to 11 s of it in this step where it was 24 to 26 s; in Material UI itself the step went from 0.7–0.9 s to 0.5–0.7 s of a command of about 2 s. An index built from an empty cache takes longer: about 26 to 31 s on the enlarged checkout, from about 23 s. A package installed or removed changes its `node_modules` directory, so every dependency looked up through that directory is resolved again. A dependency linked to a directory of the checkout, one that was not found, and one that the tsconfig's `paths` or `baseUrl` may answer are still resolved every time. An edit to the project's tsconfig still resolves every dependency again, and so does the first run after upgrading.
- a18df03: Select recorded test suites in Rust for lockfile and manifest changes, carried runs, and distance cuts. Test runners and the shard planner use the same selector as the command. The lockfile API uses the native readers too.
- bd63dec: When a pull request adds a subject and the subjects it already had did not
  change, the heading of the `variance comment` text reads
  "1 subject(s) NEW, no change to review".
- 45a4f08: With `variance daemon` running, test selection can stage large batches of edits faster by packing temporary Git objects together.
- 75ebe0f: `variance report --format html` calls a run `clean` only when the run exits `0`. The page title counts the subjects that logged an `error` diagnostic, and an Errors section gives each message with the subjects that logged it.
- b36d5a9: `variance push` given several shards' reports sends every shard's images: each one is read from beside the report that names it, where all of them were looked for beside the configured report and withheld. `PushOptions` takes `reportDirOf`, a directory for each subject, in place of `reportDir`.
- 65969ee: After an edit, `variance index` updates the questions `variance ask` answers from by reading only the files that changed since the source index was last written whole, and the packages that reach them or that they use. It read the whole repository before. On a generated monorepo of 4,000 packages, that step takes about 0.11 s after a one-file edit, where it took about 0.7 s. When it still reads everything, the `questions:` line says why. The first run after upgrading publishes the questions whole.
- 693d1ab: When `variance culprit` refuses the run of a pull request, it names the command that prints what failed in it, and the `variance-testing` skill has a section that starts from a pull request's red test check.
- 4d67f56: `Variance-Authority/action/revert` says what is left to judge, and no longer that a person has to decide. For a revert it opened, that is whether to merge or close it. For a merge it did not revert, it is what to do about that merge. An agent that answers for your main branch can act on either. The action still merges nothing.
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
- 4c2303f: The `variance-authority` skill sets up visual review in CI: it offers three ways to accept a change, recommends the box in the pull request's comment, and checks that a reviewer can turn a red check green.
- 7d94fab: The HTML report of a run with a changed subject asks whether each change is intended, and says what to do with either answer: accept it, or fix the code and run again. Accepting is left out when `accept` would refuse every changed subject.
- 86f00fc: The skill says that a recording that cannot be read stops the command, and that without one the test files that import a changed file run.
- f462219: The `variance-testing` skill now asks agents to report both total elapsed time and time in the changed code, with a breakdown by step when possible.
- 79465a6: `variance run` over a Storybook that was not built, or whose index has no
  entries, now says what is wrong with the index file and stops there. It used to
  put that message under a sentence that called it a defect in the tool, and
  follow it with a stack trace.

## 0.42.0

### Minor Changes

- d8bdc1a: When a job that tests your main branch fails, `Variance-Authority/action/revert@v1` finds the merge that broke it with `variance culprit` and opens the pull request that reverts it. You decide whether to merge it, and an open revert holds back the next one. Nothing is opened for a flaky test, for tests that depend on their order, for a broken environment, or when the search cannot tell, and the job's summary says which it was. The step is part of the job that fails, so it does not wait for the rest of the run.

  `variance culprit --run` reads a run that is still going, once a job or a step of it has failed, and `--format json` prints its verdicts for a program.
- 30cf669: A build in the Tribunal is named by the title of its commit, and its page links the commit, the pull request and the CI run. `variance push` reads the title from git, and the addresses from the environment of a GitHub Actions job. The pull request comes from the job's event, or from the title GitHub gives a merge. A build pushed from a pull request's own run keeps its id as its name, because its author never wrote the commit checked out there, unless `--commit` names another. A build pushed without these, or before this release, opens as before. Update the deployment to receive them: the wire contract moves to API 12, and the database to schema 26.
- 5d47584: `variance ask uses` and `docs_uses` name the use lines that no recorded case ran. A row ends with `no case ran line 7`, or with `line 7 is a hole` where a case that could have reached the line stopped first, as `variance covering --line` answers for the same line. So do the rows of a member's uses, such as `Port.send`, and of the JavaScript uses of a Rust export. A line that ran, in a case or as its file loaded, carries no mark. Where a line could not be looked up, the answer closes with the reason. A line written since its file was recorded could not be, nor could a line of a file no recording holds. There, and where it marks a line, it also names each recording that did not read.
- 752efc2: The page `variance view` writes names its project in the browser tab and in the heading, as the root `package.json` names it, so a page shared with somebody else, or open beside another repository's, says what it reports. A root manifest with no name leaves both as they were. The cards on Overview are now as far apart down as across.
- 30387ba: `variance view` reports every recorded suite in one page. Overview, the Map's shares and Run evidence count a region once, however many suites entered it, and Overview gives each suite its own share and names a declared suite whose record is missing or damaged. Before, the page held the first declared suite that had a record, and code only another suite entered read as unentered. `--suite <name>` still reports one suite with its whole record, and is where a repository with several recorded suites finds the cases, the regions and the Record section.

### Patch Changes

- 20cb2c1: `variance ask uses` lists the files that import a name through a file which imports it and exports it as its default, `import capitalize from '@mui/utils/capitalize'; export default capitalize;`. Before, the answer ended at that file and did not say that the files importing it were missing. The source index records the statement as it records `export { capitalize as default }`, for a default, a named and a type-only import. `export default` of a namespace import, of a name in parentheses or with a cast, `export =` and `module.exports =` are still not followed. The source index format moves to 71, so the next command builds the index again.
- 90c1138: `variance select` runs the tests that load a file through `import.meta.glob` when that file is edited, added or removed. The source index lists an edge from the call to every file below the directory its pattern names whose name ends as the pattern does, for eager and lazy globs and for arrays of patterns. Before, an edited file was printed as `unseen` and its tests were not selected. A file in that directory that the pattern excludes or does not match can select those tests too. A file in a directory the scan excludes, such as `dist/`, gets no edge. A pattern that is not a relative string literal, or an option that changes what the call loads, is counted among what the file leaves unread, and a file added under it still selects no test. `variance restrictions` does not check the files a glob could load. The source index format moves to 70, so the next command builds the index again.
- 5e4d379: `variance select` runs the tests your own change needs when the record is behind your merge base. Before, it also ran every test the mainline's commits since that record reach, so a pull request that edits one page could run a whole suite. Those tests are left to the mainline, and the output says how many and between which commits. In a file both sides changed, each answers for the parts it changed. The mainline's part counts as yours only where its commits added an import that leads to what you changed, a package you updated included. A change of yours to a `before` file still runs every test, and the mainline's own run leaves nothing out. A merge queue's selection follows the same rule.
- 8ca0e22: Importing a file as text, such as with `?raw`, no longer marks the file as run whole. A test that loaded the text is selected by an edit anywhere in the file, and the tests that ran the file's code keep the functions they ran, where before one such import dropped them from the record. A raw loader under webpack or Rspack is recorded the same way instead of being refused. `variance covering` says of a file with no recorded line that the suite declares it or a module the test file loaded imported it as text, with `held` now `unrecorded` where it was `declared`, and `variance_ran` names a module that holds only a file's text. A page built before an edit and recorded after it now depends on the text it was built from, so the edit selects its tests, where it could skip them. Record again with this release to get the functions back.
- fee92ee: A run under `--shard` that selects with `VARIANCE_AUTHORITY_SINCE` stops before
  its first test when `VARIANCE_AUTHORITY_READING` names no reading. Each shard
  would otherwise read the change for itself, and two reads can differ, so a
  selected test file could run in no shard while the build passed. Write the
  reading once with `variance shards --since <ref> --hand <file>` and set
  `VARIANCE_AUTHORITY_READING` to that file in every shard. This holds under
  Vitest, Jest, Playwright and Rstest, and for a `test:` command with `--shard`
  under the `variance/review` action when the action turns selection on.
- 89151b9: A shard handed the reading `variance shards --hand` wrote stops before any test when the plan read a record and the shard finds none, or the plan read none and the shard finds one. The error names both and says what to run. Such a shard would split the files by count while the others split them by recorded time, and a test file could run in no shard with every shard green. Give every shard the plan's record with `variance carry hand` and `variance carry receive`. Under Vitest, Jest and Playwright, a shard that runs several passes needs `carry receive` even when nothing is recorded yet: without it, a later pass finds the record its first pass wrote, which the plan did not read, and stops.
- 98dc7f0: `variance select` compares each test with the text it last ran over, uncommitted edits included, when a later run has landed at another commit. Before, it compared such a test with the commit it ran at. A test that passed over an edit was left out after the edit was committed and then taken back, although it could fail on the text in the tree, and it was selected again over the committed edit it had already passed on. Where the text a test ran over is not kept in this cache, the file is read as changed whole, the tests that ran it are selected, and a note names the file. Where the record does not say which uncommitted edits a test ran over, the test is still read from its commit, and the note says that an edit taken back since is not seen and names up to three of those tests and counts the rest. Where the shards `variance land` folds ran over different texts of a file, that file is read as changed whole too, and named; before, such shards left every test in the fold with no edits recorded. Two texts that differ but that git writes no hunks for, as when one holds a NUL byte, are no longer read as unchanged, for a test that ran at the record's own commit too.
- 7432bac: `variance select` selects a test that ran over an uncommitted edit once the edit is undone: in a test file, a setup file or a JSON file the code imports, as well as in source. Before, while the checkout stood at the commit the test ran at, an undone edit to a test file, a setup file or a JSON file the code imports selected nothing and was not named. A run now records every file that differed from its commit, and a note names the files whose text the tree no longer holds. An undone edit to a file that no recorded test holds is not named. An edited file that the run did not measure, such as a JSON file, is recorded without its text, and is read as changed whole. A runs record written by an earlier version does not say which of these files were edited: its tests are read as before, and a note names them until they run again.
- 82a3239: The `variance-authority` skill shows how to find what belongs in a suite's `before` when the suite starts a server or another program that its runner does not watch: record that program with `variance job`, print the files it read, and choose the entries from them.
- 290cd4f: `variance covering` answers from the recorded regions alone, for a file, a line, a function or a change. Code between `variance-disable` and `variance-enable` is in no region of its own, so the tests that entered the code around it answer for it, as `select` already runs them. `covering` no longer says such code is left out, and its JSON has no `leftOut`. Before, an edit that joined such a function to the one below it made `covering` say that the tested function was left out. `variance review`, `variance grow --since` and the lines `variance ask uses` marks as unrun read a region the same way, so `review` no longer says that a comment leaves a region out, and its JSON never says `left-out`. `variance grow --file` still names the lines a comment leaves out, and a comment without its other half.

  `variance ask uses` marks a line of an edited file as `covering --line` answers for it. In a function the edit renamed, it says that it is not known whether a case ran the line.

  `variance covering --since` says that a changed region ran only while its module loaded, counts it apart, and names the tests that loaded it, or says that they are not listed or that nothing names them. Before, it said that no case covered the region. `variance grow --since` offers a test for an edited region whose code a comment disables in part, as for any other, beside the lines the comment leaves out. It names no region that stands on disabled lines alone, such as the top of a file a comment disables whole. In `variance grow`'s JSON, `reach` is never `left-out`.

  `variance covering --file <path>`, with `--function <name>` or without, gives a function an edit touched its own lines, and not those of a function written against its first or last line. Before, it could give a branch no case took the lines of the new function, and list the new function's lines under the edited one's cases. A function the edit renamed or deleted is given no lines, and no edited function is given any while the file does not parse or in a language whose functions the reader does not cut, such as Java or Kotlin. `covering --file` lists the lines of a function it cannot place under `unknown`, with why, and under no case, and `--line` and `--function` do the same for such a line and for a part no case ran. A part no case ran keeps its own lines when the edit splits the line it shared with another. A line written against the first or last line of a part that closes on no line of its own, such as the rest of a body after an early return, is in that part. Code an edit carried unchanged from one function into another is not known, whether the file, the function or the line is asked. A function written since the run is no longer listed as code the module ran while loading. When a file holds two functions of the asked name and an edit leaves either without lines, whether the function differs from the one that ran is said to be not known.

  `variance covering --file <path> --format refs` names the lines written since the run, as the other formats do. Before, it left them out.

  `variance coverage`, `variance grow` and `covering`'s comparison with another record read a region as the same one when an edit only wrote a line against its first or last line. Before, they read it as one region deleted and another written.

  `@variance-authority/sense/change` exports `placeRegions` with its answer's type `PlacedRegions`: where a file's recorded regions stand in its text now. A mapped `Placement` holds that text and the hunks that lead to it, as `edit`. `@variance-authority/sense/cases` exports `regionAddresses`, the address a record names each region of a module by. `@variance-authority/sense/execution` exports `NO_LINE`, both ends of a region with no known lines. `@variance-authority/sense/grow-area` no longer exports `leftOutOf`, `meetsLeftOut` or `RecordOfRows`, and its `GrowAsk` takes `leftOut`, the lines a comment leaves out. In `Reach` and `RangeState` there is no `left-out`, and `CoveringRegion` and the options of `coveringChange` have no `leftOut`.
- 2d91e93: The `variance-authority` skill now says that a suite with `"relations": false` still follows a `/// <depends path="…" />` line, to the tests that ran the module holding it. It used to say the line was ignored and send the file to `before`, which runs the whole suite.
- 02d1cc8: A shard handed the plan's reading cuts and places its near and far passes as one,
  as `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE` asks, also when it was not given the
  plan's record by `variance carry receive`. Its siblings split the same files, so
  no selected file is left to a shard that does not run it.
- aad9623: The `variance-testing` skill now asks what a rule is for before you test or model it: which sentence in the user documentation it keeps true, and what it costs those who do not have the problem. Its TLA+ page downloads the checker from a fixed address with a fixed checksum, so a new upstream build no longer breaks the check.
- 972441d: `ask grep --test` and `ask symbol --line` place their files' lines at a recording's commit from one `git diff`, where they started one for each file. `ask orient --budget` asks once for the files around each line and once for its case. Placing lines in 800 files took 9.2 s and takes 0.09 s. Only a few hundred names fit on one command line, so more files take a few diffs. Lines between two edits no longer read as edited under git's `diff.interHunkContext` setting.

  `linesThen` from `@variance-authority/sense/journeys` takes a list of files with their lines, and returns one answer to a file in that order. It took one file.
- 8224cc4: Your git config's `diff.*` settings no longer change which lines `variance` reads as changed, except `diff.<driver>.binary`, under which git prints no lines. Before, `diff.srcPrefix` or `diff.dstPrefix` hid changed files, `diff.interHunkContext` counted unchanged lines between two edits as changed, and `diff.orderFile` naming a missing file made git refuse the diff. `variance review` could also miss a package upgraded between the record and the base under `diff.noprefix`. `review`, `select` and `covering --since` read such diffs, `select` skipped nothing when the order file was missing, and `ask grep` left out the tests beside a line then too. `covering --since` now names an untracked entry git shows no diff of, such as a link to a directory, where it left it out. In `@variance-authority/sense/checkout`, `diffLines` replaces `DIFF_UNDECORATED`, `diffNames` lists the files two commits hold differently, and `newFileDiffs` reads the diffs of untracked files, where `newFileDiff` and `newFileShown` left running git to the caller.
- 41ef1ea: `variance run` no longer stops with an error when the `share` section takes its token from GitHub Actions and the job gets none: the job has no `id-token: write`, the pull request is from a fork, or GitHub does not answer. The share is a miss, as it already is when a token variable is not set: an unsharded `variance run` captures and compares every subject, and `variance share` prints the reason. A sharded test run still stops when GitHub was asked for the token and did not issue it, because the next shard may get one and divide the files differently.
- b068cb8: `variance culprit --records` reads the failures of a run in time that grows with its cases. The time grew with the square of the unfinished test files, so a run that broke thousands of them waited seconds on each record. Reading a record's failures now needs the Sense native addon, and says so where it is not installed.
- e63181c: `variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched, and could miss the function that was edited.

  It takes those lines from the same placement as `variance covering`. Where the change wrote what may be code of a recorded function whose lines the record cannot place, `review` says so beside the file, in every format, with the function's name and why. The same holds for a part of a function, or of a module's top level, that no case ran: neither the comment nor the handover counts that function as reached throughout any more, and the comment no longer says that every changed region has a case when some of the change could not be placed. The handover's summary counts such files instead of saying that no function changed.
- 3923371: A Vitest, Rstest, Jest or `node:test` recording names the Node programs each test file started

  Each start keeps the program and the repository module that made it. A command that
  may run Node without saying on which file, such as `npm test`, is kept with no
  program named. A file that ran only in a page says its programs cannot be watched.
  No selection reads the starts yet.

  `wordsOf` moves from `@variance-authority/help` to `@variance-authority/core/words`,
  beside `lineWordsOf`, which reads a shell line that may hold several commands.

  The frame a failed attempt names is now found in a checkout reached through a link, and
  at a module's top level after an `await`, and leaves out the query a runner loaded the file by.
- da4e991: The `variance-testing` skill shows how to test behaviour with TLA+ in any project: when a model is worth writing, how to take its rules from the documentation instead of the code, a complete example, and how the project's own test runner replays the cases that the checker writes. It names the file to install, how to check it, and what to do without Java.
- 5ed5bb7: The `variance-testing` skill now starts a TLA+ model from promises: short Markdown files that say in plain words what must hold, why, and what a failure looks like. Each law of the model names the promise it keeps, and the failure a promise describes becomes a wrong policy that the model has to reject.

## 0.41.0

### Minor Changes

- dace02d: `variance story --amplifiers` marks a benchmark whose loop is in the test itself. A row that no instrumented function was seen calling, where each size of one test makes more calls and more visits each call, reads `driven by the runner`, and carries `driven` in JSON. It used to carry no mark.
- e1356e4: `Variance-Authority/action/review` selects the test files a pull request needs
  when `test` runs a wrapped suite with a restored recording. The job log prints
  how many files it kept. Mainline pushes run the full suite by default. Pull
  requests run the full suite by default when selection has no recording to read.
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
- 77f3e95: `variance covering --file` names the Record gap for lines added since the recording alongside the ranges it can place in the edited file.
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
- cf432c4: An edit's lines are placed by one reading of its hunks, in the native addon. `review`, `covering`, `grow` and `variance unmerged` had a second one in JavaScript, which read every hunk again for every region. Pairing the regions of a changed file with its record, naming the regions a change lands in, and naming the changed lines no region holds now take time in proportion to the file and the edit; finding the lines two changes share reads fewer of them. Pairing 20,000 regions of one name took 4.6 s and takes 0.04 s.

  A record holding a region that ends above its start is refused where it is read. No recorder writes one, and readers disagreed on which lines it held.
- b5e0e5c: When a checkout moves to a newer mainline record, a test file you ran only in
  part keeps your rows for the tests you ran and takes the mainline's for the
  others, with the mainline's date. A file that an earlier run of yours finished,
  and that still counts, stays yours whole. The move used to drop the others, so
  `covering` no longer named a test that the mainline had recorded and your run
  had left out.
- 6b1037a: `variance proves` judges a break only by a test that ran the broken region in the text of that break's own run. Runs of one command go at once, so a test could ask a server or read a build that another run made, and the kept verdict was about the wrong break. A break that none of its tests judged goes once more, alone. A pass that never entered the region reads `not judged`, no longer `not reached`: another server may have answered it. Where a server was up before the ask, each row says that nothing was judged and the next ask tries again. A test that stops with nothing broken while runs go at once is asked once more alone before it is left out.
- c05e569: Queue shard placement checks the planner's record

  A shard stops before placing tests when it cannot read the record the planner used.
  When both the planner and shard read no record, the shard places by file count.
- 1ef4d0e: `variance run --flakes` and the programmatic `run()` report a configuration error when `alone.limit: 0` disables the second reading, before collection or history recording.
- e8c4bef: At the recorded suite's gate, `variance select` keeps a group's tests eligible when its install moved and the source index could not be refreshed to trace the change.
- 41ed6bd: An import from `@variance-authority/sense` loads only what answers its question. The two entries that exported nearly the whole package, `@variance-authority/sense` and `@variance-authority/sense/test-selection`, are gone, and each name they held is exported by the entry for the question it answers: `updateSourceIndex` by `sense/published`, `selectTestFiles` by `sense/selection`, `testCoverageFile` by `sense/record-location`. The Entrypoints table of the package's README lists every entry with its question.

  To upgrade, change the path of each import from the two removed entries. Both exported a function named `recordedCases`, and they are two functions: the one from `@variance-authority/sense` is in `sense/orient`, the one from `sense/test-selection` in `sense/cases`. Two names are gone. `journeysApart(file, options)` is `journeyDivergences(await readTestCoverage(file), options)`, both from `sense/coverage`. `defaultInclude`, the rule for which files a run instruments when no `include` is given, is internal. No other function changed its name or its signature.

  Two entries that stay also gave names away. `saidAcross`, `preconditionText` and the types `CasePrecondition` and `Said` moved from `sense/journal` to `sense/case-said`, and the types `InstrumentMode` and `ModuleId` to `sense/instrument`. `parseStackFrames` and `isVendorPath` moved from `@variance-authority/core/attribute` to `@variance-authority/core/format`, beside the type they return.
- e7dd7e6: `variance covering --since <ref> --cases` finds the commits that changed each file in one read of the history, instead of searching every commit once per changed file. `@variance-authority/sense/checkout` exports that read as `commitsTouching`. `firstParentChanges`, `firstParentChangesBetween` and `recentFixes` now read the log through the native addon, and throw when it did not load.
- c8d9d38: The `variance-authority` skill's description names the questions it answers,
  "where is the code that does this" among them, so an agent opens it for them
  more often.
- 3d867a5: The `variance-authority` skill costs an agent less than 5,000 tokens to open,
  where it cost about 8,700. What each command reads, its exit codes and the
  cache's location are in `references/commands.md`, which the skill links.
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
- 4b5a45d: A sharded run combines when every test of one shard was skipped before it started. That shard's record now holds a case index with no case in it, so `variance share` and `variance journeys` fold it with the shards that kept cases, and the combined record names its files in the run. It used to be refused as a shard that kept no cases. A shard whose tests ran and kept no cases is still refused.
- 3da61bb: `variance story --amplifiers` uses recorded returns to keep recursive calls with the function that made them. It compares runs with repeated calls when they are available and leaves per-run figures absent when overlapping calls prevent measurement. Stories with recorded returns are larger and use a new format version. The reader still accepts earlier stories.
- 5622426: Flakiness rates and recency use sweeps with a recorded outcome for the requested subject. Earlier runs with unknown scope can still contribute occurrence counts.

  Upgrade the history service before recording scoped sweeps. For Tribunal on D1, apply migration `0023_sweep-examination-scope.sql` before deploying the Worker. Older services can acknowledge writes without preserving the scope.
- 26229b4: The "Values" section of `variance grow --function` no longer asks for `undefined` or `null` of a value the source never makes one: the result of `Object.keys`, a local that only ever holds an object literal. For `Object.getPrototypeOf(o)` it asks for `null` and not `undefined`. Before, it could ask for both of any value a guard tests. Where the file leaves it open, or a story noted the class, both are still asked for.
- 6b1952e: `variance grow` lists an input no case gave a local once, at its first place in the section's order, instead of again at each guard that reads the local. Where a case handed `undefined` and every guard the section reads of the value sends `null` the same way, it no longer lists `null`, nor `undefined` where a case handed `null`.

## 0.40.2

### Patch Changes

- a25a9bb: `story --growth` no longer marks a linear loop as a round whose time grows while its visits stay flat when one stretch of its largest run was stalled, as a preemption or a collection on a loaded machine stalls it. A round's time is now the median pace over the loop's stretches. Before, it was the loop's whole span averaged over its rounds.

## 0.40.1

### Patch Changes

- 4673c59: Include the Record gap when `variance covering --function` has no execution recording. The refusal identifies the requested function and the step that can provide evidence.

## 0.40.0

### Minor Changes

- 4c4b610: `// variance-disable` and `// variance-enable` around statements leave them out of the recording, so a loop that runs for every character costs what it costs unrecorded: 1.5 ns a character against 5.7 ns recorded and about 420 ns in a story. Above a file's first statement, `variance-disable` leaves out the whole file. A change inside still selects every test that entered the code around, or every test that loaded the file when the lines stand at its top level, and `variance covering` and `variance grow` name the lines as left out; `variance grow` over a folder and `variance view` give a left-out function no grade. A function made between the comments by one test and called by another, which `isolate: false` allows, is not charged to the second. A comment that has no partner, or stands inside a statement, leaves nothing out, and both commands say why.
- 4d4ef5c: `story --growth` lists a round whose time grows while its visits stay flat

  A test's story now reads the clock every 256 visits and at each test's start and end. `variance story --growth` uses those readings to list a loop's round that takes longer the more rounds run while its visits a round stay flat: cost where no probe is, such as an object spread or a builtin. A family's first run in its process is left out, since the engine had not compiled its code yet.
- add2a83: `variance index --fast-index` writes the source index and stops, without the code map, the journeys, the dependency lexicon and the questions. Use it in a job that only selects or orders tests, where `variance index` in CI waits for all of them. Every other command that reads the source, such as `variance ask`, `layers`, `restrictions` and `view`, still needs a plain `variance index`.

  `variance layers`, and `variance restrictions` with a `maxLayer` rule, exit `2` and name `variance index` when the code map is older than the source index. They used to answer from the older map without saying so. The same holds for a base given to `variance layers --against`: copy its `.map.head` beside the `.map`.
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
- 9f16cf3: Scoped grow compares kept breaks across declared suite kinds

  Each break reports its proof witnesses, distinct noticing test files and
  missing judgments. Earlier verdicts still count toward unlayered strength.
- 3daea21: Show critical scopes first in `grow --target`. Flexible scopes keep their grades
  and stay out of below-target results. The code map excludes tests and grades
  test support only where `grow.support` opts it in.
- a720876: `variance grow --entered-by` counts the recorded functions a test or journey entered whose current asked breaks are held, have a gap, or are unknown. A displayed gap names the suites and test files that entered the function.
- c0480d6: `variance grow --function` names the nearest recorded test file that handed a parameter class. When a nearer file covered its guard line and only farther files handed that class, the Values section names the nearer file and guard line.
- fdd48be: `variance hook` gives a coding agent the skeleton of a large source file in place of its text: each declaration with its line range, its signature, what stands inside it and what it uses. The agent's host calls it after a tool call. The same read asked again is left alone, so the agent gets what its host gives: the text, or a note that the file is unchanged, when a range of every line gives it. It is off until you add it to your agent's settings, and it writes one line per call it can read to a log in the cache.

  `@variance-authority/package/outline` exports `outlineOf`, which reads one file into those parts. `@variance-authority/sense/cache-root` also exports `primaryCacheRoot` and `repositoryRoot`. `@variance-authority/sense/read` exports `dialectOf`, and `@variance-authority/package` now reads JSX in a `.js` file.
- 6d3a62e: `variance layers --move <path>... --to <package>` says what moving files to another package would do before you edit anything: which package imports appear and go, which cycles of packages it closes or opens, and which layers and tiers move. A path is a file or a folder. `@variance-authority/sense` answers the same as `layersMoving()`.
- 55cc4b9: `variance layers` names the packages that import each other in a cycle. With `--against <index>` it names first each cycle the change closed or opened, and the imports added or removed between its packages. JSON carries them as `cycles`. `packageCycles` and `cycleMoves` in `@variance-authority/sense` give the same readings, and `cyclesOf` in `@variance-authority/core/relate` names the cycles of any graph of relations.
- bd1cff0: `variance layers` names the files that import each other in a cycle, after the packages, and says when only an `import()` or only type imports close it. `--package` keeps the cycles that hold a file of the listed packages, and `--format json` carries them as `fileCycles`. `@variance-authority/sense` answers the same as `fileCycles()`.
- 605cc5e: `variance layers --without <importer>:<imported>` says what removing an import would do before you edit anything: which cycles of packages and files it opens, which layers and tiers move, and how many files the importing package stops loading. Each end is a package or a file, and the flag repeats. It reads the imports alone and says it has checked nothing about behaviour. `@variance-authority/sense` answers the same as `layersWithout()`.
- dbb7719: Run `variance view live` to switch starting paths and choose lenses on the Map page. Name paths you revisit in `view.lenses` in the root `variance.config.json`. Choose **Workspace** to start from declared members and follow their imports anywhere in the checkout.
- b908659: The Map of `variance view` colours by the grade of functions. Each package, folder and area is split in the proportions of the counts `variance grow --file` gives it, over every suite recorded on the machine, and a package with nothing recorded is drawn hollow. A grade from F to C is what tests entered, not what they check.
- 02476f0: Open the Map from a file or directory with `variance view --from <path>`. The Map follows indexed file imports at every distance, draws the cross-package imports those files make, and says how many reached files have incomplete import data. Package layers follow the imports shown, and the Starting packages table lists the owners of the starting files from the highest layer down. A dashed line and a Type only label mark crossings made exclusively through type imports.

  The source index now resolves package imports inside workspaces that declare their own members.
- e9f2417: The Map of `variance view` colours by how often each package changes: the commits on the mainline that changed its source in the last two weeks, or in the window `--since` sets. A list under the picture, and each package's page, put those commits beside the packages that stand on it and the share of it its own tests entered. The page names the window, and says so where a shallow clone may cut it. `packageChanges` in `@variance-authority/help/tools` gives the counts.
- 5023bd8: A Tribunal draws the project's code map at `/map`, with its commit and the time of that commit. The mainline's CI publishes the map beside its record, to an `http` share: run `variance index` before `variance share --publish`. The page opens on the mainline whose build published last, whatever its name. A branch's build does not replace it. `variance view` draws with the same code, which is now `@variance-authority/report/map`.
- 8465c12: The Map of `variance view` colours each package by what its own tests entered, over every recorded suite, and marks each import that leads from a package to one its own tests cover less. The page lists those imports, the widest gap first, and a package names the less-tested packages it imports and the better-tested ones that import it. `variance coverage --packages` counts faster: it looks up the package of each test once.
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

- a99da4d: A finite local budget runs every test file the change added or edited, whatever its time and whether the runner collected first, and spends their recorded time before it admits more tests.
- 317957a: `variance story --growth` charges the work of a callback written inside a function to that function's call when the function called another one first and visits nothing of its own afterwards, as `const lines = sourceLines(); return lines.map(…)` does; it charged that call nothing. `--amplifiers` reads the function called first as that function's callee, not the runner's. A callback stored and run after its function's caller went on, or after the function was called again, is still charged to no earlier call.
- dafb06f: `landCases` lands one record, the one `combineRecords` folds a run's shards into, instead of a list of shard records laid one after another. Each shard laid that way re-read and re-wrote every case the shards before it had laid, so landing 256 shards cost about 5.5 s where folding them first and landing once costs about 0.1 s. `variance land` already folded first, so its records do not change.
- bd0d887: `variance story` answers a case of any length. A route of 200,000 steps used to stop with `RangeError: Maximum call stack size exceeded`. Now the native addon reads the route, folds it, draws it, picks the level that fits, and writes the text or JSON. The same addon writes what `ran` prints for a told execution and what `variance grow --values` reads from a story. JavaScript only gets back the finished answer, never the route. Every answer is byte for byte what it was before. `@variance-authority/sense/story` no longer exports the route reader or its pieces: `readRoute`, `drawRoute`, `drawToldRoute`, `foldSteps`, `numbered`, `drawings`, `pick`, the text helpers, `toldSpan`, `pageChanges` and `readRepeats`. Use `answerStory`, `toldExecution` and `readHanded` instead.
- df75ffd: `ask uses --name` and `ask symbol --name` on a Rust item that `#[napi]` or `#[wasm_bindgen]` exports to JavaScript now name the export as JavaScript reads it and say that its JavaScript callers are not counted, where they used to say that nothing in the workspace imports it. The source index records the export on each declaration, as `jsExport` in `SourceSymbol`, so the first `variance index` after the upgrade builds a new one.
- 8035f9e: The cases a change moved, which `review`, `covering --since --against` and `covering --cases last` report, are now compared in the addon, and only the modules that can have moved are read into JavaScript. Comparing a record with itself, as an unchanged base is: 4,000 modules sharing their case sets take 51–98 ms instead of 19.4–20.3 s, and keep 2 MB of heap instead of 43 MB; 20,000 modules with 16 million crossings take 0.65–0.77 s instead of 8.3–9.2 s, keep 38 MB instead of 1,708 MB, and peak at 450 MB instead of 2.2–2.3 GB; and 40,000 modules with 64 million crossings, which ran out of heap after 21.5 s, take 2.2–2.5 s and keep 77 MB.

  `covering --since <ref> --cases last` no longer reports the regions of a changed file that the change's lines did not reach as lost or hidden, nor every module the change did not touch as unread: it compared the before layer with the part of the record those lines reach, not with the record.
- 4956bfb: Cases a run landed without measuring coverage survive a newer mainline record

  A shard or a local run that measured no coverage still lands its case results. The checkout's ledger now names those cases as its own, at the commit they ran at, apart from the row of their file. When a newer mainline record arrives, those cases stay over the new record's row of the file, by the same ancestry rule as measured rows. Before, the new record's cases replaced them. Moving onto a new record also asks Git about each pair of commits once.
- a438765: `variance coverage` with `--from`, or with entry points declared, reads a record and its base through the addon's projection of the modules in scope rather than decoding every crossing. Reading a generated record of 100,000 cases and 16 million crossings, and the same file again as its base, scoped to every 100th module, holds 54 MB of heap after collection rather than 1.7 GB, and takes about 0.27 s rather than 2 to 3 s; the figures are of those two reads alone, not of the whole command.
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
- 0fd0971: Run only tests admitted by a finite local budget, even when none fit, including when a shard reads a saved selection.
- a50e084: Merge queue shards use the admission set their planner priced when local Git reads differ.

  The testing skill shows how to derive executable test plans from recorded stories and check their witnesses against real code in CI.
- 4f58e6c: `ask grep`, past 20 matching lines and with no `--limit` or `--offset` said, lists every matching line of the files its start point names where those are 20 or fewer, and never fewer than the first 10, before the rows that say where all of them are. Its heading names how many it lists. An upgrader has nothing to do.
- 4a82a86: `variance grow` leaves a recorded file that git ignores out of every grade, and says how many it left out, or that git did not answer. A package whose built files a run had loaded was graded by them too, so one or two files under `dist/` could make a well-tested package read F.
- e56f9dd: `variance layers --against` names the package whose import opened or closed a cycle when that package kept its own layer. Before, it named another package of the cycle as the cause and gave no reason. Each package in `held` now has `carried`, the packages that moved because of it.
- d436a96: A run says in its report whether its baseline store held nothing, as
  `emptyStore`, and `variance comment` heads a run where every subject is `new`
  "nothing was compared" instead of "nothing to review". On a pull request into
  the default branch, `Variance-Authority/action` now fails when that branch kept
  its baselines in the Actions cache and the cache no longer has them, and says how
  to record them again. It passed before, as if every subject were new. The pull
  request that adds variance to a project still passes. With an older CLI the
  action warns instead of failing.
- 7b5fb42: The `variance-authority` skill says how to go from work a story counted to a
  change shown to be faster: where to look, how to profile it, and how to compare
  two builds beside a control.
- de9e70e: The `variance-testing` skill uses recorded cases to choose where to test a gap,
  fill a plan cell, or close a surviving break. It names the nearest case that
  can check the outcome and verifies the new check before relaxing an outer
  assertion.
- 9c7b6e0: `variance carry take` preserves test observations from a previous pull request push when main publishes a newer record in between and the checkout holds both histories. Selection compares each retained test with the commit it ran at. After moving onto the newer mainline record, `take` reports how many test files kept their observations and why the others use the mainline record.

  Later reads can retain verified divergent observations through another milestone update. Folding shards records which tests the push measured, including partial runs.
- 1dcafdb: A tested merge queue reading carries the planner's final selection and refuses a different checkout, suite, base or tested commit. Use full commit IDs when planning and consuming a tested handoff. Regenerate earlier tested handoffs with the updated planner.
- 27b83f2: `variance review` reads only the base's case columns to compare cases, takes this commit's cases from the projection it already reads, and reads what every bumped package reaches in one projection. Only the motion step still decodes whole indexes. On a generated record of 64 million crossings, reading the record and its base for the case comparison no longer runs out of the default heap.
- 56e7f67: `variance review` of a change to many files answers sooner with the same
  answer: it reads the record and the files' texts at the base once for all of
  them, where it read both again for each file. A review of 130 changed files of
  this repository went from 13.4 s to 5.6 s.

  `distancesToSources` answers `distanceToSource` for several places from one
  reading of the record.
- fc541f6: The skill's page on work that outgrows its input links the solved-case inventory on GitHub, since the package does not ship it.
- a51ef74: The skill's reference on work that outgrows its input covers Rust stories, names a process, git call or fetch per item as a cost no detector marks, asks on the sizes ordinary runs gave before scaling a test, and lists what a change must never add at scale.
- abcd09d: The skill's new reference, "work that outgrows its input", says how to find work that grows faster than its input with `variance story --growth`, `--amplifiers` and `--repeats`, what each one misses, and how to confirm a mark by the slope of its visits at doubling sizes and by timing at sizes large enough. It also lists thirteen classes of false mark, each with the case that shows it where the inventory holds one, how to recognise each, and the fixes that worked.
- 6f4344a: The variance-testing skill shows how to check a contract law on the input classes `variance grow` names, in each recorded arranged state.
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
- fa1dfd9: Scanning source files no longer fails with `RangeError: Maximum call stack size exceeded` on a directory tree holding more than about 125 thousand source files.
- 8ad083a: The Windows addon and CLI compile again

  Windows now asks Git which attribute files and settings it reads before it reuses a code map. A native build without the language grammars compiles again too.

## 0.39.0

### Minor Changes

- eb9833a: Under `VARIANCE_AUTHORITY_BUDGET` with no `VARIANCE_AUTHORITY_AT_DISTANCE` asked, a selection runs each changed file's own tests, then the tests that enter the changed regions the own tests left, the one entering the most of what is left first, on a tie one in the changed file's package first, then the nearest and the shortest, as many as fit. A file whose own tests entered every changed region stops at them; a file with no own test reaches its nearest tests, however many imports away. A test within two imports that the record never saw whole runs after them while the budget lasts, since what it enters is unknown. Before, it ran only the own tests, so an edit to a file with none ran nothing. A note counts the changed regions the own tests entered, those the other tests add, and those the budget left unentered. Classic coverage guides the order; it says a test ran the code, not that it checks it. An asked distance keeps the order by hops.
- 32627e5: A value a guard tests that no parameter holds is noted where the guard reads it, not where it was declared. `variance grow --function` lists a call tested with no local between, `read() ?? fallback`, as `read()` with what it returned, and a local written again, as a loop writes it, by its name with what it held at the guard, once for each place a guard reads it. A member read of such a local, `base.x`, is a guard of it, which throws on `undefined` and `null`, unless another guard already tests it. A story's `returned` note names the guard's site by line and column, `returned base@4:10=ref1 Object`, and says each value once a case, an object by its kind, so a guard in a loop says what reached it, not every pass. `variance story --compare` leaves such a note out where it stands in a file the comparison leaves out, since the other text has no site to meet it at. Only a local the function declares itself is noted, never a global or an outer function's binding. A call only a bare condition tests, `if (has(v))` or `!has(v)`, is not noted, and in a compiler's output only a subject the authored code's own guard reads passes through.
- eaf18c3: `variance ask uses --name <Type> --consumer <file>` lists the lines of a Java consumer that use the imported type: a field, a parameter, a local, a `catch`, a `for` or a resource variable written as the type, a cast to it, a `new` of it, a static use through its name, the `extends` or `implements` line, and each call, method reference or field read through such a value. A member answer such as `ask uses --name Ledger.post` lists the Java lines that call the member through a value written as its type, and each method neither static nor private of a class that `extends` or `implements` the type as an `implement`. A Kotlin or other importer whose use lines are not read is named as unread. A value declared `var` or as an array, a generic's type argument, a dotted type name and a nested type are not read. A JavaScript or TypeScript `--consumer` answer, and the `used on line` of an importer's row, also list the lines that use a member of the binding through a value written as its type, and the methods of a class that implements it which override a member the declaration declares. The first run after the upgrade reads the workspace again.
- 8e18bd7: The index reads the members of a Java class, interface, enum, record or annotation — its methods, constructors, fields, enum constants, record components and annotation elements — with their container, declared line and `/** */` doc. `ask symbol` finds them by name, `ask search` by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. `ask search --format json`'s `membersUnread` spells what was not read as its sentence does, such as `Rust files` or `Java local and anonymous classes`, rather than a language's name. An index written before this release is read again, as the stored records and the source index format both change.
- cee2046: The index reads a Java type nested in another — a static nested class, an inner class, an enum, a record or an interface inside a type — as a member of the type that holds it, and its own methods, constructors, fields and constants as members of it, named as Java writes it: `Limits.PagedReadLimits.MAX_PAGE`. `ask symbol` and `ask search` find them by name and by their docs, and `ask orient --files <file>:<line>` packs the method of a nested class holding the line rather than the class around it. The members of a local or an anonymous class are not read, and the answers that could miss one name them. An index written before this release is read again, as the stored records and the source index format both change.
- f441850: `variance grow --function` lists the moves between a React component's states: each move one mounted component made from a render to its next, with the cases that made it, and each move between two of its states that no case made, up to `--limit`. With `@variance-authority/react/story` in the setup files, a story's `handed` line for a function component opens with its instance and render, such as `handed #3.2 loading=false`. Where no call says its instance, or a case may have made a move in what its story does not show, the answer says it is unread. `--format json` keeps them in `states.moves`.
- e370610: In Tribunal you can write a note on any picture the deployment keeps: a build's before or after, or the picture the catalog shows. A note that asks for nothing is saved as *noted*, a fourth state of a concern, and can be opened later. `/notes` lists the project's notes and finds them by word and state. Each says which picture it was written on and whether that is still kept. One on a build's picture still says the commit and branch after the build is swept. `variance ask concerns` and `variance_concerns` read the new state. Run the new database migration when you deploy.
- 3f28db7: `variance story --compare <a>,<b>` with no `--name` compares every case that has a reading under each label. It counts the cases that part, the cases nothing separates and the cases it cannot tell, with the reason, and lists cases whose first difference is the same once, with how many threw. A comparison of one case now says it cannot tell, rather than that nothing separates the sides, when a file was left out or a story is incomplete. An object reached through a property or an index no longer separates two readings by the number its run gave it.
- 5097e86: Tribunal has a catalog at `/catalog`: every subject of the project, changed or not, with its latest picture, filed under its Storybook title, its route's path or its test's directories. It is searched by id, title, name, address, file and component, and `GET /review/catalog` answers the same list. `variance run` now puts each subject's `origin` in the report. Run the new database migration when you deploy; a subject pushed before it is listed under "No known origin", and is not found by its components, until it is pushed again.

  A subject read at several `widths` that no file declares no longer gets its own id as `declaredIn`. A `baselines.path` with `{dir}` or `{file}` now refuses it, as it already did without `widths`. Its widths still go to one shard.
- 58e7da7: `variance covering --file <test file>` still refuses a test file, and now says what its cases entered: how many modules, in which packages, how many cases entered one module and how many entered more than one package, carried as `entered` under `--format json`. No kind of test is inferred from them; whether a case opened a page or started another process is not read, and the refusal says so, as it says why when a record's facts cannot be read. A suite declared `unit` keeps that kind, and a test file of it whose cases entered more than one package is named beside it, as `disagrees` under `--format json`. `testFileEntered` in `@variance-authority/sense` reads the same facts from a recording.
- be22fb9: `variance ask concurrent` and the `docs_concurrent` tool name every other worktree of the checkout and every open pull request `gh` lists whose change shares something with this checkout's: the lines both changed or changed next to each other, in the numbers of this change's merge base with the mainline the share selects (the remote's head branch without one, and always for the tool), and the other files both changed. A change that is both a worktree and a pull request is named once with both places when both share the same, and each with what it shares when they differ, the changes that share nothing are counted, and without `gh` the worktrees still answer. It writes nothing and reads no pull request's title or body.
- 3df9114: `variance ask grep` and the `docs_grep` tool match a name no line holds as written again folded: a line's ASCII letters and digits alone, case aside, so `loaduser` reaches `LoadUser`, `load_user_by_id` and `LOAD-USER`, and a word of five letters or more one letter off — a letter changed, dropped or added, or two neighbours swapped — so it reaches `loadUsr` too. The name is read as written in the start point and every folder around it before any of them is read folded, under a page or several start points too, so an answer with a line written exactly anywhere on that walk is unchanged. A loose answer says how many lines match folded, how many only one letter off, and that none matches as written; a pattern is answered as before. `variance index` keeps, beside its parses and pruned with them, a signature of the three-letter runs of each file it parses, by git blob, and over a few thousand files `ask grep` leaves unread each file git's index records unchanged whose signature cannot hold a name, asked as written or folded. On Unix, where a Watchman server already watches the checkout and has caught up, `variance index` also signs every file in the index that Watchman lists and prints a `grep index:` line, and a query skips a file the watch reports unchanged whose signature cannot hold the name. The source index's format version moves, so the first `variance index` after upgrading rebuilds it once, reading and signing every file it reaches; after that, a parse a cache keeps with no signature beside it is read again rather than taken, and signed when the checkout reads the blob's own bytes; a parse another checkout keeps unsigned, where this one's bytes differ from the blob's, is read again on each update until a checkout that reads the blob as it is signs it. A `docs_intersection` operand that is a `docs_grep` question holds the lines its answer prints from the area asked, folded ones too.
- aca814d: `variance ask landed` and the `docs_landed` tool say what landed on an area — some files or folders, or the lines of one file — over a window, two weeks unless `--after` names a date or `1d`, `1w`, `1m`: the mainline's first-parent commits that touched it, the runs of lines more than one of them changed, carried into the numbers the checkout holds them in, and the exported names those lines declare. The answer names the window, the mainline and the commit it stood at, and says complete, or partial when a file was moved in during the window, the checkout does not hold a commit of the window, the clone is shallow, or a later commit rewrote lines beside a commit's own in one hunk, which git does not pair line by line, so the commit keeps the rewritten lines whole, or git reads a file a commit wrote as binary, as the commit wrote it or as the checkout holds it, or lines a commit deleted stood where a later commit changed the lines around them. Asked about lines, a commit that only deleted lines is listed when they stood inside the asked lines or at their edge. `variance ask landed` also joins the record `covering --since` reads, suite by suite, as a projection: of the lines the window's commits wrote, the recorded regions some case reached, with the first cases by name, those none did and those not known to be reached, read as `covering` reads reach, and the regions written in commits the record's commit does not hold. `landedChanges` in `@variance-authority/sense` is the reading, its `unpaired` names the commits so credited and `removals` where each commit's deleted lines stood, `binary` the commits whose file git reads as binary, `unheldBy` names the window's commits a ref does not hold, `changeReadOf` reads a `-U0` diff into its lines and hunks, `writtenOf` keeps the part of such a change that wrote lines, and `firstParentChanges` now takes paths to limit the log to, and reads its date as a filter over the whole first-parent line, which takes git 2.37, so a commit dated before the window no longer hides an ancestor inside it; `ask containment` reads it the same way, and reads `--after` as `landed` does, a date or a span back from today such as `1w`, where it took a date alone. `--files` takes a path from the file system's root or through `..` as the file the checkout spells, and refuses one outside the checkout. The mainline is one selection for every surface: `variance ask landed` and `ask concurrent`, and the `docs_landed` and `docs_concurrent` tools `variance serve` mounts, measure from the line the share selects, else the remote's head branch, and refuse with the same sentence when none is selected. A tool reads it, the tracking ref and the remote it tracks, from the new `mainline` of `ToolInvocation` in `@variance-authority/mcp`; `@variance-authority/help` no longer defaults it, so its own server and binary refuse both questions and name `variance`, `concurrentOf` takes the mainline it measures from with no default, and `MAINLINE` is gone. `spanOf` in `@variance-authority/core/span` reads a span such as `14d`, `2w` or `1m`, once for `view --since` and `--after`.
- 680212a: `variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab through `glab`, as they read open pull requests on GitHub through `gh`. Only the remote the mainline tracks is read — `share.remote`, else `origin` — through the CLI that owns its host: `gh` when it stores a token for that host, or the host is its own and it holds a token there; else `glab` when it names the host as its own or stores a token for that host itself. A token is never sent to a host it was not meant for: on a CLI's own host its environment's token is sent, as the CLI prefers; on any other host the CLI sends the login it stores there, not a token the environment holds for another host. `GH_REPO` no longer changes the repository read. No token is stored and no setting is added; a merge request is read by its number, branches, head and paths, never its title or description.

  The answer says what it did not read, and why: a CLI that failed, with the first line it wrote, or that timed out; a host no CLI here reads, with each CLI's reason; a remote this clone does not have, or whose URL names no host. A mainline remote on this machine has no open proposals to read. A merge request GitLab gives no head for is compared by its files, and says so.

  `@variance-authority/help` exports `remoteOf`, the host and project path of a remote URL as git reads it; `variance review` links into a GitHub repository by it, so an `ssh://` remote that names port 22 is linked too.
- 71553ac: `variance ask concurrent --files <path>[:<first>-<last>],...` and the `files` input of `docs_concurrent` ask before an edit: the files and lines you plan to change replace this checkout's diff, and the answer names each other worktree and open pull request that changes them, with the lines where a named range meets its change, carried to the merge base through the checkout's own edits. With nothing named and nothing changed, the answer says there is no change to compare and how to name files, instead of saying nothing shares, and reads no other change.
- f761649: `variance ask orient --roles <folder>` says what each counted file under the folder is for: production, test, support or a loose end. The code map derives the roles from the import graph. Production is what a root reaches, and a root is a package manifest's entries, a pattern the root config's `entrypoints` declares under a directory, or, in a package whose manifest offers nothing, the files its own code never imports outside the directories `entrypoints` names. Test is a test by its path that no root reaches; support is what tests reach and no root does; a loose end is what neither reaches. The answer counts each role, names the roots by the files they reach, and lists the loose ends with what imports them. Declaring a loose end's root in `entrypoints` settles it; with `--files`, it names each file's role and roots. No framework is recognised by name. `codeRoles` in `@variance-authority/sense` reads the same answer. `scopeDirectory` spells a folder from the repository root, as `--roles` and `coverage --from` read it, and refuses one that climbs out. A test a pattern in `entrypoints` matches stays a test. The code map reads `entrypoints` for the first time: in a package whose manifest offers nothing, the runtime closure now also starts at what `entrypoints` declares in it, and under a declared directory only where its patterns say, as `coverage --from` reads it.
- 8416139: `variance grow --file <folder>` grades each function from the record: `F` when no case entered it, `E` when its own region was entered, `D` when half its regions were, `C` when every one was, with the one requirement it still misses and the lines no case entered. A module, a folder and the project are graded by the median of the level below, the lower of two middle grades, each with the count of functions at every grade. `--target <grade>` lists only the scopes below that grade, worst first.
- 56942ec: `variance grow --file <folder>` answers about every function under a folder, a package or the project (`.`): longest first, then by file and line, the first 20; a narrower folder lists the rest. Each row gives the function's lines, how many cases of its own package and of other packages ran it, what its stories say it was handed, and how many breaks a kept `proves` verdict judged in it and how many survived. Below the list it counts the functions no story reached, naming the test files whose stories would read the most of them, and the files a case ran that no `proves` verdict judged, top-level code alone included, each with a `variance proves` command, naming as many as `--limit` says; `grow` runs nothing. A folder that holds no file a recorded run loaded is refused, naming it as a folder. The native addon walks the record under the folder and returns only the rows shown and the counts, so the project's answer takes about as long as a package's. Sense exports `readScope`, which reads a folder's functions that way, `keptStrength`, which reads the kept `proves` verdicts, `scopePlan`, which decides whether a folder's read is refused and which files it reads next, and `scopeAnswer`, which joins the rows shown to their reach, values and verdicts.
- 1e6c410: `variance grow --entered-by <test file>[:<name>]` lists the functions a test's cases entered, in the rows, order and cut `grow --file <folder>` uses: every recorded case of a test file, the one case a name chooses, or a journey by its spec file. The header says how many cases it read, each once though several records hold it, and the case a loose name chose, as the record numbers it; and `Not read:` names the cases that stopped before they finished. A test no record holds a case of is refused with the reason. `--test` keeps its meaning beside `--closes`. Sense's `readScope` takes `testFile` and `testName` in place of folders, and answers `cases`, `chose`, `unchosen`, `stopped` and `stoppedCases`; `scopeAnswer` carries them as `cases`.
- f993a51: `variance grow --file <path>` with no `--function` and no `--since` reads the "Values" section of every function of the asked files, in file and line order. The text lists the first `--limit` functions that were not handed a class of value their guards tell apart, with only those classes and the fast-check arbitrary of each, and counts apart the rest: those whose guards tell apart nothing no case handed, those whose guards were not read, the generators, those no story reached with the test files that record them, and those no case ran. `--format json` keeps every function and says `"every": true`.

  `readRoute(root, path, { said: true })` draws, unfolded, only the stops something was said at, then each other place visited once. What each place said, and the route's files, unresolved files and untaken arms, are the full drawing's; no stop counts its entries, draws its arms or is timed. The area read uses it, and reads about 2,800 functions in 6–8 s.
- 873e69d: In a repository that opted in with `share.sourceIndex`, `variance index` on a checkout with no index starts from the one CI published and reads only the files the checkout changed, as it already did over an index another release wrote. Over an index it started from a fetched one, `variance index` asks the share once for each merge base the checkout has with the mainline; when the share holds an index at or behind the new base, at a commit other than the one the index stands on, it downloads only the segments the checkout's index does not hold, layers the checkout's part over it, and reads again only what the checkout changed. Commands that only read the index never ask. `updateSourceIndex` takes `layer` to ask for this, `SourceFetch` takes the held index's path as a fourth argument and returns the base it layered over, `sourceIndexLayered(path)` reads that base, and `placeSourceIndex` takes the index whose segments it links rather than downloads.
- 769ec72: `variance proves` names every test that survived a break once, below the rows, under `Tests that survived a break`: the test file from the repository root and the test's name as its runner gives it, with the breaks it survived of those that judged it, the most first. Before, each row named its first three survivors joined by `; ` and counted the rest, so a survivor past the third was named nowhere and an agent rebuilt its name by hand.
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
- a31819c: `variance ask uses --name <name> --consumer <file>` reads the consumer's lines for a declaration kept to its package or its file — a Java type without `public`, named by a file of its package with no import, or a name its file declares and does not export, read in that file. Before, it refused: "A consumer selects uses of an exported binding". A consumer with no indexed line naming it is told so, with who can name the declaration. A member or a binding is still asked without a consumer.
- c72438c: `variance proves` reads a Vitest run many tests share that exits on its own under a break, as a worker out of memory does, as it reads one that goes quiet: that break gets a run of its own, and the breaks the run had not reached are judged by another shared run.
- 53d8b41: `variance grow --function` names the classes no case handed to a prop or an option a function destructured and a callback or a returned function tests. A local destructured from a parameter and never written, as `const { returnFocus: r = false } = props` or `const { limit } = options`, is that parameter's path wherever it is tested: `typeof r === 'function'` inside a callback is a guard of `props.returnFocus`, listed under the component with the classes its cases' stories noted there, and a destructuring's default is a guard of the path `=== undefined`. Before, such a test was a guard of nothing, so the Values section showed the axis as handed in full or not at all. Stories recorded after upgrading note the path at the function's entry; a story recorded before names the path's classes as not known rather than not handed. A local written after it is destructured, one destructured from what a call returned, a rest and a pattern nested deeper hold no path.
- c1dd5e2: `variance proves` keeps the verdicts of a fine break when one of its tests cannot be judged in the shared Vitest runs. That happens when the test failed after its last attempt closed, for example in the teardown of a hook around it, or when its closing attempt went otherwise than its first. Every test the runs judged keeps its verdict, and the one they could not is counted as not judged.
- bb69fe5: `variance grow --function` lists a local a guard tests that a call's result is declared into, `const parts = split(value)`, after the function's parameters: the classes its calls returned, and those no call returned that its guards tell apart. A story notes each such value on the step of the function's last entry, `returned parts=ref3 Array(2)`.
- f4b44db: A Java class that extends a type of its own name, written by its package (`class Config extends p.sub.Config`), keeps its own `ask uses` answer: a name written by its package no longer counts as an import of its last part, so the class is still its file's export.
- d2b442b: `ask uses --name B` now lists a Java or Kotlin file that imports a member of `B`: a static import, `import static a.B.m;`, or a nested type, `import a.B.Inner;`. Before, such an import counted only for the member it names, so `B` showed fewer consumers than it has. A nested type's lines are the lines its name is used on; when none is recorded, as for a static member, `--consumer` says the index holds no use lines for it rather than calling the import unused.
- 5681bdb: A Java on-demand import of a type's members, `import static a.B.*;` or `import a.B.*;` where `B` is a class rather than a package, now reaches `B`'s file: `ask discover` follows it and `ask uses --name B` lists the importer. Before, such an import was read as a package that no source root holds, and reached nothing. A package import on demand, `import a.*;`, still reaches the package's files.
- c9fe8ec: `variance ask orient`'s map now layers a package above the packages its Python, Rust, Java, Kotlin or Swift files import, as it already did for JavaScript and TypeScript. Before, an import whose target was not a JavaScript or TypeScript file added no edge, so a multi-module Maven repository showed nearly every module in layer 1. An import of a stylesheet still adds none.
- 768da59: `variance ask uses` over a Java type declared in another, `Limits.Paged`, now lists the files that import it by its own name, `import p.Limits.Paged;`, with the lines there that use it, under a heading that names the declaration they reach, and each line that writes it through its outer type, `Limits.Paged field` or `new Limits.Paged()`, as a read. Before, only a member read through the outer type's name was listed, and the import that names the nested type was not. A longer name, `p.Limits.Paged`, is not read for it, since its first part may be a package.
- aa5c446: A Java file that imports a package on demand, `import p.*;`, is now listed by `variance ask uses --name <Type>` for each type of `p` its body names, where it was listed for none. A file is listed only for the types it names, and a name it declares or imports by name keeps that meaning. A name that both its own package and a package on demand hold as a file is listed for both, though Java takes its own package's.
- 4906391: `ask uses` lists a Java file that statically imports a member of a nested type, `import static p.Limits.Paged.MAX;`, as a use of `Limits.Paged` on its import line, as `import p.Limits.Paged;` already was.
- bfb0bea: A Java file that names a type by its package with no import, `new com.example.util.Counter()` or `com.example.util.Numbers.one()`, now imports it: `variance ask uses` and `ask discover` list the file, and `ask uses --consumer` lists the first line that names the type. A name a field, a parameter, a local or an imported type heads is read as before. A member reached through such a name, and the same spelling in a Kotlin file, are not read.
- 72039d5: A top-level Java type without `public` is no longer called exported. `variance ask uses --name <Type>` says it is declared, not exported, and that only its package can name it, and still lists each line of its package that names it, under `Named in N places` rather than `Imported in N places`; `ask symbol` says the same, where it used to say the type was exported without being published, and `ask search` lists it among the names declared without being exported. A `public` type keeps its answer.
- d049169: Each module of a Maven multi-module build is a package on the code map: a `pom.xml` that states an `artifactId` of its own names the package at its directory, and an aggregator or a parent of `pom` packaging names none, nor does an `artifactId` a property fills in. The areas of `ask orient` hold the modules, it places a Java file in the module that holds it, `ask uses` counts the uses from other modules, and `classify` points to them. A `package.json` that names a package in the same directory still names it.
- 4177384: `variance covering --file` names the cases of a test file whose run loaded the module, as the record keeps it, on a range that ran only while the module evaluated. A Playwright spec that reached a module through the page it opened, never through an import, was named by no walk of the file graph, so an e2e answer read `0 named tests` for a module the suite had loaded. Text, json and refs now count and list those cases as they do a unit file's: `1 case in 1 test file ran it only while their file imported the module`. Where the record names the test files that loaded a module, those are its loaders, and a file that imports it but whose run did not load it is no longer named, nor is a file that mocks the module, nor does such a file hide them; a region names the files its own loaded set holds, and the module's set only where it holds none; the file graph names the importers only where the record names none, as of a journey file handed in by `--execution`. `distill` reads a module the record keeps more than one row for, one per build, as loaded by a test file that loaded it in any of them, where it read the last row alone. The new `testFilesLoadingFromView` in `@variance-authority/sense/test-selection` reads those test files from a coverage record, of the module or of one region, and `CoveringOptions.loadedIn` takes a region's.
- 9876f3d: The `variance-testing` skill's plan page names the state each case arranged as an axis: from a breadcrumb the code read, a precondition the case said, or a call in its setup such as `configureCacheModel(asyncLocalStorageModel)`, with the default as a value where a file makes no such call. Files that run the same calls under two states are read as one plan, and a cell held under one state and open under another is a ledger row.
- d22adf9: `variance ask retried-tests` also lists the cases that passed in one run and threw in another over the same code, such as a test run again before any file it reads changed, read from the earlier runs the record already keeps of a case run again. Each names how many runs read each end and the `variance story --compare outcome` command that compares them. A case listed by its attempts is not listed twice; a record that kept no case run both ways says none, and one written before runs were kept prints no such list. `recordedAttempts` carries them as `ranBothWays`.
- adf9f58: A case its runner retried keeps what each attempt reached as a reading of its own, under Jest and Playwright, so `variance story --compare outcome` compares the attempt that threw with the one that passed. The case index still holds the union of the attempts, and a case run once keeps nothing more.

  `variance ask retried-tests` lists under a case's attempts what told them apart, worded as `story --compare outcome` words it: the first region only the attempts that threw reached, only those that passed reached, or charged to a different test line, with the warning that one run on a side may differ by chance and the command that lists them all. Attempts that reached the same code say so and name `VARIANCE_AUTHORITY_STORY=1`. `RetriedCase` carries the comparison as `compared`, and `@variance-authority/sense/story` exports the comparison's wording: `regionText`, `movedText`, `movedHeading`, `MOVED`, `ONLY_PASSED`, `ONLY_THREW`, `unsteadyText`, `armWords`, `lines`, `SINGLE` and `NOTHING_SEPARATES`.

  Work a case left running after an attempt settled is written before the next attempt and never takes that attempt's settling, so a retry that passed while the attempt before it still worked is kept as passed.

  Under Vitest and Rstest, which say where a retry begins, an attempt the runner gave up on at its timeout is a stopped attempt of its own rather than part of its retry, and the abandoned body settling later settles nothing. Jest says no such edge, so there a timed-out attempt still joins its retry.
- d0937c2: `variance`, `variance-authority-help` and `variance-authority-mcp` now each watch their own memory, so a defect that grows without bound fails one command and leaves the machine running. This covers the standalone binary, its index worker, the Node entry and each process the Node entry relaunches. Past 10 GiB a process prints one warning on stderr, naming the command and the memory it holds. At 20 GiB it stops itself with exit 2, and the error names the limit and the memory it reached. `VARIANCE_AUTHORITY_MEMORY_LIMIT`, in MiB, moves the limit, and the warning moves with it at half. On macOS the guard counts compressed memory, on Linux resident and swapped memory, and on Windows it measures nothing yet.
- fa895b1: `variance proves` does not run a slow Vitest test's finished attempts again each time the test stalls on a break. The test also runs with nothing broken after each group of breaks, and that attempt vouches for the group, so a stall costs at most the attempts since the last one.
- 3a4d3e6: A Java or Kotlin class that nothing imports, such as a JSR-330 `@Singleton` bound to the interface it implements, is no longer a dead end. The source index records the types each class extends or implements, `ask uses --name` on the class names each such type and how many other files import it, and `ask discover --to` the class's file adds a `note:` that the files reaching the type may reach the class by dispatch. `dispatchNotes(root, file)` returns those notes from the native addon.
- 3af707d: The `variance-testing` skill reads a test file's cases as one plan: asked what a test file tests, what it misses or how to divide it, an agent names the subject, chooses the model that fits what the cases vary, places every case in it, and writes every behaviour it calls untested in one ledger, each row marked confirmed by a break, held by a named case elsewhere, or a question.
- a2e56c9: `variance ask uses` lists a Java type nested two deep or more on each line that writes it through a type it is nested in: `Outer.Middle.Inner` through `import p.Outer;` or the file's own package, and `Middle.Inner` through `import p.Outer.Middle;`, as a type, with `new` and as the receiver of a member.
- 65697ec: The `variance-testing` skill acts on the "Values" section `variance grow --function` prints. When a class of value that no case handed, or a guard state that no call reached, belongs to a function the task touches or must not break, the agent first confirms the candidate against the code. It then writes a case that hands it, with the expected result taken from the requirement: a pin where the code already does what is required, and a red test where it does not. The gate is `grow --function` read again after that case is recorded with its story.
- 3b53b10: When sharp does not load, `variance accept` and the `decoder: "sharp"` setting say why when the cause is a second sharp in the dependency tree. They name the libvips version this sharp pins, the version its binary found and where it was found, and the fix: one sharp version, set with `resolutions` (yarn), `overrides` (npm) or `pnpm.overrides` (pnpm). `@variance-authority/png-sharp/load-failure` exports that message as `sharpLoadAdvice(error)`.
- 6039eeb: `variance grow --function` reads the moves between states for a plain function too: two calls in a row in one case handed one object, at the first parameter a guard reads a path below, are a move from the first call's state to the second's, and the moves no case made are listed as they are for a component. A guard on a path below a parameter is an axis of the states.
- 31eea42: `variance ask` lists its questions by what answers them: recorded-test and Git questions each have a section that says what it reads, and `orient` stays with the source questions, adding recorded cases where the record holds them.
- a92570c: `variance index` updates the code map from what moved rather than folding it again. An edit to files the map already counts reads only those files again and derives again only the packages they sit in; the steps over the whole package graph run, over packages, only when a package's sums or a manifest's declared dependencies moved. An edit that moves nothing the map reads, such as a body edit with the same lines and imports, keeps the map; a `package.json` field the map does not read, or a workspace glob, rewrites only the basis and the head. The map is one file, so a page or a package's closure that changed rewrites it whole. The index line says how much was done: `updated from what moved: packages derived again: 1, pages changed: 0, files rewritten: map, state, basis, head`. A changed `.gitattributes`, git starting or stopping listing a file the index holds, and a working layer folded into the index's base still fold the map whole, and the line says which: `folded whole, because a .gitattributes moved`. The update starts from a state kept beside the map, `source-index.bin.map.state`, and a basis, `source-index.bin.map.basis`, that holds what a keep compares; a head, `source-index.bin.map.head`, names which payloads are current and holds no list, so a question reads no more than its page. The map's format version moves, so the first `variance index` after upgrading folds it once.
- 8dfe71f: In Tribunal you can compare any two pictures the deployment keeps: two versions of a subject, from its baselines and from any kept build, or two variants of it. `/compare` draws them in the viewer a change is reviewed with, says the commit, branch and renderer of each, and says which side is no longer kept. Its address opens the same pair, also after a build is pushed again. Open it from the catalog or from a subject's page. `GET /review/catalog/versions` lists a subject's kept pictures and its variants, and a build's subject has the ids of its two pictures as `pictures`.
- 89696ae: The `variance-testing` skill keeps a test only when it runs what its name says, something no other test runs, and an assertion that reads what that region produces, so breaking the region fails it; a test that runs a region of its own and asserts nothing on it gets a new action, `assert what it runs`. The skill, the `variance-authority` skill's `covering` reference and the README say an `alone` range is one that a single case ran, and that the case fails when the range breaks only if one of its assertions reads what the range produces.
- 9abf5a4: `variance coverage --packages` names every package no test ran, under the table, instead of counting them as "and N packages no test ran".
- 57ae16d: When `variance coverage` has no cases to read, it gives the fetch command for each requested suite configured to share its mainline record whose checkout holds no record of its own and whose share has a mainline to ask.
- 3fbccd4: `variance coverage --packages` names, under the tree of what only other packages' tests ran, the files that hold what no test ran, largest first (under `--at-distance`, what no test in the band ran), and its header says that `own` is a share of every source file in the package's folder, or in its declared entry points and what they import, generated code, helpers and files no suite loaded among them. A low `own` share left by one loaded file, such as generated glue, now reads as that file.
- d087c2d: `variance covering` given a test file says that it is one, how many cases the record holds of it, and the question to ask instead, where it said the run never loaded the file. `--format json` refuses it as `test`. `variance grow` names the same question when it refuses a test file.
- c21b667: `variance covering --since` no longer says a test file ran over another text of a changed file when its run ran over that file's text at the diff's base, as a run recorded before the edit did. It says `<test file> ran over <file> as it is at the diff's base`, with when the run landed, and the JSON stand carries `text: "base"` with `base` naming those files. A run over a text that is neither the base's nor the one on disk is still said to have run over another text.
- a864c5b: `variance covering --since` counts a changed range that a recorded region holds only part of as one change the record cannot say the cases reached, where it used to treat the range as held. Text inserted right after a region is such a range: it is charged to the region's last line and the next.
- 65d413b: The follow-ups of `variance index` make the code map and its journeys first, then the dependency lexicon and the questions side by side, so the map's peak memory no longer adds to theirs. The report lines are unchanged and come in the same order.
- 963e214: `variance index` after a small edit no longer walks the whole Watchman watch to prepare the grep index. Before, it asked Watchman which of the moved files are regular files using only a name expression, and Watchman tests such an expression against every file it watches. Now the answer that said a file moved also says whether it is a regular file, so an edit to files Watchman names makes no second query. Only files reached through a moved directory are looked up again, by path, and with no cap on how many. On this repository, the questions stage after a one-line edit goes from about 0.3 s to about 0.09 s, and the answers are the same as from a cold index.
- eb327a0: `--help` gives each command the exit codes it answers: `grow` exits `1` when `--closes` rejects the test and `restrictions` when a rule is broken; `job` and `janus` exit with the command they run, `janus` with `1` when that command passed without reading a file it was served; `cargo` exits `101` when a test or the build failed, and `python` `1` when pytest did not pass.
- a5b7fc4: `variance grow` with many `--function` names joins the suites' records once for all of them, not once for each, and reads each story's steps once. On TanStack Query's query-core, 413 functions take 1.4 to 2.9 s. In `@variance-authority/sense/test-selection`, `valuesRead` and `growCallers` take `areaOf`'s answer.
- 43a5c63: `variance janus` and `variance proves` serve the old text to Rspack under Rstest and to Rolldown under `vite build`, which read source below Node: the `withTestSelection` loader and the `testSelectionProbes` plugin hand it over. A run without them still fails as unread. A file the change added stops the run with its name, rather than building the new text: under Rstest any file the build resolves, under `vite build` one the plugin is asked to load. Rstest's build cache is off under janus, so no module built from an old text is kept for a later run, and none it holds stands in for the served text.
- 2254595: The `variance-testing` skill says how to judge a project's or a package's tests with no change in hand: record the checkout, read where no test ran, then which tests `proves` finds would not notice their code broken, and which classes of value `grow --function` says no case handed.
- 013f1be: The `variance-testing` skill's guide to judging a project now gates its answers:
  - a weak test counts only when the break ran under every test file of its layer that reaches the line, here and when another layer is asked;
  - a place is strong only where `proves` judged all of it;
  - a place to look at is chosen by a measured row.
- 9ad3865: The `variance-testing` skill's project judgment reports each weak test as a row naming its test file and case, keeps every declared package and layer in its table, calls only `unwalked` lines unrun, and marks a place not judged rather than strong when a `survived` row was set aside.
- 4f5f1b2: The `variance-testing` skill judges a project's tests in one order, wide before deep: every declared package and layer is a row, a weak test is named by its file and case, a `survived` row whose test loads built output is not judged, and the report says what is strong, what to do first and what was not judged.
- d921c20: `carry keep` writes the commits no remote holds without storing a file as a change of the mainline's copy, so `carry take` reads them in a partial clone that checked out another tree, as CI's shards do.
- 0d57119: `variance index` keeps the dependency lexicon when a `node_modules` it resolves through differs only by entries whose names begin with `.`, such as a tool's `.cache` or a package manager's state file. A package name a manifest can declare never begins with `.`, so such an entry is no dependency. A `node_modules` holding no package counts as no `node_modules` at all, so a fresh worktree without one keeps the lexicon of a checkout whose `node_modules` holds only a tool's cache. A package added, removed or relinked still makes the lexicon again. The lexicon's format version moves, so the first `variance index` after upgrading makes it once.
- d19764c: `variance index` no longer resolves every workspace dependency again when a `package.json` edit changes no workspace's name or declared dependencies, such as a description, a version or a dependency's version range. The dependency lexicon reads only the manifests that moved and compares each with the workspace row it holds for it. When every one matches and no reading used it, the catalogue's bytes are written again with only those manifests' stamps renewed, equal to the catalogue a refresh from nothing writes. A manifest an installed entry or the resolver read, and one any failed resolution looked in (a dependency's, one of its subpaths' or an imported specifier's), and an edit that adds, removes or renames a dependency or a workspace, still make the catalogue again. The lexicon line says which happened: `dependency lexicon: kept: …` when the catalogue was kept, and `dependency lexicon: kept, 1 edited manifest stamped again: …` when an edit was taken in. `refreshDependencyLexiconNative` returns `restamped`, the number of such manifests, `outcome`, one of `unchanged`, `kept`, `restamped` or `made`, and `line`, the line `variance index` prints, which both the native and the Node command print as they get it. The `unchanged` boolean it returned is removed: compare `outcome` with `unchanged` instead. The catalogue's format moves to version 10, so the first refresh after the update makes it again once.
- 519d699: `variance select` selects no test for a branch that changes only Markdown no test reads, even when the mainline's record is behind your merge base. It says how many test files it left to the mainline, and between which commits.
- 797abd0: A `variance proves` row that swaps a logical operator quotes the expression before and after with its grouping, as `(a || b)` for the first `&&` of `a && b && c`, so a surviving break can be replayed.
- d0eb762: `variance index` reads each workspace nested beneath the root once per run. Before, when several packages asked for one nested workspace's members at the same moment, as the code map's check that it still stands does on every run, each asking thread read the workspace's member list and every member's `package.json` itself. Now the first thread to ask reads them, and the others wait for its answer. The answers are unchanged.
- f642d10: When Git can list a checkout, `variance index` now reads each package's `tsconfig.json`, `exports` targets and their sources from the files Git lists. Imports already resolve through that same listing. Where a package's `tsconfig.json` extends a base config Git does not list, `ask packages` and `ask search` no longer take that base's `customConditions`. Editing or deleting a file Git does not list no longer moves an entry `ask packages` opens. Where Git cannot list the checkout, the files on the disk are read, as before.
- 4f167eb: `variance proves` counts a test as `noticed by code`, not as proof, when a fine break makes one of the test's own lines crash before any check reads the value: a stop on a `TypeError`, `SyntaxError`, `ReferenceError` or `RangeError`, wherever it was thrown.
- 4b7c4ff: `variance proves` uses the recorded cases of the nearest identifiable enclosing region when forcing a branch to be taken. A case that reaches the condition through a loop can show that it catches the break, and one of that region that never reaches the condition reads as not reached in the shared runs. The `variance-testing` skill says so.
- 934be02: `variance proves` prints its answer alone: the runs of the command it starts, four unbroken at once and one per break, do not pass the runner's output through to stderr, once per run.
- 684f8da: `variance proves` plans its breaks from the suites that recorded coverage, judges each run by the suite records it can read, and names the suites that recorded cases without coverage.
- 6d6f4ae: `variance proves` reads a break from every test that has the asked name: two tests of one name in a file, or one test that two projects run. The test counts as failed when any of them failed, and as survived only when each is known to have passed. Under Jest, whose report does not say which of them failed, one whose body ran to its end reads `not judged`.
- 6e325a7: `variance proves` reads whether a test failed under a break from its runner, where the recording keeps the runner's word. A test Jest fails after its body ran to the end, on a snapshot that does not match or on an `expect` in `afterEach`, counts as failed. A test expected to fail, such as `it.failing`, is judged.
- e994591: `variance proves` reports unjudged Rust regions with their recorded case names and points to a plain Cargo replay.
- 713393b: `variance proves` runs its command one run at a time where its runs at once collide, as on a web server's fixed port or one build folder, and one run alone does not, so it judges those breaks rather than refusing them.
- b0baf61: `variance index` keeps the code map, the dependency lexicon and the questions when an update rewrote only the index's metadata, such as a compaction or a file touched without a change, and binds the code map and the questions to the new index. Each is still made again when a file it read outside the index changes, and a kept code map opens no segment of the index. The dependency lexicon now also asks git which manifests it tracks on every update, so a manifest git starts tracking is read without a change to the index.
- 6fe3db6: The `variance-testing` skill carries each suite's declared layer and each finding's exact test identity into the quality report. For runners without stories, it explains how to observe the missing input class at the distinguishing line.
- a8c788d: After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` answers over the two as it would over questions published whole, and merges nothing: every question, `symbol`, `uses`, `search`, `packages`, `entrypoint` and `gaps`, looks each row up in the layer, then in the questions under it. On that workspace each answers within about 5 ms of the time it takes with no layer. `variance ask gaps` is now answered by the `variance` binary, as the other questions are, and the `docs_gaps` tool gives the same answer through the addon, read from the published snapshot. Once the layer grows to a tenth of the questions under it, they are published whole again. A store written by an earlier version is written again once.
- 1e826a3: `variance index` keeps the questions it published without reading a package manifest when nothing they were read from moved: the manifests git lists, with their blob ids, stand for the members and their contents, and every other look the reading took at the disk — a tsconfig and its `extends` chain, a file an entry is probed at, a directory a wildcard export lists, where a member resolves — is asked again by its stamp. On a workspace of twelve thousand members the follow-up no longer holds the JavaScript thread for seconds before it decides to keep. Without a git listing, or with a manifest git gave no blob id, it reads the manifests as before.
- fea8ca4: `variance index` keeps the questions over an index written again with the same content by writing only the small record of which index they answer for: the questions themselves, every export of the repository, are no longer written again. The questions store beside the index is now a manifest naming two files, the questions and that record, so a store published by an earlier version is published again once.

  `openQuestionsStore` and `publishedHead` return promises: the store is opened by the index's own reader, which follows a manifest that writers keep moving as far as the index does, rather than giving up after three reads.
- c13ace6: The questions store no longer keeps who imports a published name, how often, or the order a package's entry point lists its names in: `ask symbol`, `ask uses`, `ask search` and `ask packages` count them off the import sites when they answer, and answer as before. Every row the store keeps now belongs to one file, and the store is about 3% smaller. A store written by an earlier version is written again once.
- d4f3b80: The `variance-testing` skill replays a candidate break with the plain test runner and keeps the exact edit and result with each surviving break in a test-quality report.
- b6cd218: In a Git checkout, `variance index` resolves every import against the files Git lists, tracked and untracked, and reads the disk only for what Git could not answer: a file it could not hash, a path through a symbolic link it lists, and a path outside ASCII. A bare import of a package in the same workspace reaches the directory the member list (`workspaces`, or `pnpm-workspace.yaml`) names for it, so the index is the same before and after an install. An import of a file Git does not list — a generated file `.gitignore` covers, a build no `tsconfig` maps, a file inside a submodule — now resolves to nothing, where it used to resolve to the file on disk. A `tsconfig` is read the same way: an `extends` that names a workspace member reaches the member, and a base Git does not list — one from an installed third-party package, or one `.gitignore` covers — is not read. A link in `node_modules` to a package the member list does not name — a hand-made symbolic link, `npm link`, a repository with no `workspaces` — is not followed either. To keep such an edge, declare the package in `workspaces`, track the generated file when it lies outside the directories the scan declines, or map the build to its source with `outDir` and `rootDir`: a file under `dist/` is declined whether Git tracks it or not. The records an earlier version cached are read again once.
- a47753b: Rstest global setup can import instrumented project source. Variance records the instrumented checkout modules that global setup loads as preconditions for that configuration's tests.
- 7d7104b: `variance ask symbol` and `docs_symbol` find a Rust item written in a macro call's arguments where an item may stand, as `self_cell!( … pub(crate) struct Opened … )` and `thread_local! { static … }` write one, on its own line and with the doc written above it inside the call. A `pub` one at the file's top level is exported, so `variance ask uses` lists the files that import it and the other lines of its own file that use it, and a `mod` or `use` written there is read as one written in the call's place. Only arguments that parse cleanly as Rust, at least one of them an item, count: a call such as `println!` or `paste!` declares nothing, and neither does one with any piece that is not Rust, as `self_cell!`'s `impl {Debug}` is. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
- 75cc8f4: `variance ask uses` and `docs_uses` list the lines a Rust file names what a `use` imports on, at any depth: in a function body, a closure, a macro argument, a type and a pattern whose name starts upper case, as a `const` in a `match` arm does, and in an inline module that imports it with its own `use` or with `use super::*`. A `--consumer` answer quotes those lines rather than saying `Import on line <n> has no indexed local use.`, and a line where a parameter or a local of the same name is another name is not listed. Inside a macro's arguments a name before `:` is listed, whether a bound, `Key: Send`, or a struct literal's key. Lines are kept by name, so when an item and a `use`, or `use`s in two scopes, bind one name, each lists the lines of all of them rather than miss its own. Not read: a name formatted in a string, `"{name}"`, an attribute such as `#[napi]` or a `derive` list, a name a glob `use m::*` brings in, and a name, the file's own or one it imports, reached by `use super::*` from a module two levels in; for those, `variance ask grep --query <name> --from <file>` lists the lines whose text names it. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
- bf81368: A change sheet draws a band the after page rewrote at another height old beside new, from the top of each, with filler under the shorter. Before this, when the comparison paired such a band from its bottom, the sheet drew the top of the longer band opposite filler, so a section redesigned shorter read as deleted and one redesigned taller as inserted above the old one.
- f431daa: The `variance-authority` skill says where a run's pictures are and what each one is: the `images` paths in the report, the change sheet to show a person first, the baseline kept as WebP, which verdicts have a before and a diff, and that `ignored` is not `unchanged`.
- 77eca0d: In a sparse checkout, the journeys `variance index` walks from a recording, and the case body `ask orient` packs, read a test or source file the cone leaves out of the working tree from the blob Git's index names for it, once the disk has not found it, so both answer as a full checkout of the same commit does. Where such a file is not read — a `blob:none` partial clone holds no blob for it, checkout would rewrite it, or it is a git-LFS pointer — the journeys walk goes on without it, and `variance index` counts the left-out files it did not read and says why the first is not. A walk that skipped such a file is walked again by the next `variance index`, since a blob arriving or a checkout that now writes the file moves neither the recording nor the index. `ask orient` says why the case body is not packed rather than that the file declares no `it` of that title, a test file checked out as a git-LFS pointer among them. `caseBody` returns `{ unread }` for such a file, so a caller that read its result as `{ line, end } | null` now checks for `unread` before it reads `line` and `end`. `ask grep` says a git-LFS pointer the cone leaves out is a pointer, as the scan does, rather than that the disk does not hold it.
- 76a4e03: In a sparse checkout, a tracked file the cone leaves out of the working tree is read from the blob Git's index names for it, or under a sparse index from its directory's tree, rather than recorded as unreadable. The source scan reads it the same way whatever number of files a run reads, and so do the package manifests that name a file's owner, the resolver, `ask uses --consumer`, `ask grep` and `ask orient`: a repository whose cone leaves out code another directory imports answers as a full checkout of the same commit does. A workspace member the cone leaves out is not listed as a package of its own. Where checkout would rewrite such a blob (a smudge filter, `working-tree-encoding`, `ident` or a CRLF line ending, including `core.eol`'s native default on Windows, as `git check-attr` reports it), the file is not read, and its record says why; so is a git-LFS pointer, which `ask orient` names as such rather than as a file the checkout lacks. A symbolic link the cone leaves out is not read from its blob, which holds the path it points to. In a `blob:none` partial clone that holds no blob for such a file, nothing is fetched: its record says it is not held, in its `unknown` and as `notHeld: true`, `ask grep` and `ask orient` say so, and `ask symbol` or `ask uses` that finds nothing names it. A file left out whose blob is over the size the scan opens is not inflated by `ask grep` or `readTexts` either, and both say so in the scan's words; `ask grep` reads the blobs it does take a batch at a time. On Windows, a path asked with its own separators reads the same file left out; elsewhere a `\` is part of a file's name. The source index's format version moves to 60, for the record's `notHeld`, so the first `variance index` after upgrading rebuilds it once. `ask grep` takes the same per-file answer for the files it reads out of Git's objects in place of the disk, so one attributes file that names a filter, an encoding or `ident` no longer sends every file of the question to the disk; the files it and `readTexts` find missing from the disk are asked of Git together, in one `git check-attr`. A full checkout whose configuration and attributes files name nothing that rewrites a checkout asks it nothing, so its search costs what it did. `readTexts` takes a checkout's root and reads files' texts as the checkout holds it.
- a6794c7: In a sparse checkout, a workspace member the cone leaves out of the working tree is listed from Git's index, and its manifest, its `tsconfig.json` and the source its entrypoints open are read from their blobs, and a wildcard subpath opens the files Git's index lists for it, so `ask packages`, `ask symbol`, `ask uses` and `ask search` name it and its published entrypoints as a full checkout of the same commit does, under a sparse index too. A member directory that is a symbolic link the cone leaves out is followed to the target its blob names, and a link the cone keeps to a target it leaves out is followed into the target, within the checkout, as a full checkout follows it; a link that loops, dangles or points out of the checkout lists no member. The member list has one implementation, in the addon: `variance index` and `@variance-authority/package` read the same list. `@variance-authority/sense` exports `openWorkspace(root)` and `physical(path)`, whose `members()`, `declares()`, `holds(path)`, `text(path)` and `files(dir, pattern)` read the checkout as Git holds it, and `text` says why it does not read a file it holds, such as a blob checkout would rewrite through a filter, which `ask packages` then names; `@variance-authority/package` no longer exports `members` or `declaresWorkspaces` (`openWorkspace(root).declares()` answers it), and reads its members, and the `tsconfig.json` that maps a `dist` entry back to source, through it, so its readings need the native addon. A member entry that is an extglob or holds an escape, or an absolute path, is refused with the file named rather than matched; `variance index` now expands a `{a,b}` entry it used to decline. `variance index` names a member's `tsconfig.json` that does not parse, or that the checkout holds and does not read, among the package's unreadable entries with the reason, as `ask packages` names it, rather than reading it as no config. `openWorkspace` reads a root given relative to the working directory as the same checkout as its absolute path.
- acdcec8: A `variance story` command that `covering`'s Deep gap or `grow` prints names `--root` when the question was asked of a root other than the directory it was run from, so it reads the same project when run as printed.
- 63db020: `variance story --compare` no longer lists the regions of a file edited between the readings as differences when the record cannot name that file's regions on one of its texts: they ran on both sides, under two texts no region can be matched across. The comparison names each file it leaves out this way, in `leftOut` and on the line `left out of the comparison: …`.
- 4ce596b: The whole `variance story` answer stays under 5,000 characters, its header and key included. Fewer of the lines said before the first step are listed when that keeps the route in finer detail, and the coarsest level is cut when it does not fit, each with a count of what is left out. `--whole` still prints every step.
- 5f14387: The `variance-testing` skill links a new reference, `writing`, that says what a test asserts and how it reads: the requirement as rules and examples before the code, the state machine the code does not declare, the invariants it keeps, the rung a claim stands on (reached, checked, broken), one behaviour per test with a name that is its sentence, and the same rules for a user interface.
- 32536f4: An update no longer waits for git to list the checkout before it opens the source index, and `variance index` no longer waits before it opens the parse stores. They open while git lists, and the update takes them opened. With `VARIANCE_AUTHORITY_INDEX_STAGES=1`, that open writes its own `open beside listing` line.
- 0ecb119: When `node` is not on `PATH`, a `variance` command the native launcher hands to Node now says so: it names `node` and `PATH` and exits 127, instead of printing `variance: No such file or directory (os error 2)`.
- 1252df9: The `variance-authority` skill maps the refusals an agent meets most to their next step, names the folder to run `variance` from, and says that members are read from JavaScript and TypeScript only. The `variance-testing` skill gives `variance proves` as numbered steps, with how its breaks run and what each label means in a reference of its own, says that a loop over tests runs only what `covering` or `select` names, and says what a 🔴 means under `review --suite` and on code run in a process a test starts.
- 1fde354: The `variance-authority` skill's test-selection reference now says how to try `variance select` before it skips anything: ask it first in a job that still runs the whole suite, keep the JSON, and check each failed test file against `skip`.
- 5b544e2: `variance grow --function` gives each value class in its Values section the fast-check arbitrary that generates that class and no other. The text shows it beside each class no case handed. `--format json` carries it on every class as `arbitrary`.
- 87cecb0: `variance grow --function` lists the empty length among the classes no case handed where a function orders a length against a bound that varies by case, such as `index >= second.length - 1`: `Array(0)` for a value of arrays, `''` for one of strings. A parameter's row, a guard in a nested function included, stands on the function it is handed to; a local's, such as `lines` in `lines.length > maxLines`, on the row of what was returned or held where the guard reads it. Its row reads `not handed, empty at line 85 (second.length - 1 <= index): Array(0)`; the entry in `--format json` carries `empty: true`. Such a comparison adds no state axis, an infinity such as `Infinity` or `Number.POSITIVE_INFINITY` is no such bound, and a length compared with a literal is named as a length at its own line.
- c48a632: `variance grow --function` names a length no case handed. Where every case went one way at a guard that compares a string's or an array's `.length` with a number, such as `name.length > 100`, the "Values" section lists a length that goes the other way, `length 101`, with the guard and its line. The states no call reached include the one that length leads to. No length is listed where the cases went both ways, or where a story cut a handed string short.
- 3f27783: `variance grow --function` lists `NaN` among the classes no case handed at a guard that orders a number against a numeric literal, such as `if (n <= 0)`, though it goes the way a handed number went: `NaN` fails the comparison and its opposite both, so a branch written for the opposite takes it. The line reads `not handed, unordered at line 150 (n <= 0): NaN`, and the entry in `--format json` carries `unordered: true`. A guard anywhere in the function that sends `NaN` where no handed number went is named instead, without `unordered`. A comparison of a length or of a string lists no `NaN`.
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
- 9378c8c: Read the lines that use an imported binding in one consumer with
  `variance ask uses --name <name> --consumer <path>` or the `consumer`
  argument to `docs_uses`. Add `--file` to select the declaring file when
  several declarations share a name.

### Patch Changes

- 65343d0: Include scoped same-file condition constants in budgeted orientation answers.
  `variance ask orient --files <path>:<line>` returns source within 2,000 tokens
  by default, following constant aliases and destructuring dependencies before
  recorded neighbours. Use `--budget <tokens>` to override the limit or
  `--budget=none` for uncut output. Unresolved values, stale source and traversal
  limits stay qualified. File-only, mixed and explicit declaration requests
  retain their structural maps.
- 40c7176: Runtime imports follow files and package manifests

  In automatic mode a runtime import keeps its ordinary package or file target. With the native addon, an unresolved package can use custom export conditions from the checkout's root `tsconfig.json`, then a matching `paths` entry from that project if the package still has no target. The portable resolver stops at the ordinary package miss. Both settings can be inherited. If your harness gives a project's mappings priority, name it in `typescript.tsconfig` in the root `variance.config.json`.

  A declaration alone supplies no runtime file edge. With the native addon, a declaration-valued package entry can still lead to an executable alternative. Type imports and requests written inside declarations keep their type relationships.

  The next index refresh rebuilds older source records and dependency catalogues so their runtime targets use these rules. A warm scan notices when the source of a missing emitted entry appears. The dependency catalogue refreshes its providers when a project mapping changes, including mappings inherited from another configuration.

  An inline type import or re-export keeps its declaration target even when the same statement loads a different runtime file. Published API names follow the target of the binding they re-export.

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

- 3c62463: With `badge: 'true'`, the review action's `coverage-page: 'true'` also keeps the
  page on a push to the default branch: `coverage.html`, the one file of a commit
  with no parent at `refs/coverage/<branch>`, pushed with the badge and replaced
  on each push the way the badge is, so the default branch's page has an address
  that stays the same. With `comment: 'false'` the page is handed on with the
  review to the job with `from`.
- a5e7385: Add `variance coverage --format html`: the coverage answer as one
  self-contained page to open in a browser. It shows each suite's regions run,
  run only at load and loaded, with what changed them since the base. It shows
  what each kind of test runs alone and what several share, and every directory
  no suite loads; with `--packages` every package with its files, and with
  `--fan-in` the test files that cover each. The review action's new
  `coverage-page: 'true'` input uploads the page unzipped and links it from the
  comment and the step summary.
- e8ef5cb: `variance view`'s History tab shows what surrounded each kept run: the highest load and resident memory any line of its cases ended at, and the machines the runs record the share kept with it names, with how many test files each ran. A run that kept none of them shows blanks. `machinesIn` is exported from `@variance-authority/sense`: `machinesBeside` of a runs record's text, as a share keeps it beside a record.
- e03b29b: `ask orient --files <path>:<line>` and `docs_orient` name the declarations the line is in, from the source index, whether or not a recorded case ran it. A new part, `Lines asked about`, comes after the files asked about, with one row per line: `src/cart.ts:13  in class Basket > method total (lines 12–14)`, outermost first, with the lines of the innermost declaration. Declarations that share the line are side by side, `in function a, function b (line 2)`, and one is within another only as the parse records it. A line in no declaration is `at the top level of the module`. In a language whose members the index does not read, such as Python or Rust, a line in a class, a type or no declaration says it may be in a member. A file the index holds no parse of says so, and a file changed since `variance index` parsed it is not answered from that parse. Before, only the recording answered a line, so a line in an interface, a type or a function no case ran was not named. The list of files asked about keeps the `:<line>` as asked, and the journeys head names the kind of the function it narrows to: `in function total (lines 4–9), which 3 cases ran`.

  `variance index` rebuilds the source index once: its format version is 54, which stores the last line of each top-level declaration, member and nested function, and the kind of each member: `property`, `method`, `getter`, `setter` or `accessor`. `MemberDeclaration`, `NestedDeclaration` and `SourceSymbol` carry `endLine`, and `MemberDeclaration` carries `kind`. `orientAround` takes the lines asked about and returns `lines`, each holder with its `depth` and each line with whether its file `changed`.
- 1687111: `variance python` runs a pytest suite with a recorder built on CPython's
  `sys.monitoring` and records which functions each test ran, so `select` and
  `covering` answer a Python change as they answer a Node or Rust one. It needs
  CPython 3.12 or newer.
- f4fc9dd: `share --publish --from-queue` publishes the pull request's run when the merge queue's run kept no record

  A merge queue's run that ran no shard, or failed and was retried, kept no record, and the push that landed its commit published nothing until the whole run finished. The push now reads the latest green `pull_request` run of the same workflow at the landed merge's second parent, the pull request's head. That run tested the head merged with the record's commit, as `carry merge` makes it. Its records are published at the landed commit, marked partial as the queue's are, only when the head merged with the landed merge's first parent is the landed commit's own tree, and when the records name the merge `carry merge` makes of those two commits. A different tree, another merge, no green run or no record publishes nothing, and the line says which. The line `read from pull request run <id>, …` opens a publish that read it.

  `restateRecord` in `@variance-authority/sense/test-selection` states a record made at one commit at another commit of the same tree.
- f61e34b: Use the CLI's question spelling in composed source answers

  The CLI library exports `invocationOf` so callers of registered tools use the
  same command and flag spelling as `variance ask` in their suggested follow-ups.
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
- e1b94e1: `variance view` writes the whole execution record as one page to open from disk

  The page carries the record compressed and reads it in the browser, with
  nothing cut: every test file, case, source file, region and precondition, the
  run before where the record kept it, and every other section as it is stored.
  Each table filters and sorts, and every name opens what it holds. The file is
  self-contained, asks no network, and the command prints its path and starts no
  browser.
- bf3106d: `variance view` shows what surrounded a run. A case's Time by line lists each line's load average, resident memory, free memory and nodes added; the Cases table adds the highest load and resident memory each case's lines ended at; and where the runs record beside the record names machines, the Test files table names the machine each file ran on and the Overview lists the machines with how many test files each ran. Where a runs record is there and names none at the record's commit, the Overview says why. `machinesBeside` is exported from `@variance-authority/sense`: the machine each test file ran on, as the runs beside a record name it at its commit, or why none is named.

### Patch Changes

- e40695e: Bare `variance ask` prints each question in two lines: what it takes, and the
  first sentence of what it answers. The listing is about half its former size.
  A question's whole description is the one its MCP tool carries at `tools/list`,
  which the listing's footer names.
- 151f428: `variance ask packages` and `docs_packages` take `--limit` and `--offset` (`limit` and `offset` over `serve` and MCP), and show 20 rows of each list when neither is said. A list cut short ends with how many rows it left and the offset of the next page, `1168 more not shown; --offset 20 shows the next 20.`; one offset skips the same number of rows at the top of every list. On a workspace of over a thousand packages the first answer was every row of every list. In every paged answer, `discover` and `covering` included, an offset past a list of one row says ``past the last of 1 row.``, not `1 rows`.
- c1c21d7: A subject that holds a `<canvas>` or `<video>` is no longer compared from a replay of its markup, which draws it blank and reads `unchanged` whatever the drawing does. The deferred capture, in the Playwright fixture and in `observe`, refuses it and names the fix: `materialization: { kind: 'in-place', browser }`, which photographs the live page.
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
- 7dd301a: The coverage page (`variance coverage --format html`) opens on what the change
  did since the base: the whole ratio before and after, each suite's ratio before
  and after with the regions that started and stopped running, the test files
  whose reach moved and the source files where regions started and stopped
  running. `coverageChange` in `@variance-authority/sense/test-selection` names
  that per file, in `files`, so each side sums what the suite's parts sum. What no suite loads
  is one line under it. Packages are ordered by regions not run, and the Kinds
  tables are folded. On a phone the page no longer scrolls sideways: tables become
  stacked rows, the header scrolls away, and no text is under 12 px.
- e134acb: `ask discover` still refuses a pattern flag given twice — `--path`, `--declares`,
  `--text`, `--except-path` or `--except-declares` — and the refusal now gives the
  one value that matches either, ready to run:
  `` `--path` was given more than once. It takes one regular expression; to match either, give `--path '(?:^packages/cli/)|(?:^packages/help/)'` ``.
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
- 63a6b97: A question about names (`ask symbol`, `ask uses`, `ask search`) no longer loads the reader of the last run's report, with the image library behind it, nor the claim and watcher readers; on Kibana each call is about 15–25 ms faster.
- 0bdfc04: `ask symbol` and `ask search` read only the installed packages that can answer the question. The dependency catalogue now carries lookup tables for names, the words in names and docs, and purpose stems, so a question decodes the entries that hold what it asks rather than every entry. A package that ships no declarations is returned for a name only when it has a README to answer from, or when the question names the package. On Kibana, `ask symbol --name Button` went from 470 ms to 353 ms and `ask search --query recalculation` from 415 ms to 372 ms, with the same answers to the questions measured. The native lexicon question no longer returns a package that ships no declarations and has no readable README for a name it was not asked about; the CLI already left those out, so its output does not change. The catalogue format moves to version 4, and the next index rewrites it.
- 0254b81: A fetched mainline record is named only in its own commit's directory. The
  name beside those directories now means only a read a run handed this checkout.
  One walk in the native addon finds the kept records behind a commit, nearest
  first, and stops at the last of them, for the pick, the fetch, the history view
  and `ask symbol --line` alike, where two walks and two orders did before. A
  leftover name beside the directories no longer keeps its record from the prune.
- d4f610e: The MCP tool definitions are shorter. Each says what the tool answers, what it takes and when to pick it over its neighbours; the layout of each answer is left to the answer and the skill references. `tools/list` on `variance-authority-help .` sends 19,929 bytes for its 19 `docs_*` tools, down from 34,766, and `variance serve` sends 32,577 bytes for its 34 tools, down from 48,186.
- 822e144: Reuse export-file row grouping during native symbol and uses questions, avoiding repeated scans of unrelated exports when a name has many declarations.
- cb233df: The `variance` executable answers `ask symbol --name` and `ask uses --name` itself for a name files export and no entry publishes, where it started Node before: one export or several, an export passed on from another file, a renamed import, a type-only export, the members of a class, an export nothing imports, and a file imported by path that exports more than the name asked. Over 600 questions asked of a large monorepo (300 names, each asked of `symbol` and `uses`), it answers all 600 itself, where it answered 322. `ask uses --name Button` there takes 0.12 s, where handing it to Node took 0.34 s.

  Its answer is the one Node gave, but for an import by path that reaches no one declaration: one whose file exports no declaration of the name, and one the source index resolved to no file, as in a checkout whose packages are not installed. Both are listed apart, credited to no declaration, where Node credited the first to the first declaration it read and the second to the declaration its package name led to. `ask uses --file` on a file whose export the source index binds to no declaration says so and exits 2.

  `docs_symbol` and `docs_uses`, asked through `variance ask` or over MCP, answer from the same Rust code as the executable. They read the source index of the checkout they are asked about: a host that names no checkout, holds no snapshot, or has no source index is refused, where it got an answer read from the TypeScript the host held; on such a host, start the MCP server with a root and run `variance index` there. An answer the index cannot give says why, in the same words through either entry, and the executable never hands `symbol` or `uses` to Node for it: a store published for another checkout or that does not read, `GIT_DIR` or `GIT_WORK_TREE` set, a configuration that does not parse, and a checkout path that is not UTF-8 are refused with exit 2.
- 0133d43: Run source queries and index publication from the Rust `variance` executable. The npm install selects the executable for macOS arm64, Linux glibc arm64 or x64, and Windows x64.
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
- 3987bbd: Guide CLI and CI orientation through package scripts, binaries and command registration before tracing the selected source.
- ab7660c: Clarify directory-local text discovery versus import reach, and show how to select consumers within an observed area. Keep lexical suggestions, import relationships and runtime loading distinct.
- 8538dff: Guide behavior traces through the value's producer, transformations, consumer and decisive conditions, with source-backed conclusions and explicit unknowns.
- 9b1c890: Each landing in the runs record names the class of machine its run ran on: the CPU and architecture, the OS, the cores (with a Linux cgroup CPU quota beside them), the memory (with the cgroup limit), Node, the CI image where the environment names one, and the workers Vitest, Jest or Playwright ran in. Each field is absent where unknown, and none names a host. A fold of shards keeps each shard's machine, and `variance ask slowest-tests` ranks files once per class of machine rather than across them. Selection never reads it, and it enters no cache key. `recordExecution` takes `workers`.
- 382f150: `VARIANCE_AUTHORITY_BUDGET` now bounds a local seam's run of a suite a change runs whole because it moved a `before` entry: only the test files the change edited run, the timed ones shortest first and as many as fit, a new one besides, and the first note says the rest of the suite is left for CI, which runs it whole.
- 4767959: Expose complete intersection file membership to callers composing questions, preserving evidence and unread notes alongside the existing text answer.
- fb3af6e: Keep the ranked area's directory and the caller's import scope in `ask classify`'s next lexical question. The printed intersection uses existing search and directory-membership questions, preserving every supplied start point.
- baa6fbf: `ask search` shows an exported name where it is declared and where it is published from. A name a barrel passes on was shown at the barrel with `(+2 more files)`, which hid the declaring file; on Kibana, `ChatCompleteAPIResponse` read `inference-common/index.ts:8 (+2 more files)`. The row now names the declaration's file and line, then `· exported from` the file other packages import it through, `export *` included.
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
- e456cf2: `uses` and `discover --imports` follow a variable the file writes again. `let m = await import('./a')`, then `m = createStub()`, then `m.foo()` listed `foo` as read off `./a`, though `m` no longer held it, and `if (offline) m = await import('./b')` before `m.foo()` listed `foo` off `./b` alone, though `m` may still hold `./a`. A read off such a variable is now listed for each module a write that may reach the read put there, and for none after a write of something else on every path. A write in a branch, on the right of `&&`, `||` or `??`, in a `??=` or on its right, in an optional call's arguments, or inside a loop, a `switch`, a label or a `try`, which a jump or a throw may leave from anywhere, adds its module beside the one held before; a write inside a function may run at any time, so its module stays held from that write on; and a read inside a function, or a type query, reads each module the variable was given above it. The same holds for a variable a `require` loads.

  `variance index` rebuilds the source index once: its format version is 53, in which a read off a variable the file writes again carries the modules the writes that may reach it put there.
- 08b2485: `ask uses --name` answers one declaration of a name in full, the one most places import, among the published ones when any is, and names each other declaration a file exports on one line, with how many places import it, where it answered every one with its own imports. `--file` with the file one is declared in answers that one alone, as before. Declarations a file keeps to itself and members are still answered after the imports. On a large monorepo, `ask uses --name useKibana`, with 60 other declarations, answers in about 18 kB, where it took about 111 kB.
- 5919be7: `uses` and `discover --imports` list a name read off a module that CommonJS code loads with `require`. `const { A } = require('./a')`, renamed or not, `require('./a').A`, and `const a = require('./a')` with `a.A` read after it were no use of `A`, at the top level or in a function, so `uses` said that nothing imports a name whose only readers are such files. Each is now listed on the line that reads the name, as a read off an awaited `import()` is. A `typeof import()` cast written on a `require` no longer decides which module it reads: the `require` does. A `require` whose module goes on whole, held or in place, as in `module.exports = require('./a')`, is listed as passing the module on whole. A `require` of a computed specifier, and another object's `require`, still record no name.

  `variance index` rebuilds the source index once: its format version is 52, in which a request made with `require` carries the names read off it.

## 0.35.0

### Minor Changes

- 92d168e: `variance ask` answers past a flag the question does not take, or one no question takes, instead of refusing it. Each is named on standard error with the flags the question takes and the nearest spelling, and the answer exits `0`. A missing required argument, a malformed value and a stray word are still refused, and every other command still refuses an unknown flag.
- 0fcfe8f: `variance ask classify --query <words>`, and `docs_classify` over MCP, say which words of a request are, whole, a package on the code map, an entrypoint or an exported name the workspace publishes, each with its package's area and dependency layer. A private package that publishes nothing is still named. The words that name nothing are listed on one line. Without a code map the answer names `variance index` and classifies nothing; a map folded from an earlier source index says so.

  `packageLayers` gives each package's `area`: the innermost area of the code map whose page lists it.
- 615942f: Refuse question arguments without a question

  `variance ask --to src/entry.ts` and other questionless argument requests now exit with code `2` and a short diagnostic. Name the question with `variance ask <question> ...`. Bare `variance ask` still lists questions, and explicit help still succeeds.
- 8239881: `variance cargo` records a Cargo test suite by the functions each test ran

  It builds the tests once with rustc's `-C instrument-coverage`, in a `variance` directory under Cargo's target directory, runs each test alone, and writes the suite's record: one row per test target, such as a crate's unit tests or a file under `tests/`, one case per test by its libtest path; an `#[ignore]`d test is not run. A target with its own `main` (`harness = false`) runs once as `cargo test` runs it; it, or one with a test whose process or a process it started left no counters to read, is recorded incomplete, so any change selects it; the counters are written as they count, so a process that aborts or calls `_exit` is recorded. What runs as a crate compiles, a `const fn` or a `macro_rules!` macro, is charged to every test of each target that compiled its file. A change to a manifest, the lockfile, Cargo's configuration, the toolchain file, a build script, a file it names by `rerun-if-changed`, every file of its package when it names none, a file the source includes by `include_str!` or `include_bytes!`, or a path dependency under the repository root the workspace leaves out selects every target. A test that starts a workspace binary through `CARGO_BIN_EXE_*` is charged with what that process ran. A Cargo `runner` is not used. `variance select` and `variance covering` answer a Rust change from it. What follows `--` goes to `cargo test`, and a test filter, or a libtest flag after a second `--`, is refused; doctests are not run. The command exits `0` when every test passed and `101` otherwise.

  `@variance-authority/sense` exports `recordCargo`, and its native addon reads `.rs` files as modules whose regions are their functions, and reads the profiles with no `llvm-cov`.
- d8fc22e: `ask classify` ends with the source files the request names, each with up to eight functions and classes it declares, exported first, under a line saying they are the answer, or the answer to their own words when other words are left; an exported name is looked up for the files it names too; a word naming only tests or stories gives way to its declaring source file; under `--from` or `--to` only the files the start point reaches are named; a file with nothing to list gets a row saying why. The block reads the source index alone, so it holds in a checkout git cannot list. A word that names a file is no longer asked `orient --files`. `@variance-authority/sense` exports `declarationsOf`, what files declare read from the source index without a listing of the tree.
- 62c74b1: `variance ask classify` names a word shaped as an identifier — `ModuleLoader`, `child_process`, `utf8` — that is no package, entrypoint or published export by the lines `variance ask symbol --name` names as declaring it, as `declared lib/internal/modules/esm/loader.js:110`, and by the tracked file whose name before its first dot it is, as `file lib/child_process.js`. Ordinary source comes before tests, then the file more files import; three of each are shown and the rest counted, each in the package on the code map nearest above it, or in no package. A checkout with no manifest is no longer answered with the map alone. A plain lowercase word is never looked up so. The workspace tree gains `importers`, how many files import each of a list of paths, and `@variance-authority/sense` exports `filesNamed`, the tracked files named by a base name.
- 2e70b99: `variance covering` answers in text a page at a time. A whole file names each test file whose cases called into it once, the most cases first, with its case count, instead of listing every range with every case under it. The ranges no case called into are one line per state; a range is named only when it has something of its own to say, such as lines that moved or text written over since it ran, and the regions no case entered are said once for the file. A line or a function keeps its file rows, nearest first. Either shows ten test files and three cases under each, counts the rest, and ends with the question that asks the next page, spelled whole; `--limit` and `--offset` page it as they page every `ask` listing. On a module 40 test files enter, the whole-file answer fell from 544 KB to 9 KB. `--format json` and `--format refs` name every case, so they refuse `--limit` and `--offset`; a whole file's JSON now also carries `files`, the same test file rows, and a case that only loaded the module on one range but called into another is counted as a caller.

  The `record of "<suite>"` line a checkout's own record writes names the latest state its runs landed over and counts the distinct test files of the earlier ones, instead of naming every state, so it no longer grows with every local run.

  In `@variance-authority/mcp/tools`, `nextPage` takes the question a caller can spell at a given offset, and then names that whole question as the next page instead of the bare `offset`.
- cafa7c9: `variance ask not-run` names each check a Playwright test declared and an attempt passed without executing: `expected check <id> did not execute in case <name>`, with the file and line of the case and its project, so a test that passed without its check is told apart from one that checked. A test declares a check with the annotation `variance:check` and runs it as a step of the same title. The reporter records the checks each attempt entered and the scope the run was asked for — projects, `grep`, shard — and a run stopped before Playwright ended it names no check missing.
- 6309f47: `variance ask orient --files <file>` lists what each file declares at its top level, from the source index: the line, the kind, the name, and `exported` when an export of the file binds it. A class's, an interface's or a type's members follow it, one row per line that declares them. Members are read from JavaScript and TypeScript only, and a file in another language says so. A file shows at most 40 declaration and member rows, and one line counts the declarations and member lines it left out. A file the index holds without its declarations says so, rather than reading as one that declares nothing. The MCP `orient` tool gives the same answer, and `orientAround` in `@variance-authority/sense` returns the declarations beside the packages and external dependencies.
- 6e4ecc9: `ask search` and `ask symbol` take `--limit`

  `--limit <n>` sets how many rows each list of the answer shows, so a cut list can be read whole. MCP clients pass it as `limit` to `docs_search` and `docs_symbol`. Without it, each list keeps its own cap. For `search`, that is 40 published names, 20 installed ones, 25 of each other kind, and 15 loose or described ones. For `symbol`, it is 5 declarations or members of each kind, and 100 installed declarations. `--format json` applies the same caps.

  Every line that counts the rows left out now says that a higher `--limit` shows them. In `symbol` it keeps what it counts: "2 more declarations of `keyOf` not shown." now reads "2 more declarations of `keyOf` not shown; a higher `--limit` shows them.". In `search`, whose lists are headed, "24 more matches not shown." now reads "24 more not shown; a higher `--limit` shows them.". Without `--limit`, the rows and the counts are unchanged. When `ask uses` finds no declaration of a member, its list of the containers that lack it takes `--limit` the same way.

  `@variance-authority/mcp/tools` exports `notShownPast` and the `Rows` a cut line names, and `notShown` takes `rows`.
- 82b3404: `variance select` charges a test that last ran at an earlier commit only what changed from that commit to the tree. A branch that merges the commit a test last ran at, after a later run on the branch, used to select that test for every file the merge brought in, and to charge a change the test had already run again when the branch edited the same file after the merge. A file the checkout holds exactly as the test ran it now charges nothing. Every change is read to one tree of the working state, written once per selection, and that tree now holds an edit of the same size made in the second the file was staged, which it used to take for the committed text. The tree's objects are written to a scratch store that goes when the selection ends, so a selection leaves nothing in `.git/objects`, while a blob a partial clone fetches for it stays, and when git cannot write the tree, the note quotes what git said, naming the path it stopped at.

  When a newer mainline snapshot drops a checkout's last run, which ran off its line, the record now names the snapshot's commit, where its rows were cut, in place of that run's, which none of them ran at; a test kept from an earlier run stands where that run left it.

  The checkout's read-out says a run was made with uncommitted edits without the id of the tree it named, which git cannot open.
- fa7ed19: `variance ask symbol --name a,b,c` answers each name in the order given, the way it answers one name, with a blank line between the answers. A name nothing declares gets the answer it would get alone, in its place, and the other names still answer. A list in which no name is declared is refused the way one such name is refused. The MCP `docs_symbol` tool takes `name` as a list of names and answers it the same way; its schema also advertises one name as a string, so a client that checks calls against it still sends `{ "name": "PaymentRetry" }`.

### Patch Changes

- 99f3ac3: `variance ask classify`, and `docs_classify` over MCP, rank the areas of the tree a request's words point to after its entities, ten at most, best first: a directory of at most 500 tracked files, scored by the words its path, its files' names and the top-level names its files declare, exported or not, hold, a word held by fewer areas counting for more. Each area names the package on the code map nearest at or above it, with that package's area and layer on the code map. A request that names no declared name, as most do, still points somewhere, and `search` is asked next from the best area that declares a name, or from the start point the asker said. `--from` and `--to` rank only the files a start point reaches along the imports: in a monorepo of many products, a product's folder and the shared code it imports, in a nested workspace whose members reach beside its directory as in any other.

  `saysStartPoint(input)` says whether a call named `from` or `to`, the `wants` of every tool that takes a start point. `saturation(held, length, total, rows)` is the BM25 saturation of a term's count in thousandths, which `search`'s described rows and `classify`'s areas share.
- ae732b1: `variance ask discover`, `intersection`, `grep`, `uses` and `symbol` answer in fewer lines and say each fact once. Each answer opens with the answer: `673 files in all of them, nearest first:`, `15 matching lines in 4 files, nearest first:`. `discover` gives one row per file, with its import counts before the path; the chain tail every row shares is printed once as `chains end: …`. `grep` lines and `symbol`'s `Members:` share one grouping: a file with one line is `path:line: text`, and a file with several is its path, then `  line: text` under it. A `uses` row under a heading that already names its package or its file leaves the package off. A `symbol` local name whose declaration the answer already gave says so in one line instead of answering it again. Notes come on trailing `note:` lines, before the paging line and the snapshot.
- bc5b496: `variance ask discover`, `grep` and `intersection` take `--offset` (`offset` over `serve` and MCP). When an answer has more rows than its page, it ends with how many remain and the offset that shows the next page, ``2023 more not shown; `--offset` 50 shows the next 50.``, instead of pointing to a higher `--limit`, which showed the whole list again. A page that does not start at the first row says which rows it shows, `Rows 51–100 of 2073.`, and an offset past the last row says so. `ask grep --test` pages each suite's ran, not taken and written lines as one list. `ask stack` writes the same lines, so over `serve` and MCP it names `offset` rather than `--offset`. Questions whose answer holds several lists, such as `symbol`, `uses` and `search`, keep `--limit`.
- a193258: `variance ask search` answers in fewer lines. When the repository answers, the installed names and the packages that describe your words each use one line with up to five names; a larger `--limit` shows more names while keeping those lines compact, and the line saying no installed name matched is left out; a suite whose recorded cases were not read is reported on one line, and only when the repository answered with no row; the near-match and loose headings are one short line; and an answer holding a row of this repository ends with `Next:` and the question for its first declaration, or for its first recorded test case when no declaration answered, spelled as you ask: a command in the shell, a tool and its input over MCP. Each list shows at most 20 published rows and 10 of every other kind unless `--limit` says more.
- 0a67b22: Exclude binary payloads from `ask grep` and `ask discover --text` results, including matches collected before binary data is detected. Keep BOM-encoded text searchable and apply the same rule to files read from disk or Git objects.
- 008ce13: Keep exact-name classification focused on its direct questions

  `variance ask classify` skips lexical area ranking when every query word is
  recognized and no `--from` or `--to` is supplied. Package, entrypoint and export
  follow-ups remain available. Queries with unrecognized words and explicit start
  points retain area ranking.
- fcdde76: `ask classify` names the file that defines a declared word, not a file that only destructures it from another: `symbol` reports such a top-level name with kind `[binding]`, and classify's named-file block leaves those lines out. A word only bound, and defined nowhere, gets no declared file. A parse read back from a kept index no longer drops a JavaScript file that declares a top-level `let`, `var`, `using` or binding.
- 3a00133: The agent skill shows how to intersect a task's product label and version or state as source-text questions, then follow imports to related responsibilities.
- 7044b21: Print discovery paths once per evidence group

  `variance ask discover` prints each file as a heading, with line numbers and
  evidence text beneath it. Numbered evidence lines no longer repeat
  the heading's path. Matching, order, limits, counts and warnings stay the same.
- 71a1b02: `variance ask discover --imports <file>#<name>`, and an `intersection` crossing it, no longer read every file's names when each `imports` and `exceptImports` operand is a name out of a repository file: the source index answers those alone. On a generated 264,000-file monorepo the question took 0.5 s and 1.6 GB peak instead of 7.5 s and 4.9 GB.
- 70ef974: `discover --imports`, `--declares` and their `--except-` sets are answered by one pass over the source index's parses, on every core, rather than by building every file's names for JavaScript to filter. A file is turned into a row only when it matches. A `--declares` pattern is now read in the syntax of Rust's `regex` crate, which has no lookaround or backreferences; a pattern it cannot read is refused with its reason.

  An MCP host that hands `discover` the tree and the checkout now gets its name sets answered, and so do `variance serve` and the help server, which hand it the published index their generation was read off through `serve`'s new `sourceIndex` option; before, they were refused because no names were read with the tree. A tree read under some directories answers its name sets from its own files only.

  `namesFilterOf` is added to `@variance-authority/sense`, and `readSourceParses` with `IndexedParse` is removed. `@variance-authority/mcp` no longer exports `readIndexedNames`, `namesOf`, `DeclaredName`, `FileNames`, `ImportedName` or `SourceNames`, and a tool invocation carries `sourceIndex` — the index the tree was read from — in place of `names`, and a `Tree` read by `readTree` names that index as `index`. `@variance-authority/help` replaces `readGenerationNames` with `generationSourceIndex`, and `readNamedTree` no longer takes the question's input.
- 0d30371: `ask orient --files` shows three declaration entries per external dependency
  and counts the rest. Its printed `--declarations` command expands every entry
  without changing import evidence or the index.
  The expansion is spelled for the calling CLI or MCP surface; standalone CLI
  boolean switches are read from the shared question schema.
- 2a06e29: The skill opens with one table of source questions — `classify`, `orient`, `search`, `symbol`, `uses`, `discover`, `intersection` and `grep` — each with what it answers, an example and a link to its own complete reference. A focused orientation reference shows how to cross a known import relation with a path, declaration or text predicate instead of listing every importer with `uses`, whose `--from` sorts rather than filters.

  Recording-gap repair and the golden paths load from their own references when those questions arise. The gap reference follows the run each gap names, including Deep stories, partial test files and whole-suite selection.

  The MCP reference documents `docs_discover` support for declaration patterns and module-name import filters.
- 544416a: Route feature orientation directly from candidate names to their source and
  relations. Clarify source grep, import reach, runtime path loaders and examples
  that represent the requested data state.
- 80c3fa8: Intersection answers now label near and loose search candidates for each operand. File-set producers can supply a qualification that composition displays with their evidence. Candidate membership and pagination are unchanged.
- 3f156b3: Count private top-level declaration names in `ask classify` vocabulary lengths,
  including names unrelated to the request, so changing export visibility alone
  does not favor an area with the same declaration names.
- f524a0a: Keep the same search candidates inside an intersection

  `variance ask intersection` now retains the files found by every evaluated
  section of a search, including private declarations, members, nested functions,
  import aliases, recorded test names and described or loose candidates. Matches
  beyond display caps and other matching files of a grouped name remain eligible.
  The search's scope, matching rules and standalone output stay the same.
- 882b34e: Keep installed and describing-package names compact when repository matches are present, including when `--limit` is supplied.
- d892bd2: Answer source searches without a speculative candidate pass

  The CLI and help binary count published importers lazily during the requested
  search, using the workspace value already opened with its search index.

  `readSearchForAnswer` returns that value as `help`. Callers using the removed
  `SearchReading.value`, `ValueRead`, `countingShown` or `ShownCounting` API should
  use `reading.help` and `importingOf(reading.help, root)` from the tools export.
- 2880c9a: `withTestSelection` takes `record: false` on Vitest: the run selects and places its files from the record as a recorded run would, and instruments, writes and lands nothing, so a second configuration, such as one that shares modules between files, runs the same selection without a second record of it. A file whose cases the selection cuts runs whole.
- 709f442: Show how to find connecting imports between two known files in the code-orientation skill.
- cafef5f: `variance index --wait`, and `variance index` in CI, now make the code map, the journeys, the dependency lexicon and the questions in the same process of their own a workstation's `index` starts, and wait for it to end, rather than making them in the process that walked the source index. Their memory is no longer added to what the walk holds: on a cold run over a checkout of about 200,000 files, on an M4 Max with 64 GB and Node 24, the walking process's peak resident memory fell from about 2.3 GB to about 1.8 GB. The run takes about a second and a half longer, because that process brings the index up to date before it starts. The lines printed and the exit are the same; that process's lines are also written to the log beside the index, and its progress goes to stderr as it comes.

## 0.34.0

### Minor Changes

- 16b1d59: A release that changes the source index's format can start from CI's index

  A share takes `sourceIndex`, off by default. When it is `true`, `variance share --suite` on a mainline also publishes the source index CI built, as the entry `source-index-v<format>` beside the record, each segment cut into pieces of 32 MiB that are the entry's images. The share stores an image once, so a commit sends only the pieces no commit before it sent: the segments its update wrote. The names of a segment's pieces are kept beside the index, so a commit hashes only the segments its update wrote too: on Firefox, a commit after the first carries its index in 3 ms rather than 0.8 s. No segment is too large to publish. An update over an index a release in another format wrote fetches that index as it starts, while it lists the checkout; the mainline's record never waits for it, and when another checkout's index of this release opens, the update starts from that one and drops the download without waiting for it, even when the share never answers. The update then reads only the files that differ from it. Every command that updates the index says on stderr when it starts that download, and why it placed none when the share holds no index in this format or it does not check out; `variance index` names the index it fetched. `updateSourceIndex` and `publishedSources` take a `fetch` callback for this, and the update's result has the fetched index as `fetched`. `carriedSourceIndex`, `placeSourceIndex`, `SOURCE_INDEX_PIECE`, `fetchedSourceIndexPath`, `processAlive`, `sourceIndexChain` and `sourceIndexWrittenIn` are exported; `fetch` is given a `signal` that aborts when another checkout's index fits. The index is about the size of the parsed checkout: on Firefox, about 200,000 files, it is about 2 GB, or 0.7 GB compressed.

  A `LineCell` says with `imagesShared` that an image stored for one line is there for every line, as the directory, HTTP and memory cells do; a mainline's commit is then kept without its images sent again.
- 2794c66: `variance ask` and `variance-authority-help` answer a source question from the generation `variance index` last published, at any age, and do nothing else: they no longer look at the files an answer rests on, refresh a generation over an hour old, or build one when none is published. After an edit, run `variance index`, then ask. With no generation, a question refuses in one line that names `variance index`. `ask discover` and a report question's start point read the file tree and its names from that generation too, instead of scanning the checkout. On Kibana, `ask symbol --name HttpServer` after a one-line edit to the file that declares it went from about 6.6 s to the unedited time. `--just-answer` leaves both commands, since it is what they now always do; `variance serve` and the help server keep it and their one-hour reuse. `--changed-file` and `--taint-file` still ask for a new generation by name.

  `refusalFooter` in `@variance-authority/help` takes `(at, unseen)`: its `caught` argument was always undefined once `ask` stopped looking again.

  `readGenerationNames(help, root, index?)` in `@variance-authority/help` reads every file's names off the source index a published value was read from, spelled as its tree spells them, including a workspace whose members sit beside its directory.
- d175ab8: A faint region is drawn apart from a strong one. The diff image paints a changed
  pixel short of `STRONG_GRADE` pale red rather than red, the HTML report draws a
  faint region's box dashed and lighter, and the run's JSON carries each region's `grade`.
  `raster` exports `isFaint(grade)`, the one test of faint that the picture, the
  report and the verdict sentence share.
- 9ea65e9: `variance janus --since <ref> --file <path>... -- <command>` runs a command with each named file rolled back to its text at the ref, in place, so the old tests run on the new code with nothing checked out. Each file must exist in the checkout and at the ref: janus rolls back changes in existing files, and neither adds nor hides one. A run that never read a file it was served fails and names it.

### Patch Changes

- a882c35: A checkout with no source index it can stand on — none yet, as in a fresh worktree, a damaged one, or one another release wrote — starts from another checkout's index of the same repository and reads only the files that differ from it, rather than reading every file. `variance index` names the index it started from, and the update's result carries it as `from`. A record from the other index stands only where nothing in it was parsed, or where the parse store holds the same parse of that blob. The other checkout may have parsed bytes it edited after git named them, so any other record is read again. With no index in any checkout, every file is read as before.
- 4d81728: A run that writes the diff images draws them from the pixels the comparison decoded and the rows it paired, instead of decoding both images and aligning their rows a second time.

## 0.33.0

### Minor Changes

- 8d67263: A runner's seam can cut its selection to a ceiling of recorded test time, taking the changed files' own tests first and the importers in order only when a distance is asked. It only ever skips more, names what it left, and cuts nothing from a selection that declined to narrow. This repository's edit loop sets it; it is not yet offered to adopters.
- 90114df: A case times its statements under Vitest, Jest and Rstest: every line of the
  test its body ran keeps its time in microseconds on the real clock, with a
  loop's runs summed and hooks left out. `variance ask slowest-tests` prints the
  slowest of them under each case it lists, with its share of the case.
  `cadence: false` turns it off, and a record written before it reads every case
  as untimed.
- ae9262c: `ask symbol --line <file>:<line>` ranks the declarations of a name by how closely the tests that entered each match the tests that ran the line. The ranking is overlap of recorded tests and does not establish which declaration the line called. Declarations entered by the same tests are marked tied. A line no recorded test ran, and a recording that cannot place the lines at the commit it ran at, say so and answer as without `--line`.
- 08f6331: `variance ask ran --story` shows what each function of a live execution was handed

  A server head started with `VARIANCE_AUTHORITY_STORY=1`, beside `VARIANCE_AUTHORITY_JOURNEYS` and a watcher, now tapes each execution it reports to the watcher and sends its story with the account: the functions entered in order, their branches, and `» handed name=value` for the arguments each was handed, spelled as a test story spells them. It shows arguments only, never a local or module variable. Two requests that run at once are taped apart, and a request whose promises run on after it settled is told again with only what it ran since. Without the variable nothing is taped and nothing changes.

  `variance ask ran --story` (`variance_ran` with `story: true`) prints those stories in place of each execution's regions, a step drawn as `variance story` draws it, with what the tape lost said above it. Asked of heads that told none, it says no head was started with `VARIANCE_AUTHORITY_STORY=1` and lists the regions as before.

  `variance ask` takes a true-or-false tool argument as a bare flag. The watcher keeps the first 8 stories a head sent of an execution, up to 1 MiB, as `stories` on that head, and counts the rest as `untold`. `@variance-authority/sense/story` exports the reading `variance story` draws a route by, so both draw a step the same way.
- 77bdb72: A name not found, and every other refusal of a source question, is answered from the generation the question read. It no longer rescans the checkout, rebuilds the dependency lexicon, or publishes a new snapshot first. Before this change, `variance ask symbol` or `ask uses` for an absent name took about ten seconds on a checkout of a hundred thousand files, and now takes about as long as a name it finds. When that generation was made before the question, the answer's last line says the checkout was not compared with it. A function written since then is reported missing until `variance index` runs or `--changed-file` names its file. A found answer whose files changed since its generation is still asked again of one made now, as before. This holds on `variance ask`, `variance serve`, `variance-authority-help` and its server. A server holding a generation, `variance serve` or `variance-authority-help`'s, reads the generation `variance index` published since on its next call, on the same connection and under `--just-answer` too, so the name is found without restarting it; seeing that one was published costs a read of the published value's head.

  `caughtUp` no longer takes a lexicon root, and its `again` reads a generation made now with no argument. `madeBefore` says whether a refusal's generation predates the question, and `readAgain` whether a server reads the workspace again before a call: when it holds nothing, a newer generation was published, or, without `justAnswer`, the one it holds has expired. In `@variance-authority/mcp`, `serve` hands `again` only an answer that `outlived` flags, never a refused call, and `answered` receives when the request started.
- 6fcac83: `variance coverage --session <name>=<path>` sets V8 coverage you exported from your own browser or Node run beside the record, function by function, and lists the functions a session ran that no recorded case entered. `--served <dir>` places a page's scripts.
- a51c08d: `variance carry restore --transform jest [--shard <k>/<n>]` also names Jest's transform cache for each declared suite whose project resolves `jest-config`: `transform-<suite>-path` is Jest's default `cacheDirectory`, and the key holds the suite, the shard and the ISO week, so a new week starts from an empty cache. A restore without `--transform` prints what it did before. `Variance-Authority/action/jest-cache` is that restore as one step before a shard's tests, and the cache action saves it on the week's first green run of that shard.
- 5147428: A story run keeps each change a test line made to the page as one line of text: the node added, removed or changed, with its role, id and name, the component that rendered it and the React commit that wrote it. `variance story --page <text>` answers when something appeared or went with one row per change that holds the text, however large the page, and `--compare` sets apart a change that lands at another commit on the failing runs. What a field holds is never written.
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
- b6f75d6: `ask grep --from` and `--to` walk the imports `variance index` resolved

  A scoped `ask grep` drew the import graph of the whole checkout at question time: every tsconfig and manifest read, every specifier resolved, every mock of every test resolved, to search the few thousand files a start point reaches. It now walks the source tree `variance index` publishes, and only ripgrep's search costs the area. On Kibana a search from one file whose area holds 14,686 files went from 10 s to 0.6 s.

  The published tree carries the modules a test loads for real beside its mocks (`vi.importActual`, `jest.requireActual`, a factory's `require`), resolved when the tree is published, so `ask uses`, `ask symbol` and `docs_search` with a start point reach them too, as `ask grep` did. Its format version moves to 2, and a tree published by an earlier version is read again.

  A `grep` answer now names the generation it was read from, and is asked again of the checkout as it is when a file of its area changed since; a file that just began importing into its area, or was written under a folder it starts from, waits for `variance index` or the hour.
- 734e044: `variance ask grep --test <file> [--name <words>]` searches only the files one recorded test entered, and marks each matching line as ran, or not taken with the branch or function the test did not enter. `testsRan` in `@variance-authority/sense` reads the same answer from the recording.
- 33fc032: Use `variance layers --package <name>` to list an entry package and its transitive repository dependencies. Repeat `--package` for several roots; shared dependencies appear once. The answer includes the selected roots and package and layer counts. Without roots, the command lists the whole repository as before. Root selection cannot be combined with `--against`.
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

### Patch Changes

- 7cf4bd3: A Playwright story names the requests each line of the spec sent, each answer
  that came back on it with its status, and what was still out when the line
  ended, by method and path alone: `sent POST /api/order, GET /api/price`,
  `POST /api/order 201`, `still out GET /api/price`. The query and the body are
  never written. `@variance-authority/playwright` exports `awaitedRequest`, the
  test both its arrival watch and the story apply to what a page sends.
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
- 615030d: `select --ran-at` runs a test a change the mainline landed and took back reaches

  A pull request's check ran on its head merged with the mainline of its day, which may have held a change the mainline landed after the fork. When the mainline then reverted a change, in whole or in part, the net diff from the fork no longer showed it, so a test both the pull request and that change reached was skipped as one only the pull request reached. The mainline's side now also reads every file two or more of its commits since the fork changed as it stood after each of those commits, by its lines or, for an install file, by its packages.

  `firstParentChangesBetween(root, from, to)` lists what each commit on `to`'s first-parent line that `from` does not hold changed.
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
- 4417f78: `variance index` says when it kept the code map and the questions because the index and the manifests did not move, as it already did for the journeys and the dependency lexicon: `questions: kept at <time>, because …`. Each keep is checked before the read it would spare: the code map against the index's manifest alone, before any segment of the index is read, and the questions against the head of the store they were published to, before the store is opened. `publishWorkspaceFromIndex` returns `{ generation, kept }`, where it returned the generation. A store whose file is not the length its head declares, such as one cut short, is published again rather than kept. `publishedHead` takes the checkout's root before the index, and answers only for a store that root published and whose file is whole. An opened segment says the length its header declares.
- b8eb2c1: The READMEs and the `variance-authority` skill say that the source index does
  not yet read framework file formats or bundler-only aliases: Vue and Svelte
  single-file components are not indexed, the files an Angular component names in
  `templateUrl` and `styleUrls` are not linked to it, and an import alias declared
  only in a bundler's configuration does not resolve, where one declared as
  `paths` in a `tsconfig` does.
- d960d9a: The `variance-authority` skill tells an agent to name code with `search`, `symbol` and `uses` before opening files, and to account in its change for every file `uses` lists for a name it changes.
- d1cd471: One question opens the source index once. `variance ask symbol` and `variance
  ask search` about a name declared in many files read, checked and opened every
  segment of the index again for each declaration they followed; they now do so
  once per answer, however many readers the answer asks. On Kibana, `ask symbol
  --name mount` drops from 5.3 s to 2.9 s, `ask search --query mount` from 1.1 s
  to 0.56 s, and `docs_symbol` to a warm help server from 4.1 s to 2.0 s.
- 80bea52: The edit loop's budget takes a changed file's own tests first, and a test is now a file's own only when it enters it: a test that imports the file beside another module that imports it too is ranked as an importer. `TestDistance` names the changed files a test enters as `enters`, and `select --json` carries it.
- 339ac5c: The skill's recording options give what each `mode` adds to a public suite's run, measured against classic coverage on the same suite.
- fff29dc: The `variance-testing` skill says what to do with each mark of the review a
  pull request gets: code the change wrote that no case ran gets a test or is
  deleted, and code nothing can reach is deleted rather than kept untested.
- d46e8f3: Remind testing agents of differential comparisons, temporary scaffolding tests, white/grey/black box access, and choosing the right signal, boundary and time for an assertion. The testing skill presents these as opportunities with tradeoffs rather than a prescribed test hierarchy.
- ab53618: The bundled skills name every runner a command works under

  The `variance-authority` and `variance-testing` skills gave their selection, at-distance and story commands for Vitest alone. They now give the Jest and Playwright form beside it, the Rstest form where Rstest reads the variable, and say the mock API is the runner's own.

## 0.32.1

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.32.0

### Minor Changes

- f621404: A push to a mainline can publish its merge queue's record of the same commit as soon as it lands. `variance share --publish --from-queue <artifact pattern>` finds the latest green `merge_group` run of the running workflow that tested `HEAD`, downloads its matching artifacts, folds them over the mainline's record and publishes the result marked partial. The whole run's publish at the same commit replaces a partial entry, and a partial publish keeps a whole one, saying so. A checkout that read a partial record asks the line again, and moves its own record onto the whole one when it lands.
- 6ad2a9a: A merge queue's group of one now skips what its pull request already ran. `variance select --ran-at` skips every test file when HEAD's clean tree is the tree the tested commit ran, where it used to decline a pull request already up to date with the mainline. `variance shards --ran-at` counts shards from the same selection, and the runner seam reads `VARIANCE_AUTHORITY_RAN_AT` beside `VARIANCE_AUTHORITY_SINCE`.
- 12e277d: `variance ask ran --at <address>` and the MCP tool `variance_ran` list what an application used by hand ran: one execution per request no test drove, each with the regions it ran as `file:line name`.

  An application reports when its build places the probes, its request handler runs inside `collectJourneys().enter`, and it is started with `VARIANCE_AUTHORITY_JOURNEYS=1` and the watcher's address in `VARIANCE_AUTHORITY_VANTAGE`. A head given an address that is not an http address on this machine refuses to start; an empty address is read as none. `--name` and `--limit` narrow the listing, and `variance ask self` counts the executions a watcher holds.

  A question only a watcher answers (`self`, `run-signals`, `test-signals`, `waiting`, `ran`) no longer reads `variance.config.json`, so it can be asked where no visual suite was configured.

### Patch Changes

- 913de28: `variance share --publish <records>` publishes a run of the whole suite as that run's record alone. It no longer lays the records over the mainline's last record, so a test file, a case or a reading only an earlier run held is not carried into every later record. The merge queue's publish of part of the suite (`--from-queue`) still lays its run over the mainline's record, since what it did not run stands where it last ran.
- 8bf0826: An application whose framework owns the request can be watched without wrapping a handler. A head handed the application's tracing as `trace` (`sentry(Sentry)` or `openTelemetry(api)`) and started with a watcher's address reports each traced flow to the watcher under its trace id, so `variance ask ran` lists it with no `enter` call. The listing is one execution per trace: where a browser SDK propagates its trace, that is one per page view. An id `enter` named still outranks the trace, and a head handed `trace` with neither a watcher's address nor a parts target still refuses to start.

## 0.31.0

### Minor Changes

- 9d7fd93: `variance select --since <mainline> --ran-at <commit>` selects a merge queue's group of one by what both sides of its merge reach: a test file only the pull request's change or only the mainline's change reaches is skipped and named with the side that ran it, a lockfile change on either side runs what it reaches, and anything but a HEAD whose tree is that clean merge, by a merge commit or a squash, from one merge base and with a clean working tree, selects as without `--ran-at`, with a note saying why. A side reaches a test through the record's lines and through HEAD's imports; a side that changes a file the record holds nothing about or cannot place, reaches a file whose imports HEAD's graph cannot all read, or changes a file the merge holds under another path, selects as without `--ran-at`, as does a run whose source index cannot be brought up to HEAD. When the selection without it reads no record or already runs every test file, a note says `--ran-at` did nothing. `readByInstall` from `@variance-authority/sense/test-selection` says whether a path is a lockfile or a manifest.
- b795b34: `variance select --local` gives a smaller answer where the record cannot narrow. In place of every test file, it selects the test files that import a changed file, by the source index, or the test files in a changed file's package. stderr names which of the two it used and the test files it left, `--format json` carries them under `fell`, and the files left keep the commit they last ran at. Without `--local`, every reason still runs every test file.
- e752445: A Vitest or Jest shard of a selected run that was handed a record, by `carry receive` or `carry take --as-base`, now records the test files it ran and nothing else, as a shard of a whole run does: it lays no base under its run, selects from the record it was handed, and a shard that runs no file leaves no record. A selected shard handed none records over the record its checkout holds, as before, and records for itself rather than for the share. A handed shard that runs in passes, such as near tests and then far ones, selects and places each pass from the record it was handed, beneath what its earlier passes ran, so a later pass neither re-runs nor skips what the first one decided. A run is a shard by the runner's resolved `shard`, whether `--shard` or the runner's API, such as `startVitest` or Jest's `runCLI`, set it. A later pass runs only the files the record placed in its range: a test new since the recording, and every file of a selection that declined to narrow, runs in the first pass alone, so no file runs in two passes or lands in two shards. A seam reads that set from the new `only` field of `SuiteSelection`, which `kept` honours. `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE` names the hops of every pass a shard runs, such as `0-`: each pass then places the files of all of them as one and runs its own of that shard's part, so its passes together take the part the plan priced rather than the heaviest part of each pass. Unset, a pass is placed alone. A seam reads that placement from the new `placing` field of `SuiteSelection` through `placed`, and `selectSuite` takes it as `placeAtDistance`. `variance share` folds the parts over that record, and a test file or case no shard ran keeps the row it had. Before, a selected shard laid its run over the base it was seeded with, so two shards each carried the other's base rows and the fold refused them.

  `variance carry take <dir> --as-base` lays a pull request's last push where `carry receive` laid the mainline's read, for a shard: it selects from the record the plan counted, and its own record still holds only what it runs. It refuses to run before `carry receive`. `carry take <dir>` without it now re-bases each record it takes on a mainline published since the push, as reading it would, and writes those bytes back to `<dir>`, so a shard that takes the same directory reads the record the plan priced.

  An upgrader whose shards carry a pull request's last push adds `--as-base` to the shards' `carry take`. A run that is not sharded records as before, and a `share` that folds shards reads the new records as it reads a whole run's.

### Patch Changes

- dbeeedb: The skill's step that publishes the mainline's record runs `npx --no-install variance share --publish`, which finds the installed CLI in a workflow step, where a bare `variance` is not on `PATH`.

## 0.30.0

### Minor Changes

- fd43167: `variance coverage --packages` gives each package one row of coverage over its own regions, parted into what its own tests ran within one import hop, what only its own tests further away ran, what only other packages' tests ran, and what nothing ran, with a column per kind of suite of what its own tests ran, an `all` row over every package, and a line counting the regions that ran before reach, which are in the coverage and in no part. A package's coverage no longer counts its test files as its code. `coverageByOwner` takes the walked hops and counts `kinds` and `near` per file over the file's own package's tests, and `kinds` is absent when a counted suite has no kind; `withoutTests` leaves out the modules a suite runs as tests.

### Patch Changes

- edc6d7d: The README and the skill print `variance`, the command a package manager runs from the install, where they printed a runner that fetches another package when the install is missing.
- f6adc0a: The skill's `ask grep` section says the query is a ripgrep regular expression, and how to match a literal.
- 6382f07: An index of a directory or a worktree no longer parses again the modules another root in the same cache has already read. The cache keeps one parse store, keyed by a module's bytes and how they are read, that every root reads before it parses, and the cache prune reclaims the parses no root names.
- d3f353a: A parse of a tracked file enters the shared parse store only when the bytes it was made from are the blob git named for that file. A checkout whose file differs from its blob without git saying so — edited under `git update-index --assume-unchanged` or `--skip-worktree`, or changed after the listing was read — keeps that parse in its own index, so another checkout of the same blob no longer takes imports the blob does not have. A blob one checkout read as other bytes at any of its paths is not offered from that checkout at all, and a module read with `packs: false` is not offered. Parses read off disk whose bytes are the blob are still shared.

  A worktree's source index is built from nothing instead of from a copy of its primary checkout's index, which carried records of bytes that were not the blob into a clean worktree. Its first update reads every file and still parses none the primary checkout's update put in the parse store. `updateSourceIndex` no longer takes `primary` or answers `from`, `primarySourceIndexPath` is removed, and `variance index` in a worktree prints `source index built:` as in any checkout. An index named in the checkout's own cache directory, such as the one `variance docs` keeps for a workspace whose member list reaches beside its root, now reads the parse store too.
- 7ee12a1: A checkout that is renamed or moved with its cache inside it keeps its recording: `variance covering` and `variance select` still read it there, and a prune leaves it. A worktree keeps its own when its primary checkout is still where it was as seen from the worktree, moved together with it or renamed beside it. The cache names a checkout by its path as seen from the cache directory, where it named it by its absolute path. A recording written before this release is not carried over, so the first run after the upgrade records afresh, and the directory the old recording sits in stays until you delete it or its checkout is gone.
- 2c7aeac: `variance share --suite <name>` names the checkout's own record when that record keeps no cases. The mainline's record is not laid over a record the checkout already holds, so the line names that file, says the mainline's record was not laid over it, and says to delete it and run `variance share --suite <name>` again to take the mainline's. It no longer says the base record was read without its case index, which it now says only when the record it laid keeps none.

## 0.29.0

### Minor Changes

- 03ea5d0: `Variance-Authority/action/review` takes `comment: 'false'`, which uploads the review and the badge's figure as the artifact `variance-review` instead of posting, and `from: variance-review`, which posts the comment, marks the diff and pushes the badge from a job that checks nothing out and runs none of the pull request's code. The job that runs the tests then needs `contents: read` alone, and the write token lives in a job no test can reach. One job with both still works.

### Patch Changes

- 127ea3f: The `variance-authority` skill says which files `variance` answers from: `symbol`, `uses` and `search` from the files its index parses, and `ask grep` from the files its start point reaches along the imports. A YAML, JSON, Markdown or shell file outside them is text, and the skill sends it to `rg` or `git grep` alongside `variance`, since an empty answer says nothing about a file `variance` did not search.

## 0.28.0

### Minor Changes

- 5d576bc: `variance doctor` names each suite the root `variance.config.json` declares, with its kind, and says whether a run has recorded it: this checkout's own record, the mainline's as last fetched, or the primary checkout's, with the file. A suite no run has recorded says what writes its first record. The exit code does not change, and nothing is fetched. `@variance-authority/sense/test-selection` exports `nearestRecord`, which says whose record a reader opens.
- 838f5d1: `Variance-Authority/action/review` takes `test`, your test command: it restores the named suite's record and the pull request's last push from the runner cache, sets the mainline's record aside, runs the command, reviews against it, and saves what the tests ran, so a unit-only job is checkout, install and one `uses:` with `suite` and `test`. A red test still reviews and saves, then fails the step with the test's exit code. Without `test` the action reviews as before.

### Patch Changes

- 67f8700: The `variance-authority` skill names six golden paths — make CI faster, review
  a visual change, review a pull request, keep a test suite lean, orient a coding agent in a codebase,
  and find out why a test failed or hangs — with the references that cover each
  path's steps on the site.

## 0.27.0

### Minor Changes

- 614a696: `variance coverage --format badge` prints the share of regions the text output leads with, every suite together, as a shields.io endpoint: `{"schemaVersion":1,"label":"regions run","message":"90.3%","color":"blue"}`. With no region counted it prints nothing and exits `2` with the reason. The review action's new `badge` input publishes that file on a push to the default branch, as the one file of a parentless commit at `refs/badge/<branch>`, for a public repository's README badge; the job needs `contents: write`.
- 540a584: `variance job --suite <name> -- <command>...` runs a command under `strace` and
  records what it read and wrote, in any language, for a suite of the new kind `job`.
  `variance select --suite <name>`
  selects the whole job from that record: a change to a file it read selects it, and
  a change to a file it only wrote does not. A job with no record, an incomplete one
  or a failed command runs. `--complete-on <exit>` names an exit that still means the
  command ran whole.
- 7fa6a7a: `variance carry keep` keeps beside the records, in `commits.bundle`, the commits they name that `origin/<base>` does not hold, such as the merge `carry merge` made, and `variance carry take` reads them before fetching the rest by name, so a workflow that merges a pull request itself no longer fetches its merges before `take`. `take` removes the suites it left from the directory and names the ones it took in `taken.json`; a later `take` over that directory, in another job of the run, exits 2 when it cannot take one of them.
- b25d306: `variance carry merge <commit>` stands a pull request's checkout on its head merged into the commit the mainline's record was made at, so `select` and the review measure the pull request alone. It reads the head from the pull request's event, or from `--head <sha>`, and makes the same commit in every clone: the parents, the author, the committer, the date and the message are fixed. Under `--format github` it prints `merged=` and `checkout=`. `--on-conflict stay` leaves a head that conflicts on the host's merge, where the default fails the step; a merge stopped by anything else always fails it, and every stop leaves the checkout where it was. `--expect <sha>` fails a job whose merge is not the one another job made. It replaces the git commands the sharing guide had a workflow paste.
- 7c87f4e: `variance ask containment` counts how far the commits of a window reached across
  package boundaries: the share that touched one package, and the share that
  edited a test in another package or in a test-only tree. Each figure is a count
  over its denominator, and `--format json` holds them all. MCP clients get the
  same answer as `docs_containment`.
- 6007f04: `Variance-Authority/action/review` marks each changed function no case covered
  on its lines in the diff, as a warning, up to the ten GitHub shows for a step,
  and says how many it left out.

  A review's JSON names the lines the change wrote in each file, as `written`.
- 89062c8: `variance report` exits 2 before it merges when the reports it is given are not every shard of one `--shard` count, and names what is wrong: `these reports are not one build: shard 3/3 is missing.`, a shard given twice, or shards cut two ways. `comment`, `ask`, `adjudicate` and `share --publish` refuse alike, since they read shards the same way, and a named report that is not there exits 2 naming its path rather than as a crash. The count comes from each shard's part beside its report, so no flag repeats it, and a `--shard` run that owns every file writes its part too. `Variance-Authority/action` takes the shards' reports as `reports` and merges, posts one docket, publishes with `share --publish` and exits 0, 1 or 2 for the suite in one step.
- 789023a: `variance review --fail-on-lost` exits `1` when a suite no longer runs regions its base ran, so a project can require that a pull request keeps running what its mainline ran. It reads the comparison `--coverage` prints; a suite with no base is said on stderr and does not fail. A file the suite stopped loading counts when the checkout still holds it and the mainline ran it, which `SuiteChange.departed.ran` names.
- 607f6d4: `variance review --fail-on-uncovered` exits `1` when a changed function holds
  code no case ran, and `Variance-Authority/action/review` takes it as
  `fail-on-uncovered`, posting the comment before the step fails, so a project can
  require the check. It reads the count the review prints, with no percentage. It
  exits `2` when the record does not hold the change, or when source changed and
  nothing shows a run of it. A changed file a run of this change did not load is
  named on stderr and not counted, whether its functions are new or edited.

  The review comment now says "did" and "no case ran" for a change any suite of the
  review ran as the tree holds it, where it said "might do" unless the named suite
  had: a project whose named suite is stale reads the firmer wording, with or
  without the flag.
- 348267a: A git share on GitHub Actions is reached with the step's `GITHUB_TOKEN` when the clone keeps no header for the remote, as a checkout with `persist-credentials: false` leaves it, so `variance share --publish` needs no git header or `GIT_CONFIG_*` variables from the caller: the publish step sets `env: GITHUB_TOKEN: ${{ github.token }}`. The token is offered only on Actions and only to a remote on the host `GITHUB_SERVER_URL` names, reaches git through its environment configuration and is written to no file; a header the clone or the environment already gives git wins. The review action hands its `github-token` to its publish step the same way.
- f76eb44: `variance share` in a repository whose root `variance.config.json` declares suites takes the records a CI run's jobs handed on, files or directories holding `suites/<suite>/coverage.bin`, and lands them over the mainline's record of each suite before it reads or publishes, so a sharded or sliced suite needs no fold of its own. Without `--suite`, it reads or publishes every suite the root config gives `"carry": "share"`, and a publish that could not publish one exits 2 and names each, as `not published: integration.`; under `--format github` each output is keyed by its suite, `commit-<suite>=`. `share --suite <name>` now lays the mainline's record into the checkout, and prints `based=true` when that record keeps its cases. `--collected` takes a directory holding one `<suite>.txt` per suite.
- 0f0d998: `Variance-Authority/action/images` deletes the images the action pushed under
  `image-ref-prefix` when the pull request closes, merged or not: one step, given
  the same prefix, in a job on `pull_request` `closed`. It deletes every project's
  ref for that branch and no other branch's, and skips a fork's pull request with
  a line. Without it, those refs stay in the repository after the branch is gone.
- 4461895: `Variance-Authority/action/review` runs `variance review --coverage` after your
  tests and posts the review as one comment updated in place, so a project with
  only unit tests needs no script of its own to put it on the pull request. Its
  README has the cache steps that give the comment a mainline record to compare
  with.

  `variance carry take` keeps the mainline's record it sets aside out of the
  change, in a project that does not ignore `.variance/`, and a review refused for
  naming no start says when the clone is shallow and how to check out every
  commit.
- 3e2f1db: The action takes `flakes: 'true'`, which runs `variance run --flakes`: every
  subject is read twice, whatever its verdict, and the check is red when one read
  differently twice. A nightly sweep is one action step on a `schedule`, with
  `comment: 'false'` and `report-page: 'true'`, after the setup the pull-request
  job already has.

### Patch Changes

- 7e7d00e: `variance` loads a command's modules only when that command runs. `variance --version` now loads 43 modules, down from 440. `comment --marker` loads 432, down from 915, and none of `distill`, `report` or `vantage`. `index --no-git` loads 274, down from 445.

  Two new subpaths let the flag parser load without its package roots: `@variance-authority/core/nearest` exports `didYouMean` and `nearest`, and `@variance-authority/sense/checkout-path` exports `checkoutPath`.
- 9b9a6ee: `variance select` names a file read without importing it as one for a `/// <depends>` in the module that reads it, where it used to send that file to `preconditions`. A `preconditions` entry is declared by every test the run records, so a change to a fixture listed there ran every test. The note on a file the suite's `ignore` matches now says what each declaration runs. The `variance-authority` skill's selection references say the same.
- facbe1c: `withTestSelection` for Jest, Vitest and Rstest refuses an entry in `preconditions` that cannot be read as a file when the run starts, before any test. The refusal names the path each entry resolved to, and says each entry is the path of one file. A glob, a directory or a missing file used to fail the run in the reporter after its tests passed. A command that runs no test, such as `jest --listTests`, `vitest list`, `rstest list` or `vite build`, is not refused, and neither is a run with no test file. A project's entries are read only when a test file of that project is in the run, so a project `--project` left out, or one with no matching test file, blocks no other. What the configuration listing the projects declares is read when any project has a test file in the run. Under Vitest, a command-line `--reporter` replaces the reporter that refuses it, so it is refused through a wrapped project with a test file in the run; a run of no wrapped project records nothing, and reads nothing. Under Rstest it replaces that reporter in any run and in `rstest merge-reports`, which then write no record and refuse nothing. Rstest cannot tell a run with no test file in a page or in a watch session, so it refuses those, and it reads a project's entries in a page or a watch session whether or not it has a test file. Rstest reaches a project through its wrap or by finding it written inline in the wrapped `projects`, so a run of nothing but an unwrapped project named by a path is treated like a merge, and records no coverage either.

  A file only a test writes, absent when the run starts, is refused too, where that run used to pass: write the file before the runner starts. So is a file global setup writes under Vitest, and under Rstest in Node, which announce the first run before that setup; Jest, and Rstest in a page, announce it after global setup and still accept one, and every test declaring that file is recorded incomplete and runs again.

  Under Rstest, `rstest merge-reports` and a run of nothing but an unwrapped project named by a path make no compiler, so nothing can refuse before their tests: each fails when they end, naming an entry those tests rest on that cannot be read, and writes no record without it.
- b2c6404: The documented workflow accepts a change by the tick in the pull request's comment, by a dispatch with `accept`, and by a push to `main`, with no label and no `gh api` step. `docs/placement.md` prints that job, and shows a committed store accepting by a dispatch with `accept` on the pull request's branch, through `commit-baselines`. The descriptions of `Variance-Authority/action`'s `accept`, `commit-baselines` and `to-accept` inputs name the tick and the dispatch instead of a label.
- 632bc86: A run with nothing before reach names the file `before` is written in, and the Jest wrap's documentation gives the same answer for its config.
- 9fa0ecd: `variance carry take` now prints `against-<suite>` for every declared suite a
  restore laid cases for, not only for the suites it takes, so a pull
  request's first push, or a push whose last record could not be taken, compares
  with the mainline.
- 4bbb2a1: `Variance-Authority/action`'s `commit-baselines` pushes the accepted images to the dispatched branch on a `workflow_dispatch` of a branch, as it does to the head branch on a `pull_request` event, so a committed store can accept from a dispatch. Any other run, such as a push or a dispatch on a tag, still exits 2, and the error now names the event and the kind of ref it ran on. A workspace off that branch is refused as before, and the error now names the branch to check out.
- e5205cc: `variance covering --function` puts the recorded functions that end in the name asked first in its refusal, so a method asked for by its bare name, as `isStarted`, names `FasteInstance/isStarted` before the rest of the file.
- 7029399: `variance run` and `variance report` with `--exit-zero-on-changes` still exit 1 when a subject could not be observed, an observation errored, or the report does not say what it skipped, and say so on stderr. Only a change becomes 0. Under GitHub Actions the line saying a change was suppressed is a `::warning::` annotation.
- 46f4160: `variance index` says in plain words that nothing has failed when it leaves its follow-ups to another process, and what a later command does if they do: it exits 2 with the reason. The line used to end in a clause about exiting "as the operator's" that a reader could not parse.
- 49fc965: `variance review --coverage --against <file>` compares the only declared suite with that base when no `--suite` names it. It used to drop the base without saying so.
- 33290d4: `variance journeys` and `variance share` with no `--suite`, in a repository that configures no project, take the only suite declared, and among several name them. They no longer ask for a `profile`.
- 1342d15: `variance ask symbol` no longer calls a name unpublished when its package declares an entry the reading could not follow to a source file, as a build output no tsconfig names. It says whether the name is published is not known.
- d948104: A run that names no suite now records into the only declared suite, as
  `variance covering` already reads it, and a reader that names none opens it.
  Among several declared suites both still stop. `onlySuite` is exported from
  `@variance-authority/sense/test-selection` for readers of their own.
- 5a19cbe: `ask orient` keeps a root package on the map beside a package nested in it, and its file count covers the root's sources. A root joins when its manifest has a `name`, it holds source, and it declares no workspaces, in `workspaces` or in the `packages:` of a `pnpm-workspace.yaml`. A root that declares workspaces stays out, and that repository's map does not change. `@variance-authority/package` exports `declaresWorkspaces(root)`, which reads what `members` reads and never throws: a declaration `members` refuses counts as declared.
- 019c6dd: `@variance-authority/store/durable` loads `@variance-authority/png` only when a baseline is written or read, so `variance --version`, `--help`, `index`, `select`, `ask uses`, `ask symbol` and `ask search` no longer load it before they answer. They still load `@variance-authority/raster`, whose error the store refuses a config's `baselines.path` with.

## 0.26.0

### Minor Changes

- 7040678: `variance carry hand <dir>` reads the share once for a run, and `variance carry receive <dir>` lays that read down in the run's other jobs. Every reader in a job that received answers with that record, however far behind the merge base, and neither the share nor a worktree's primary checkout is asked, so a shard re-run after your mainline moved selects what it selected the first time. `receive` removes the checkout's own record, which would otherwise stand in front of it. `receive` stops the job rather than ask the share when the directory holds no manifest or a record that does not read.

  `readMissedMainline`, `writeMissedMainline` and `MissedMainline` are no longer exported: `carry hand` and `carry receive` move that answer themselves.
- 7bf5390: The action's comment can carry a box. With `tick-to-accept: 'true'` and a workflow
  on `issue_comment` running `Variance-Authority/action/tick@v1`, a reviewer with
  write access ticks it and the check runs again and accepts, naming them in its log,
  its intent and the approval row. A tick from anybody else, or on a head the pull
  request has left, accepts nothing. Adding a label still works.

  `variance accept --by <name>` writes who accepted on the approval row, for a caller
  that knows.
- 50e29db: `variance comment` names the config's `project` in its heading, so two gates on one pull request can be told apart: ``## Visual variance in project `storybook` — 2 subject(s) need review``. A script that matches the old start of the heading, `## Visual variance —`, matches `## Visual variance` instead. `variance comment --cleared` prints what a poster writes over a docket once a later run finds nothing to review, under the same heading. An older CLI still renders and posts under the moved `v1`; only clearing a previous docket needs this version.
- ce9c20a: `ask grep` and `ask discover --text` with no start point now say how to name one, the file or folder you are working in, and no longer send you to `rg`. A start point that says the root, as `.`, `./` or its absolute path, is refused as the root, not as a path the tree lacks, and `refusalFor` now takes the tree's root as its second argument.
- 73a2b55: `variance ask search` finds what `ask symbol` finds: a member by its name, by `container.member` or by the doc above it, a function inside a function by its name, and an import's `as` name. A member's doc span is now in the source index, so the index format moves to 40 and rebuilds once. A search that finds nothing says what it read: ``No export, top-level declaration or member of a class, an interface or a type in this repository, nor the doc of one, nor a function inside a function, writes `x`.`` A script that matches the old `No name in this repository` sentence matches the new one instead. As JSON, the answer gains `held`, `aliases` and `membersUnread`.
- 5f412f2: `ask search` lists the recorded test cases whose full names hold every word of the question, as a word, the start of one or its stem, each with its file, so a test is found by its title however it was registered. The list is what each suite's last run wrote, and the answer says which suite's cases were not read and why.
- 6b21cfe: A tribunal says who it recognizes, and one command deploys one

  `INGEST_CREDENTIALS` and `REVIEW_CREDENTIALS` declare who a deployment recognizes, and every deployment runs that one policy. Reviewers sign in with GitHub, those who can write to `GITHUB_REPOSITORY` decide, and a decision carries the login that signed in; a body naming somebody else is refused. Workflows in `GITHUB_ACTIONS_REPOSITORIES` push with the token the runner issues, which `baselines.token` asks for with `{ "github-actions": { "audience": … } }`, so CI stores no secret. `VIEW=public` opens reading to an anonymous visitor and nothing else. `access` remains for Cloudflare Access and any SSO behind it. `REVIEW_TOKEN` is gone, and a script no longer decides: move a deployment to `github` or `access` before upgrading. `createTribunal` takes a `policy` in place of its two tokens, and `createTribunalRoutes` and `serveTribunal` take no `authorize`, `tokens` or `reviewer`: the policy replaces them. `Capability`, `authorizeFor` and `REVIEW_TOKEN_VARIABLE` are gone with them.

  `GITHUB_ACTIONS_BASELINE_REF` is required with `github-actions`: it names the one ref whose workflows move a baseline, and every other ref still pushes builds and reads the render cache, and writes neither a baseline nor the cache. The packaged Worker sweeps on a schedule; add `triggers.crons` to a `wrangler.jsonc` that predates it. The Node service takes `VARIANCE_TRIBUNAL_ORIGIN` behind a proxy.

  `variance-authority-tribunal-provision` now takes a repository to a serving deployment: it writes `wrangler.jsonc` when there is none, registers the GitHub App from a manifest, so you confirm one page and install it, and deploys. A run refuses a repository the deployment does not already name, and `--rotate` is how a token goes to a repository that holds none. `--repository` and `--mount` place it, and `--skip-deploy` leaves publishing to a deployment with its own build. The review bundle and fonts are laid out in `dist/public`, so a Worker's `assets` directory points into the package, and the packaged Worker serves the review page. The `token` of a history or remote client may be a function, asked on each use. `./testing` adds `bearerPolicy`, `signer` and `Signer`.

### Patch Changes

- dfb146a: `ask search` tells you to leave a word under three letters out of a description, where it has no stem, and to keep it when it spells a name or a phrase.
- 569920e: A merged run no longer fails a story that splits by width: an observation at a width now answers for the story another shard left to its owner. A width the owner could not read still fails.
- 0360384: A deployment no longer takes a write a browser sent from another site on a reviewer's credential, which Access's cookie allowed by default, whichever policy it runs, a host's own included; a bearer still crosses origins. On `loopback` a caller who came by a name that is not this machine's, or the host of `VARIANCE_TRIBUNAL_ORIGIN`, decides nothing, which closes the same forgery through a name pointed at this machine. A concern is raised at `POST /review/concerns/raise`, so every reviewer write can sit behind Access while machines read `GET /review/concerns`; `POST /review/concerns` answers 405 and the service's API is 8. The tribunal README says how to put a company's SSO in front of a deployment through Cloudflare Access, and the deploy skill hands those steps to the person.
- 8688023: `variance doctor` answers on a `variance.config.json` that names none of the five render settings, the kind the schema allows for a repository using only the configless commands. It prints `renderer: not checked` and the cache, skills and TypeScript findings, and exits `0`, where it used to refuse the file for a missing `profile`. A misspelled setting, a setting only the repository root may hold, or a file naming some of the five, is still refused, and `doctor --baselines` still needs a file that renders.
- b598133: A Jest run through `withTestSelection` that found test files and selected none of them exits 0, as a Vitest run does, where it exited 1 and failed a pull request that needed no test. A selected run where no project found a test file still fails as Jest fails, so a `testMatch` that matches nothing stays red. A run with no selection, or under `--watch`, `--filter` or `--skipFilter`, keeps Jest's own exit, and `--watch-all` and `--skip-filter` now count as those flags do.
- c25f8ca: A search that reaches rows by one common word no longer lists them: a row is shown when the words it holds weigh at least half of the question, the rarer words counting for more, and a question of two words, one of which the repository never writes, is told as a none. Two common words can still outweigh a third word nothing holds.
- 6e54f50: The `search` tool description, the skill and both READMEs say that `search` lists
  candidates, not every match, and that `git grep -i <word>` prints every tracked
  line that writes a word. The skill no longer says that a `search` list with no
  "more not shown" line is the whole list.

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
- 3b2a920: A checkout behind the mainline's tip is measured against the record at its merge base

  A share in git now keeps each mainline publish at the commit it ran at, under `refs/variance/at/<commit>/mainline/<name>`, beside the latest. Each publish says what it kept: `kept the record at <commit> beside the latest.` When the latest is not at `HEAD`'s merge base with the mainline, every reader asks for the record kept there first: `share`, `select`, `review`, `ask` and `serve`. Then it reads the nearest record kept behind the merge base, and the latest only when none is kept at or behind it. Nothing removes a kept record until you ask: `variance share --purge-older-than <days>` deletes those older, and the latest stays. A release branch, or a pull request cut days ago, is no longer charged with every commit the mainline gained since. A record behind the merge base charges the mainline's commits between it and the merge base with yours, and the tests they reach run: it replaces the skip that left those tests to the mainline, which could miss a test the mainline's commits turned onto your change. `variance share --publish` exits 2 when it wrote the latest and could not keep it by commit, and `--purge-older-than` removes from the share of a named `--config`, whatever the root config says. A directory or an HTTP share keeps the latest only, as before.

### Patch Changes

- e1e3df8: The `variance-testing` skill now starts a change from a failing test: `covering` lists the candidates, you choose the case whose assertion states the required behaviour, that case is amended and seen to fail, and only then is the code edited. Behaviour the change does not touch is pinned green; an assertion on the behaviour being changed is amended, never pinned. New code starts from a failing test too, beside the code that will call it, where a failure at import, compile, collection or the first call is the red state, and `covering --since` moves to after the change, as the check of what it left unpinned.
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
- 43fd313: The docs print one way to connect an agent in a git repository with no config: install, `variance index`, an MCP entry that launches through `npx`, and a line that lists the tools. MCP entries no longer name a bare binary, which a client cannot find on its own `PATH`, and `variance serve` and `variance doctor` are named with the config they need.
- 8e53267: `reach` over a diff in which no existing file is in a language this build reads still refuses, and now names those files and the ones it deletes, counted as git counts them, where it used to say `none of the 0 changed files`.
- 49232cf: `variance review --root <path>` reads the change of the checkout it names. It took the record from `--root` and the diff from the directory the process started in, so a review run from another checkout reported that checkout's edits. Each file's link now starts at `--root` too.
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

Lockstep release — nothing in this package changed. Every `@variance-authority/*` package shares one version.

## 0.23.0

### Minor Changes

- 969a124: `variance carry take` and `variance carry keep` carry a pull request's last push to its next, under the `pushed-*` keys `carry restore` and `carry save` now print, so a later push runs what changed since the last one and every test that push left red or incomplete. `take` sets the mainline's record aside under `.variance/against` and prints its path as `against-<suite>`, so `variance review --against` still compares with the mainline. A suite the last push recorded under other probes, or whose commits the remote no longer has, keeps the mainline's record.

### Patch Changes

- 16bc772: The package no longer ships `dist/commands/ask-packages-fixture.js`, a helper
  of the CLI's own tests that the build compiled with the source.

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
- 089973c: `variance index` exits 2 when git cannot read the commit a suite's latest recording ran at, once every line is printed, rather than printing `not prepared` and exiting clean. A recording that names no commit is still an absence and exits 0. `prepareJourneys` reports such a walk as `failed` rather than `unprepared`.

  A workstation `variance index` hands the walk to a detached process whose exit status reaches nobody, so that process keeps its lock marked with git's reason, and the next command that reads the follow-ups prints it and exits 2 once it has answered. `--wait` makes the walk before `index` exits, and that exit carries it. Follow-ups a command remakes for a process that ended early exit 2 the same way.
- 659925c: An accepted baseline is kept as a lossless WebP, in about a quarter of the bytes of the PNG it was captured as. It is encoded once, on the machine that accepts, by `keepImage` in `@variance-authority/png-sharp` — sharp's libwebp at effort 2 — which decodes its output back and throws unless every pixel with any opacity matches in all four channels and every fully transparent pixel stays fully transparent. The colour under a fully transparent pixel is not kept; no comparison sees it. `@variance-authority/store/keep` exports `keptRaster`, which every accept calls before `put` and which loads sharp only then, so a run that accepts nothing never loads it, and an accept where sharp does not load fails and names why. A durable store's `put` encodes nothing: it refuses any image but a lossless WebP, naming what it was given, so a remote store receives the WebP and runs no codec. A read checks the image's header against the sidecar and refuses a `.webp` holding a PNG or a lossy WebP, or an `image` format it does not know, as damage. Captures and the render cache stay PNG; a report's before image is the baseline as it was kept, so `.before.webp` beside a WebP baseline, attached as `image/webp`. The sidecar records `"image": "webp"`; a baseline kept as a `.png` before has no such field, stays readable, and its next accept replaces it. A WebP holds at most 16,383 pixels on a side, so an accept refuses a larger image and writes nothing. A `sharp` upgrade that brings a new libwebp can write different bytes for the same pixels, so a baseline rewritten after it shows in git as a changed file whose pixels did not. `createLfsStore` tracks `*-*.webp` by default and leaves an existing `*-*.png` entry in place; a `pattern` you set yourself must end in `.webp` or `*`, or the store refuses to open. `doctor --baselines` and the carried pathspecs count both extensions. `@variance-authority/png` reads WebP without an addon through libwebp's WebAssembly decoder and adds `decodePortable`, `imageFormat`, `refuseUnkept`, `isLosslessWebp`, `refuseOversize` and `KEEP_LIMIT`; its decoders read either format by the bytes' header, `imageSize` replaces `pngSize`, `diffImage` is now async — it resolves to its PNG, since either side may be a WebP — and takes an optional decoder, `changeImages` takes decoded images rather than bytes, and `@variance-authority/png/header` reads a header without loading a codec. `@variance-authority/store` exports `KEPT`, `KeptAs` and `isKeptImage`, and a path template that ends in `.webp` is refused like one ending in `.png`. The tribunal worker labels each image by the format its bytes declare.
- b509c4f: A page story keeps its project, its documents and what it lost

  A Playwright case run under two projects writes a story for each, and `variance story` lists each with its project; `--project <name>` reads one, and a comparison refuses a case that ran under two until it names one. A story of a case that ran in more than one page document marks where the route moves into each, its refs are each document's own, and `--compare` no longer counts as a difference the order two documents' work arrived in under one test line. A page closed or replaced before what it ran was read is said in the header, rather than read as a complete story.
- aa57dc9: A coverage record names the text each module row was cut from by the name git gives it, in a new `modules.blob` section of record format 12: the landing reads it from the commit for a file the working tree agrees with and from `git hash-object` for a changed one, so a file git cleans on the way in (`core.autocrlf`, a filter) is named as the source index names it. Format 11 records still open, with no text named. `variance coverage` compares that name with the one the source index gives the file now, hashing no text, and reads two texts only to diff them where their names differ. Outside CI `variance coverage` and `variance review` bring the source index up to the checkout before they read it, saying nothing unless that fails, and every other reader takes the index as it stands; when it fails, the index is read as it stands, one line names the failure, and every region run counts as not known with that failure as the reason, while the rest of the answer, the source section and `--from` among it, stands. `variance review` then says, with that failure, that which text the record ran over is not known, and reads its rows as the cases that stood on the changed lines. A file the source index would read and does not hold, which git does not ignore and the disk does not hold, is gone, so every region run in it counts over an older text; one the index does not read, one git ignores, and one still on disk count as not known, each with that reason. A file whose rows name no text — a record made before format 12, a JVM record, a file edited again before its run landed — counts its regions run as not known, with that reason. In CI it takes the source index as the pipeline published it and builds none; with no index to have, it reads no text, and every region run counts as not known because no source index names the checkout's texts. `variance covering` names the text it holds the same way: a text on disk by the source index's name, brought up to the checkout outside CI as `coverage` brings it, and one handed in with `--text` or from standard input by `git hash-object` at its path; it compares those names with the ones the record and each run's commit give, and reads a text only where two names differ. When the index cannot be brought up to the checkout, or holds no name for a file, which text each test file ran over that file is not known, with the reason. A row the build did not instrument names the text its run loaded, so the run that wrote a snapshot naming no commit is compared by it too. `ranOver` takes the held text by its names only (`HeldNames`), and `RanOverEvidence` carries the name of the text each file's rows were cut from (`rows`). `publishedNames` and `readPublishedNames` read the names the source index gives a few files' texts off its record rows of those files alone, under the policy `publishedSources` reads by; `variance covering` reads the asked files' names that way, without decoding the rest of the index.
- b05b85e: `variance coverage --packages` counts each package by whose tests ran it: its own, or only other packages'. A tree walks the packages with the most regions only other packages' tests reach down to their files, and `--format json` lists every file under `ownership`. `coverageByOwner` in `@variance-authority/sense/test-selection` makes the count from the case indexes.

  `variance coverage --at-distance <hops>` counts each region by the nearest test that ran it, across every suite, in the band `covering --at-distance` takes, so `--at-distance 2-` shows the code no test within one hop reaches, and the bands split what ran. It composes with `--packages` and `--from`. A test the import graph does not hold is left out and counted, with the regions no walk placed. `coverageAtDistance` makes the narrowed index.

  `variance coverage --packages` also counts each suite in and out over the same regions: in when a test of the region's own package ran it from at most one import hop, out when any other test did, and accidental when out and never in. The `review --coverage` comment carries the table under **Coverage by suite**, and `--format json` the counts under `earned`. `earnedCoverage` and `testHops` in `@variance-authority/sense/test-selection` make the count.
- 6981d99: `variance coverage` leads each row with what ran over the checkout's text, and prints what ran in any text beside it: a region whose every test ran it before an edit that touched it counts over an older text, and one no suite says the text of counts as not known. `--format json` carries `over.this` beside `run`, and the markdown breakdown's rows no longer overlap. In CI the published source index is brought up to the checkout before its texts are named. The part shows on each suite row, the `--from` scope and each `--packages` row; a region whose run's text cannot be found counts as not known, with the reason named once. The heading names the commit the record was made at when it differs from the checkout. `countCoverage` takes the per-region verdict from its caller (`textOf`), and `regionTouched` reads whether a chain of edits touched a region by the rule the record carries its cases by. `variance covering --line`, `--lines` and `--function` no longer call a region changed by an edit that does not reach its code, such as a comment written inside a function.
- 534d899: `variance coverage --fan-in` counts how many test files called into each region: the test files an edit to it would run, leaving out those that only loaded it. Per suite kind, it prints how many regions only one test file ran and the median, 90th percentile and maximum test files per region. Three lists of ten files follow: the most regions only one test file ran, the most test files called into the file (as a share of the suites' test files and of their time), and the files selected whole for the most test files beyond what their median region needs. `--format json` lists every file under `fanIn`, and `--format markdown` prints the same for a job summary. `coverageFanIn` in `@variance-authority/sense/test-selection` makes the count.
- e460fb3: `variance covering` ends an answer that leaves its question open with a gap: the question, the scope, what is known, the reason (`absent`, `stale` or `coarse`), and the run that closes it: the commands that run as printed, when there are any, and how many tests in how many test files the run takes, when a record counts it, counting cases only in the files the record holds. A line held at file grain names the story of the three nearest tests (Deep), asks which of those three ran it, and says how many it leaves unread. A record of another text, lines written since the recording, and ranges edited since, name a recorded run of the test files `variance select` runs for the file, under the suite's own `relations`, `ignore` and `before` (Record); a record older than the file, so a new file, names the recorded test files selection runs for it by reach, then `variance reach --since <base>` from the record's commit, which takes every file added since; and no record at all one recorded run of each suite, or `variance share --suite <name>` for a suite given to the share. A gap whose run selection refuses says why in selection's words, leaving a refusal standing, and under `--format refs` the gap goes to stderr so stdout stays a list a runner takes. The gap names the test files and cases to run, each case with `pattern`, its name escaped as the regular expression the runner's own filter reads, since no record names the runner. The gap is printed after the answer; under `--format json` it is the answer's `gap`, and it sits beside `refused` in a refusal. The skill's new `fsd` reference says which reading answers a question and what each gap asks you to run.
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
- bd71ac7: `variance story --name <name> --compare outcome` compares the runs the coverage record kept of a test when no story of it was recorded: the regions only the passing or only the failing runs reached, and each region charged to an earlier, later or no test line, or to a hook, on every failing run. A region the run kept no line for reads *no line recorded*: the record does not say whether the run had no cadence or a drain ran past its bound and left the case's later regions without a line. A run whose file did not finish keeps its own reading in the record, not the union the index lays over it.
- a899dfc: A case in a page writes a story, with the test line each statement ran at

  With `VARIANCE_AUTHORITY_STORY=1`, a Playwright case, and a Vitest or Rstest case in browser mode, now write a test story, as a Node case does: the code the page ran, in order, with each statement of the test opening what the page did next with its line. What a Playwright spec prints in its own process is said there too, under the statement that printed it. A document the case replaces by navigating keeps what it ran, in the story and in the record: the next document of the same origin in its frame hands it on, under the statement that navigated, and the spec is no longer recorded as incomplete for it. A Node story carries its test lines the same way. `variance story` shows each one as `test line N`, or `hook line N` for a `beforeEach` or `afterEach` statement, at the step where it began. A test body registered through `test.extend` or under an imported alias is cut too.
- 6b72cd6: `ask search` now prints, beside each published name, the places that import it and the packages those places sit in, counted as `ask uses` counts them: `imported in 5 places in 2 packages`, or `imported nowhere`. Before, it printed `2 packages, 3 imports`. That number counted only imports by a published path from other packages, but it read as every import. The rows a page shows are ordered by the count they print. Search counts only the rows it shows, and opens the Help value only when one of them is a published name.

  Without the Help value, and in `entrypoint`'s rows, the narrower count is printed under its own name: `3 imports by published path from 2 other packages`, or `no other package imports it by its published path`.

  JSON changes:

  - A published match carries `importedIn: { places, packages }`.
  - Its `packages` and `imports` fields are renamed `otherPackages` and `otherImports`.
  - The answer carries `importsUnread` when the source index did not read, so imports by file path were not counted.

  When the Help value is published but does not open, an answer that shows a published name says so beside the index counts it prints instead.

  Breaking for code that builds a `SearchReading` itself: it now requires `value`, a thunk that reads the Help value on demand. `countingShown` calls it.
- 17a8c61: The GitHub action is installable as `uses: Variance-Authority/action@v1`, the major of its inputs and outputs. Every release publishes the action to that repository and moves `v1` onto it; the action runs whichever CLI your lockfile holds. The "Run it in CI" section shows the step.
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

### Patch Changes

- 41076ba: The config schema accepts a config that only selects

  `schema/variance.config.schema.json` required `project`, `profile`, `viewport`,
  `retention` and `subjects` in every file, so an editor following `$schema`
  flagged a `variance.config.json` that declares only `suites`, `tiers`,
  `entrypoints` or `share`, which every configless command reads without
  complaint. The five are now required together: a file that names any of them
  renders, and names all five; a file that names none of them is a valid config
  for `select`, `covering`, `layers` and the other configless commands.
- 45ea59c: A default export is answered by a name, never by `default`. `export default function Badge` is `Badge`. An anonymous `export default function ()` takes the local name of the import nearest its file, so `import shout from './anon.js'` makes it `shout`, with every importer's own spelling listed beside its site, and every local name an import gives it answers it; when nothing imports it, the nearest export that passes it on under a name, `export { default as Thing }`, names it. A local name of a default says the declaration it imports, `imports shout (its default) as far`, and an export passing a default on says the name it passes on. Asked for `default`, `ask symbol` and `ask uses` answer only the default exports nothing names, never one passed on from a named default, and no longer list a default export's declaration as declared but not exported. The source index binds an anonymous default to its declaration, so its kind and signature are read like any other's; the index moves to version 39 and an older one is read again. Every export the package stage reads now carries `bound`, the name it binds in its own file (`default` for an anonymous default, none for `export … from`), so a declaration is keyed without reading the source index again; the help snapshot moves to version 10 and an older one is read again. The skill's workspace reference says how a declaration, and a default, is named.
- d2cc975: Seven docs say what their declaration does in the words it is asked for

  `ask search` now shows these among its rows: `snapshotValue` writes a test case's value as a snapshot file, `locateSites` turns a stack frame into its source line, `BlockKind` names the construct behind each region kind, and the Playwright Locator recording in eyes is documented. The lead of `testSelectionProbes` now says it is the Vite plugin whose `transform` hook instruments each module. The tool-order doc of `@variance-authority/help` sits on the tool list rather than on the wrapper that dates each answer.
- 4e723cc: A manifest or lockfile read at a commit fails with git's reason when git cannot read it, rather than reading as absent at that commit and being compared as an install added since.
- 11b87d2: `variance ask uses` follows a module held whole, `import * as ns` or `const ns = await import(…)`, into a function the same file declares when the module is handed to it, `f(ns)`, and lists the names that function reads off its parameter at the lines that read them. Such a call no longer marks every name of the module "passed on whole: may read it". That mark now names the line where the module leaves the file's sight, which may be inside the function. A read off the parameter is no longer called type-only because the parameter's type is `typeof import(…)`. The source index format moves to 36, so the next scan reads every file again.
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
- 7b3871d: The skill calls what `test-composition` lists candidates

  The `variance-authority` skill's orientation reference said a test with no own
  layer and no paths of its own "can check only how the pieces are put together",
  and routed `test-composition` by the question of what only a test checks.
  `test-composition` reads execution, and a piece runs the same code without
  that establishing it checks the same thing. The reference now routes it by what
  only a test runs, and calls every piece and whole a candidate.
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
- 448b5bb: A review after a second run at one commit answers

  `variance review` in text, markdown or json exited 2 after a second run at the
  same commit had run a test file again, while `--format handover` on the same
  change answered: the cases that run retired name no commit to diff from, and
  that one refusal took the whole review with it. The review now answers, compares
  no case against the base, and says why — `Not compared: …` in the text, beside
  the verdict in the markdown, and `motion.undiffed` in `review.json` — and still
  names the test files no run at that commit wrote a case index for. Only a layer
  that names no commit is answered this way: one recorded at a commit this clone
  does not have, as in a shallow clone, is refused with what to fetch, and so is
  a base you name with `--against` that cannot be diffed.
- 9ec3804: A runner recorded through `@variance-authority/sense/runner`, such as `node:test` or Mocha, writes a story for each case under `VARIANCE_AUTHORITY_STORY=1`, as Vitest, Jest and Rstest do.
- b96c892: A test's story holds what its own `afterEach` called, under the hook's line, in Vitest, Jest and Rstest as in a page. It used to open the next test's story as `before the test`, and a test recorded alone lost it.
- eda373c: A test file the change edits is selected by its own source at zero hops, whether or not its record declared that source as a precondition or saw the test whole. Before, such a test was selected only through a precondition row naming its own file, so one recorded without it was skipped when whole and left for the open leg under `--at-distance` when not. A test seen whole that declared the text the change arrives at already ran it and stays skipped; a test the record did not see whole runs when its own file holds that text. `variance select` and `variance run --since` print a `read <file>:` line for every changed file, and `--format json` gives every changed file a reading under `readings`: what the reader made of it, or why no reader was asked of it — the record and the file graph hold nothing about it (`nothing`), it was recorded from a text nobody kept (`stale`), a suite declining relations did not measure it (`declined`), the suite's `ignore` matches it (`ignored`), or its rows, preconditions or importers answered for it (`answered`). Before, the first four were named only in a note that lists three, and the last nowhere. The notes now count each kind and say its remedy, and leave the names to the `read` lines.
- 050e333: A git-LFS pointer is no longer read as the file it stands for. The text of a source file at a recorded commit, when git holds it as a pointer, is the content `git lfs smudge` gives, and the read fails with git-lfs's own words when it cannot give it. A baseline record that is a pointer is refused as one, by `find`, `describe` and `accept` alike, rather than called a truncated write or written over. `isLfsPointer` and `LFS_POINTER_HEAD_BYTES` now come from `@variance-authority/core`; `@variance-authority/store/lfs` no longer exports them.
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
- 73b167c: `variance covering` names why git could not give a file's text where a run stood, in git's words: a commit this clone does not hold, with the `git fetch` that brings it, a blob it lost, or a git-LFS pointer with no content here. Only that file at that commit is left open; every other file at the commit is still judged. Motion under `--cases last` lists such a module as not compared, with git's reason, rather than failing. `readTextsAt` returns the texts git read and its reason for each one it could not, by commit and file, and `readBlobsAt` the same for blob names without reading the texts. `blobsAt` fails naming a commit this clone does not hold, rather than answering every path at it absent.

  When `variance select` runs every test because it cannot diff a commit tests last ran at, and the clone does not hold that commit, the note names the commit and the fetch that brings it, or `fetch-depth: 0` with `filter: tree:0`.
- 5c5a5d6: `variance covering --function` names the parts of the function no case ran, a branch no case took or a nested function no case called, read the way the review and the handover read the parts they mark 🔴. The handover's last line suggests `variance covering --file <path>`, which runs, instead of a `--since` and `--file` pair the command refuses. The review counts both arms of a branch that share a line, a `} else {` or a one-line ternary, where it counted one.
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
- ca268fa: `variance ask uses --file <path>` answers for the declaration in that file alone when several files declare the name. Without it, the answer names each file that exports the name without publishing it, and a `--file` that declares nothing by the name is answered with the files that do.
- 8485f7f: A Playwright case records what the code under test read, as a Vitest, Jest or Rstest case does. `varianceBreadcrumb` called in the worker lays its read on the running case, and one called in the page the case drives is carried home with the page's execution journal and laid on that case, misuses included; `variance covering` and `variance review` print them beside what the case said. A Playwright row now holds `read` and `misused`, empty for a case whose code read nothing, where before they were absent. The page reader is the recorder Node runs, sent with the execution collector, so a page records reads only when the collector is on it. `SAID_NOTHING` is gone from `@variance-authority/sense/journal`; a seam that listened for preconditions alone takes what the listener's `nothing` gives it.
- 535b042: `ask symbol` answers a function or an arrow function declared inside another function's body, with the function that holds it — by its name, or by the line it is written at when it has none — and the members of the name beside it, and an export no entry publishes beside a published namesake. It writes out the declarations of the name nearest `--from` first and counts the rest. `ask search` weighs each word of a description by how rare it is among everything the description reached, an integer counted three times over in a name and twice in a doc of the mean length, more in a shorter doc and less in a longer one, never more than in a name, so a name holding the rare words is no longer outranked by every doc that also says a common one; it reads no declaration inside a function. The source index format moves to version 35, and the next scan rebuilds it.
- 9e1e684: The source tree reads the mocks, as `variance covering --since` does

  The source tree `readTree` reads, which `variance ask`, the `docs_*` tools and
  an MCP host walk, now reads `vi.mock`, `jest.mock` and `sb.mock` calls off what
  the parse recorded: a mock subtracts its target from the test file's edges, and
  a real module its factory loads adds one. `@variance-authority/sense` exports
  `runGraphOf`, the one fold that graph and `variance covering --since` are both
  built by: the mocks, then the taints you pass, and the records folded with
  their shadows.
- 51b277a: `variance select` and the runner seams measure a test's hops on the checkout's imports, not on the last `variance index`: the selection brings the source index up to the checkout before it reads the graph, paying only for the files that moved. Before, a test that imported a file added since the index, or that moved its import from one indexed file to another, was measured on the old edges and could be left out of `--at-distance 0-1`. When the index cannot be updated, a leg cuts nothing by hops: it runs every selected test file and says why.
- 65a50e9: The `variance-authority` skill says how to fill a gap an answer names, never by running the whole suite again over a record that exists. A suite with no recording takes `variance share --suite <name>` when the refusal names it, and otherwise one recorded run once its producer is wired. A test file or case runs with the runner's own filter. A file the record is older than is new: `variance reach --since <commit>`, from the commit the refusal names, takes every file added since the record at once, with no record. Lines written since the recording, in a file the record holds, run the test files that ran code in the file, which `variance covering --file <path> --format refs` lists. A file the suite never loaded is a missing test: running the same tests records the same thing, and only a test file added since, which `reach` names, can load it. A suite that drives the code from another process runs the specs for the page, route or story the file serves. For `undiffed` it says to fetch the commit the base names, or ask without the base. Inside the edit loop, `VARIANCE_AUTHORITY_SINCE=` already selects what each edit reached. The testing skill now says what a story shows: the values each function was handed — a number or a boolean as it is, a string quoted and cut to 40 characters, an object as a ref and its kind — what a module's top level declared, and what the code printed.
- 2516ca2: The gutter paints again in a repository that declares suites

  Once a repository declares suites, `variance covering --format json` answers
  under `suites`, one entry per suite, and both plugins read only the top-level
  ranges, so the gutter stayed empty. The JSON answer now carries `marks` beside
  `suites`: each run of lines with the one state every suite that ran it makes
  together, and their names. Both plugins paint those marks. The hover in VS Code
  and the tooltip in WebStorm name every suite that ran the line, with its kind
  and its state, then every suite with no answer, with its reason. The cases list
  groups its cases under the suite that ran them.
- fde69ec: `variance ask uses` follows a namespace destructured off a namespace import, `const { ns } = lib` and then `ns.name`, and `const { ns: { name } } = lib`, as it follows `lib.ns.name`. A binding destructured off a module the file holds is that module's value under a local name, as an import binds one, so it is no longer listed as a `[const]` declaration of its own beside the name it takes.
- 446dbe6: A namespace a file imports and exports by its local name, `import * as ns from './x.js'; export { ns }`, is read as the `export * as ns from './x.js'` it is: `variance ask uses` lists `ns.name` read off it in a file that imports `{ ns }`, and `lib.ns.name` off `import * as lib`, and no longer lists the barrel itself as a place that may read the name.
- 72c045c: `variance ask uses` follows a name through a namespace inside a namespace, `lib.ns.name`, and through a namespace passed on as `default`, and says a name an entry publishes only inside `export * as ns` is published as `ns.name`. Every declaration of a name is answered with its own imports, kept apart; and `--file` naming a file that only passes the name on answers for the declaration it reaches.

## 0.21.0

### Minor Changes

- 0e8fa8c: An LFS checkout downloads the baselines it compares, not every baseline

  A job on the `lfs` placement had to smudge its checkout, which downloads every
  baseline in the repository on every run, although a run reads the image of a
  subject only when its document moved. Check out with `lfs: false` on
  `actions/checkout`, or `GIT_LFS_SKIP_SMUDGE=1`, and run `git lfs install --local
  --skip-smudge`: when
  `find` meets a pointer, the store runs `git lfs pull --include` for that file
  and reads it again. Pointers met while a pull runs go into the next one, so
  concurrent lanes share pulls. `describe` and the render cache never fetch.

  A pull that fails, or git-lfs missing on an unsmudged clone, is refused with
  git-lfs's own error, exit 2, never read as a missing baseline. So is a pointer the
  pull left in place, naming `git lfs install --local`, and `tracking.diagnostics`
  reports git-lfs installed but not set up, which commits whole images. `verify:
  false` still runs no git, so a pointer is refused as before. A smudged checkout never
  meets a pointer and never runs a pull.

  `createDurableStore` takes `readImage`, the reader `find` uses for the image.
  `lfsSetup(cwd, run)` names what keeps git from running git-lfs, and
  `variance doctor --baselines` refuses a pointer only where it says something:
  where git-lfs is set up in the root's work tree, the run fetches the image.

## 0.20.0

### Minor Changes

- 1e5d9df: A case records what the code under test read, beside what the test said. `varianceBreadcrumb(dimension, key, value)` from `@variance-authority/event` returns its value and, under a Vitest, Jest or Rstest run in Node recorded with `@variance-authority/sense`, lays `dimension:key` and the value on the case that made the read; a read made while the test file loads lands on every case of the file. `variancePrecondition` now takes a dimension and a record, `variancePrecondition('flags', { discount: true })`, which records `flags:discount`, and holds any value JSON can hold; the one-name form and the `PreconditionValue` type are gone. `variance covering` prints `read flags:discount=false said true` beside each case and takes `--read <name>[=<value>]` to keep the cases by what the code read. `variance review` splits each changed region's cases by what they read, `flags:express read false by 1, true by 1, not by 6`, and `review.json` gives each case its `reads`. The review handover's breadcrumbs are now called pointers. `@variance-authority/distill` reads the new recorded form.
- a1dcf55: `variance doctor --baselines` refuses a checkout of git-LFS pointers, and the action asks it before every run

  On a clone that skipped the LFS fetch, a subject whose page did not move is
  settled from its sidecar without its image being read, so `variance run` passed
  until the first subject that moved met the pointer. `variance doctor` now reads
  the head of every image the `lfs` store reads — the one beside each record
  `baselines.path` places, and those in an identity directory — counts the ones that are git-LFS
  pointers, names the first under *POINTERS, NOT IMAGES*, prints
  `git lfs install && git lfs pull`, and exits 2, the code the run exits with when
  it meets one. It exits 2 for that finding under a remote renderer as well.

  `variance doctor --baselines` asks the same of the store alone: no browser is
  opened and no font measured. The composite action in `.github/actions/variance`
  runs it before every run over a store in the checkout, so a job that uses the
  action stops with exit 2 on such a clone instead of passing.

  `@variance-authority/store/lfs` exports the test both use: `isLfsPointer(head)`,
  and `LFS_POINTER_HEAD_BYTES`, how many leading bytes it needs.
- 600c158: Add `variance journeys inspect <record> --format text|json` to report stored section sizes by reading only the record's directory. The `recordStorageAt` API exposes the same storage reading without loading section payloads.
- eed3410: `ask search` answers a description by any of its words. When no name or doc holds the query as written, the repository's own names and files that hold any of its stems come back, ranked as before: the most words held first, then the most in the name, then the phrase the doc writes. Before, a name had to hold at least half of them, so a three-word query whose best match held one word was reported as nothing. Their heading now reads "hold words of `<query>`" rather than "hold at least half the words of `<query>`". Installed packages still answer only when they hold half the words. A name holding fewer than half the stems, which this section did not hold before, is left to the loose reading when that reading reaches it by every word, as it was before. So `cache entriee magazie` still offers `cacheEntriesMagazine` loosely however many names holding `cache` this section shows. The rows this section shows hold every word any of its names holds, so `mermaid chart palette` shows the one name holding `mermaid` however many holding `chart` sort before it — the heading ends "a row holding each word is shown however it sorts" — and a doc is read for the phrase only when its name can be shown.

  When those names, or the ones the loose reading adds, follow, the answer opens with "No name in this repository, nor the doc of one, writes `<query>` as typed. The nearest follow." instead of "Nothing in this repository is named or documented with `<query>`". With `from`/`to` it opens with "No name in reach of that start point, nor the doc of one, writes `<query>` as typed", still says to ask again without `from`/`to`, then gives the nearest in reach. The *nothing* line still opens an answer that has nothing of the repository's own to show.

  `declaredDescribedOf` no longer takes `needed`: a declaration or file answers when it holds any of the stems asked.
- 67d448a: A story names every declaration and branch it went through by its coordinate, `at`: `src/cart.ts#Cart/removeItem/if#0/then`, and `src/route.ts#handle~2/if#0/then` inside a second declaration of one name. A story now finds its modules' regions in the record beside it, so its places are no longer left as bare files, two declarations of one name stay two places, and a comparison meets one region across two texts of its file.
- c19599a: A suite in `variance.config.json` can list `ignore` globs. A changed file that matches selects none of that suite's tests by its regions, imports or `before` — only a test that declared it, as a precondition or through a `/// <depends>`, still runs — and `variance select` lists it as `ignored`. `variance run --since` reads the same list for the suite it runs for, and its notes name the file. A `!` glob takes a file back out. This lets a unit suite under jsdom skip changed stylesheets and images, such as `"ignore": ["**/*.css", "**/*.png"]`, while a visual suite over the same components still selects on them.

### Patch Changes

- 1712a85: A `varianceBreadcrumb` call whose dimension or key makes no `dimension:key` — not a non-empty string, or a dimension holding `:` — is recorded as a misuse, a fact of its own beside what the case said and what the code read, and never as a read. It was recorded as a read named `:<dimension>:<key>`, which `covering --read` and `review`'s split treated as a key. A misuse is kept once per argument and value given, at its first site, as a read is once per key and value. `covering` prints `misused varianceBreadcrumb at <site>: the key 7 is not a string` after the reads, `review` names it after a region's split by what the code read with the number of cases that met it, and `review --format json` gives the case `misused: [{argument, value, site, level}]`, an array or an object given by its kind alone.
- 7c927f3: `ask uses` finds more names read off a module object your code holds by an import or a written type. It now counts `typeof ns.x` and `ns.T` in a type, a read off a default import, `import type` ones included, and a read off a value a cast or an annotation types as `typeof import('./x')`, a cast written in place among them, directly or through a top-level alias, and `M['x']` off such a type. A bare `typeof import('./x')` no longer counts as using every name the module exports, and what a call returns is left to TypeScript, so a mock factory that spreads `await importOriginal<typeof import('./x')>()` no longer lists the test as reading every name: the reader does not tell which module that value came from. CommonJS is read on a best-effort basis: the static keys of the object `export =` or `module.exports =` assigns at the top level are exports when every key is spelled, naming a declaration there is no longer listed as a use of it, and a read of one through a default import is marked "through `default`".
- d61417a: Expose each test file’s recorded phases in distill --format jsonl as an optional time object, preserving unavailable phases and measured zero values.
- 027e408: Store last-run case membership as references to the record's case index, reducing records with long case names while preserving exact membership across partial runs and shard folds. Existing records remain readable.
- 4c63d9b: Each stage of test selection can be asked alone, over an open record and with its inputs as values: `testsLoadingFromView` answers a list of paths with every test that loaded them, `testsEnteringFromView` answers ranges at `region-use`, `function-use` or `file-use`, and `routesFromView`, `testsDeclaringFromView`, `graphReachFromView`, `importersFromView`, `dependsReachFromView` and `readRowlessFromView` answer the other stages. `changeOfFiles` and `changeOfDiff` build the change they read, `changeOfPaths` cuts it to some of its files, `ignoredChange` cuts it by a suite's `ignore`, and `narrowByChangeFromView` calls the same stages in order, as `narrowByExecution` does, so a stage asked alone answers as it does inside the whole. No stage reads git; the checkout is read only through `root`. A change that names lines and no hunks is charged by its lines: no parser reads it, and no declaring test counts as having run the text it arrives at. Asked by hand, the stages give the composition's answer when each takes the part of the change it reads there, cut by the suite's `ignore` first; each walking stage then reads the precondition table again, where the composition reads it once.

## 0.19.0

### Minor Changes

- 16f48c1: `variance covering` no longer reads a case precondition against a `names.axes` axis. `--where` filters by what a case recorded and nothing else: a case that recorded nothing for a name is not read at the axis's base, a value the axis does not list is not reported, no twin is printed, and the JSON answer has no `twins` and no `where.outside`. `covering` no longer reads `names` from `variance.config.json`. `@variance-authority/sense/test-selection` no longer exports `caseTwins`, `outsideVocabulary`, `CaseTwin`, `OutsideVocabulary` or `CoveringCaseNote`, `formatCoveringChange` takes no note, and `heldValues` takes no grammar.

## 0.18.0

### Patch Changes

- 6428991: The pull-request comment lists a subject whose two readings in a row disagreed under its own heading, apart from the causes to review. It names the component and band that differed and the `--flakes` command that reads it again, what the history record says about it, and that `accept` refuses it. The comment tells the reviewer how to accept only when `accept` would promote at least one subject. The check stays red over them.

## 0.17.1

### Patch Changes

- 50a2307: The `variance-authority` skill now sends an agent to a story when it needs to know where one object went or came from: which provider's value reached a component as a prop, or whether a wrapper passed an object on or replaced it. It follows the object's ref from step to step.

## 0.17.0

### Patch Changes

- a55d6bc: A comment, type or formatting edit no longer drops the tests recorded for the file

  After an edit to a file that changes nothing that runs, such as a comment, a type or formatting, the record dropped every test that loaded the file, and `variance review` reported its regions as no longer run. Those tests are now kept. After an edit that changes only function bodies, the tests that loaded the file are kept at its top level, and the tests of the changed bodies are dropped as before.

  When a run of some tests updates the record, the tests that did not run keep their cases on the regions they ran:

  - Two callbacks with the same name, such as two `useEffect` callbacks, no longer swap cases when the two versions of the file have a different number of them. A callback that cannot be told apart takes the cases of the function around it.
  - Deleting a branch no longer drops the cases of the file's top level, even when it renumbers the branches after it.
  - When a run cut a file without a region the record held, a test that ran that region is owed a run, unless it also ran the region around it, which keeps its cases.

  When shards of one run cut a file two ways and are combined onto the build's cut, a region the build's cut cannot place in a shard's row, such as a callback that cannot be told apart from a same-named one or a branch numbered another way, takes none of that shard's cases, nor does any region inside it, and the shard's tests that ran it or the region around it are owed a run. A region the shard's writer did not cut takes that shard's cases from the region around it.

  `variance coverage` and `variance covering` no longer report a test file as no longer running a region when the test did not run since that region's file changed. They count such a region as unmeasured. A runs record beside the record that is there and cannot be read is refused, naming it, rather than read as if every test had run.
- 13edc9a: `variance coverage` and `variance review` name where a test file stopped or started running

  Each test file named under a suite's coverage line now says which functions its moved regions sit in, file by file, with the total region count in brackets, such as `no longer runs the top level, withFilter in src/jest.ts (2 regions) at the base`, the function list `variance covering` prints for the same motion. Past four functions it counts them instead. For each direction, a line counts the test files left unnamed and points to `--format json`, which lists every one. `variance covering` and the review's list of regions no test reaches call a module's own region "the top level", as the handover already did.
- 1f574c1: The selection skill and the docs now say which `precision` each recording `mode` can answer and what each mode adds to a run: `'loads'` answers `file-use`, `'entries'` answers `function-use`, and `'presence'` answers `region-use`. They also list `cadence`, `continuations`, `placement` and `unprobed` alongside them. Before this, the skill said recording was the same at every step.

## 0.16.0

### Minor Changes

- 40a19b9: A committed baseline is named for its story or test

  Under `directory` and `lfs`, a baseline was written to
  `<root>/<identity digest>/<percent-encoded subject id>.png`, so a pull request
  that accepted one listed a 32-character hex directory nobody could check against
  the change, and each machine that accepted wrote its own copy. `baselines.path`
  is now a template rendered from what the subject is: `{dir}` and `{file}` (the
  file that declares it), `{title}`, `{name}`, `{id}`, `{project}` (the
  Playwright project's name, in the fixture's `varianceBaselinePath` only) and
  `{engine}` (the engine's family). The default, `{title}/{name}-{engine}`,
  writes `Ui/Button/Primary-chromium.png`;
  `{dir}/__baselines__/{file}/{name}-{engine}` with `root: "."` writes
  `src/ui/Button/__baselines__/Button.stories.tsx/Primary-chromium.png` beside the
  code. A label is spelled `Primary__dark-chromium.png`.

  The machine that painted a baseline is read from the record beside it. One file
  holds each subject per engine family, the last accept writes it, and a run on
  another platform, scale factor or engine version compares against it, reading
  unchanged or changed as the pixels say, with the moved field named as the cause.
  A laptop and CI that take turns accepting rewrite the record each time; set
  `baselines.records` to keep the records out of version control. The tribunal's
  bucket store answers the same way: a lookup reads the last accept on the
  engine family, where it used to prefer this machine's own row.

  Two subjects that render one path, compared case-folded, stop the run with an
  error naming both subjects and the template. Nothing is renumbered. The record
  names the subject it was accepted for, so a shard, a Playwright worker or a
  later run that renders the same path for another subject stops too. Two
  Playwright projects that differ only in scale factor, colour scheme or viewport
  render one path; the error names both projects and `{project}`. A record left by
  a project the config no longer runs is a renamed project's, and the first run
  under the new name takes it over.

  The Vitest plugin reads a test's `describe` path from the runner, so a title
  that contains ` > ` stays one directory under `{title}`.

  **Breaking:** `baselines.layout` is removed, and a config that sets it is
  refused with an error naming `path`. Baselines under the identity directories
  are still read: the subject is compared against them, unchanged or changed as
  the pixels say, with the move from the old path to the new one given as a cause,
  and the next accept writes the template's path and deletes the old pair, so the
  pull request shows a rename. An accept deletes only a pair this machine's
  identity or engine line painted; another machine's stays until that machine
  accepts. `BaselineKey` carries `file`, `title`, `name` and
  `project` in place of `path`; the Playwright fixture, the Vitest plugin and
  Storybook's index supply them, and `varianceBaselinePath` and `baselinePath`
  set the template for a suite run without the CLI.

  The git-LFS store's `.gitattributes` pattern and the action's commit-back
  pathspecs are the template's glob, so a collocated baseline is tracked and
  committed where it is written. An `lfs` config whose root is `.` and whose
  template has no directory of its own is refused, because its glob would track
  every hyphenated image in the repository; give the template a directory such
  as `__baselines__`, give the baselines a root of their own, or set
  `baselines.pattern`. A `directory` config at root `.` with such a template is
  refused for the same reason: the action would commit every hyphenated image
  back. An existing LFS root gets the template's pattern as a new
  `.gitattributes` line the next time a run opens it; commit it with the baselines.
- 4c2e4a7: A colour change of more than 1% is a change

  The default policy counted a pixel only when its colour changed by more than 10%
  of the largest difference `pixelmatch`'s YIQ metric measures, which is
  `pixelmatch`'s own default. At 10%,
  a border colour changed from `#2f3437` to `#3a4043`, or an accent from `#ff4a19`
  to `#ff6a19`, reported `unchanged` on every story it painted. `DEFAULT_POLICY` now
  uses `threshold: 0.01` and still forgives antialiasing. A subject whose colour
  changed by between 1% and 10% since its baseline reports `changed` on its next
  run. Stored baselines are not re-keyed.

  The reason for a green verdict now gives the pixels the default policy forgave,
  when the strict policy counted any: *no pixels differ beyond the tolerance of the
  default policy, which forgave 37 pixels as antialiasing or as a colour change of
  at most 1%*. The same clause follows the reason for every `ignored` verdict. It
  replaces `; 37 pixels differ with antialiasing counted`, which named
  antialiasing for pixels that the colour threshold had forgiven.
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
- 8605b15: A page can leave a route run by saying so

  A sitemap lists pages you do not review as pixels, such as long articles that
  change with every prose edit. Put `data-variance-exclude="<reason>"` on any
  element of such a page, or on the layout every article shares, and the route
  collector navigates to it, reads and photographs nothing, and the run lists it
  as `excluded` with that reason. An excluded page never sends a run to review.
  A collector answers this with `{ ok: false, excluded: true, because }`.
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
- 18c70d3: A run collects in parallel by default, and the report says where each subject's time went

  Without `workers` in the config, a run collected in one browser world, so a
  route suite read its pages one after another on any machine. It now collects in
  half the machine's logical cores, at least one and never more worlds than there
  are files: two on a 4-vCPU CI runner, eight on a 16-core laptop. A `concurrency`
  you set holds it lower, since every world keeps a page and a subject in flight.
  A `workers` you set still wins over both. Set `workers: 1` for a server under
  test that cannot take concurrent pages. A collector with no `openWorker` still
  collects in one world, and the run warns about it only when you set `workers`. Verdicts and the order
  of observations do not depend on the count, and the report's new `workers` field
  records it. `variance collect` takes the same width.

  A changed subject read in a second world is now run alone like one read in the
  first. A worker opens no clean world of its own, so the run asked the worker and
  reported "not re-run alone: collector has no `collectAlone`"; it now asks the
  collector that can open one.

  The `alone.limit` budget now goes to the first subjects to change in the order
  the run takes them. It went to whichever changed subjects reached it first, so
  with more changed subjects than the limit, which ones carried `again` and
  `alone` evidence depended on the number of worlds and on timing.

  Each observation in the report also carries `steps` beside `costMs`: every
  phase the subject went through, in the order it ran, with its wall time. The
  collector's phases are named `collect.*` (`collect.navigate`,
  `collect.wait-for-fonts`, `collect.capture`), the run's own are `compose`,
  `inspect`, `settle`, `baseline`, `cache.get`, `cache.put`, `decode`, `compare`,
  `write`, `again.collect` and `alone.collect`, and a painted subject adds the
  renderer's under `render.*`. The report's `steps` sums each phase over the
  subjects that ran it and counts them. A phase a subject skipped is absent, not
  zero. Timings are part of no digest, so images, records and baselines do not
  move when only timing does.

  `settleRecipe`, `stabilizeForObservation`, `compareRasters` and the raster
  `Renderer.render` take an optional step clock and report the steps they ran on
  it. The route page agent and `readRoute` always return the steps they took.
  `stepClock`, `timeOn` and `totalsOf` are exported from
  `@variance-authority/core/format`.

  A run that is not sharded now reads the mainline's subject costs at every
  width, as a sharded run always did, and takes its slowest files first. One
  world takes its subjects in the same order as several, so the budget above
  reaches the same subjects.

  `concurrency` is split evenly across the worlds and rounded up, at least one
  per world, so by default the raster tier is as wide as the number of worlds.

  The frame above a subject carries its classes in code-unit order. Storybook
  swaps its layout class on a page it reuses, so their order said which story the
  page showed before, and a run in parallel lanes gave the same story a different
  document, and a render-cache miss, with the same pixels.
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
- 2ccc1c9: A second skill, `variance-testing`, for writing, fixing and debugging tests

  `@variance-authority/cli` now ships `skills/variance-testing` beside
  `skills/variance-authority`. It gives an agent the order to ask the record in
  while it works on tests: `covering` for the tests that stand on a line before
  an edit, the `VARIANCE_AUTHORITY_SINCE` legs after it, a story of one failing
  test and `--compare outcome` or `--compare alone,file` when it fails only
  sometimes, a `console.log` in the code under test when the question is a value,
  `covering --since` for what a change left untested, `covering --file` for what a
  file's tests leave `unwalked`, `loaded` or `alone`, and `distill` with one
  reversible substitution at a time to make a test smaller. It links the
  `variance-authority` references for flags, so link both into your agent's
  skills directory:

  ```bash
  mkdir -p .agents/skills && for s in variance-authority variance-testing; do ln -s ../../node_modules/@variance-authority/cli/skills/$s .agents/skills/$s; done
  mkdir -p .claude/skills && for s in variance-authority variance-testing; do ln -s ../../.agents/skills/$s .claude/skills/$s; done
  ```

  `variance doctor` lists it with the other, and prints the link when your agent
  cannot find it.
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
- 402ce9f: A story's parameters are read when the story is reached, so no story file is imported before its story comes up

  Your Storybook run used to read every story's `parameters.variance` before the
  first story, through the preview's `extract()`. That imported every story file
  up front: on a large Storybook you paid for the whole build before seeing one
  story, and each file's first story then timed its import as 0 in `collect`.

  The run now plans from `index.json` alone. When it reaches a story, it asks the
  preview for that story's merged parameters, which imports only that story's
  file, the import showing the story would have made anyway. That import is
  charged to the story's `collect`, so the first story of each file carries what
  its file costs. A story that excludes itself is still skipped and listed in the
  report with its reason, and a story whose parameters cannot be read is read at
  your run's `viewport` with a warning naming it. A preview too old to read one
  story's parameters says so once per run, not once per story.

  A story that declares `widths` is still read as `<story id>@<width>` at each
  width, with its own baseline, and all its widths are read on the same page in
  one visit: nothing is opened, booted or loaded again for a second width. A
  run that does not read such a story, because `--subjects`, `--since` or a shard
  left it out, because its visit failed, or because its parameters could not be read, still counts its width baselines as
  planned rather than naming them as baselines your plan no longer holds. A
  story that excludes itself when it is reached holds no subject of the run, so
  every baseline it left, under its own id and at each width, is named. A
  shard prices the story at the sum of the widths its last visit read.

  If you write a collector, `collect` may now return a `Visit` instead of a
  `Collected`: every subject the visit to the planned one produced, each with its own
  result, each id the planned id or the planned id at a width (`<id>@<width>`),
  and any warnings the visit raised. A visit that could not learn every subject
  it realizes, such as a story read without its parameters, says `incomplete: true`.
  A visit that produced no subject is
  reported as a failed one, and so is a visit that produced any other id. The run and `variance collect` report each subject
  at the position the plan gave the planned subject, and evidence parts record
  the planned id as `of`; a merge refuses a part whose subject is neither. A
  `--subjects` glob that names one width, such as `*@375`, now reaches the story
  it comes from, and only a width suffix extends a story id: `button--primary`
  no longer reaches `button--primary-large`.

  `@variance-authority/core/format` exports `atWidth`, which writes a subject's
  id and name at a width, and `widenedFrom`, which reads the planned id back
  from a width id, and `realizes`, which says whether a visit to one id may
  produce another.

  `readParameters(page)` is now `readParameters(page, storyId)` and returns one
  story's parameters; the up-front read of every story is gone.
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
- 05d608e: `variance comment` keys its pull-request comment by the config's `project`, so a repository gating one pull request with two configs keeps a docket for each instead of the two rewriting one comment.

  - `variance comment --marker` reads the config and prints `<!-- variance-authority: pr-docket v2 project=<project> -->`, the project spelled as `variance carry` spells it. It needs a config now, and refuses without one.
  - `COMMENT_MARKER` is gone from the package's exports; `commentMarker(project)` replaces it, and `renderComment` takes a required `project`.
  - A poster you wrote for another platform finds the new marker and nothing else. To keep an open pull request at one comment through the upgrade, the gate that posted before it takes over a comment carrying the old `<!-- variance-authority: pr-docket v1 -->` when none carries the new one. The composite action does so by default; a job that never commented before sets `adopt-unkeyed-comment: 'false'`, so it does not take another gate's docket.
  - `variance carry --format github` prints `project`, the config's `project` as one path segment a ref and an artifact name both take: every UTF-8 byte but a letter, a digit, `_` or `-` written as `%XX`. A project holding a lone surrogate is refused. The action names the report page artifact `variance-report-<project>.html` with it, so two jobs in one run each upload their own.
  - The composite action's `image-ref` input is replaced by `image-ref-prefix`, a prefix: the action pushes the images to `<prefix>/<project>/images/<head branch>`, so each job's comment links its own pictures. A workflow that passed `image-ref: refs/variance/images/<branch>` passes `image-ref-prefix: refs/variance/project` instead, and its cleanup deletes every project's ref for the branch. `image-ref` is still declared, and set, it fails the run rather than leaving the comment without pictures behind a warning.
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
- 7e4c191: `review.json` names each case once

  A change that moves most of a suite enters most changed regions with most of its cases, and `review.json` wrote every case in full under every region it entered: 541 MB for a thousand commits of this repository, past what `--from-run` could read back. `review.json`, and `variance review --format json`, now carry `version: 2` and a `cases` list holding each case once, ordered by test file, title and id; a region's `called` lists the places in `cases` of the cases that entered it, and its `tests` are left out, being the test files of those cases. The same review is 56 MB. Places hold within one file: match cases on `id` to compare two reviews.

  `--from-run` reads `review.json` a member at a time, so it reads a file larger than a single string holds, in this shape or in the one before, which has no `version`.

  A reader written for the shape before — an older `variance review --from-run`, or a script reading `files[].regions[].called[].name` or `tests` — misreads this one: upgrade the CLI, and read a region's cases as `cases[called[i]]`.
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
- be0e0c6: `share --suite` names the commit of the mainline's record

  `variance share --suite <name> --format github` prints `commit=<sha>`, the
  commit the mainline's record of the suite was made at, and `commit=` when the
  mainline has none, for a workflow to merge a pull request with that commit
  instead of the base tip. The `record of "<name>":` line goes to stderr.
- 057084b: `variance story` compares tests with each other: name each with its own `--name`, two or more, and every test is a side, set against the others the way the readings of one test are, leaving out what ran before each test, which follows where it sits in its file. Write `<file> > <name>` for a name two test files hold. `--compare` takes more than two labels, as `--compare a,b,c`. A comparison of any number of sides lists what holds on every reading of some sides and none of the others under the sides that hold it, and an order the sides hold differently with the sides on each side of it. `compareReadings` takes the sides as one list, and a `Comparison` carries `only` and `orders` in place of `places`, `said` and `reversed`.
- 4aa7b16: The pull-request comment shows each change at full size

  The comment showed a changed subject as its whole before and after images side
  by side at half the comment's width, so on a long page the change was a few
  pixels tall. `changeImages` in `@variance-authority/png` cuts a window around
  each changed region and each removed span, with 32 rows and 48 columns of
  context and at least 320 pixels wide, and lays the three heaviest windows out as
  before, after and the difference, one window under the next. The before panel is
  read through the row alignment, so it shows what the after rows replaced,
  removed rows included.

  `variance run` writes it beside the before, after and diff images as
  `<subject>.change.png` and names it in the report as `images.change`. The comment
  embeds that one picture at its own size when the report names it, and the whole
  before and after pair otherwise; the image refs carry the same picture, and the
  comment's text does not grow.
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
- 8110304: `variance` names its faster direct call when a package manager launched it

  A package manager that runs an installed binary starts itself first, and on a
  large workspace that start can cost more than the answer. Launched that way,
  `variance` ends its stderr with one line naming the same command through the
  installed binary, by its full path:

  ```
  variance: the same command answers faster: /path/to/checkout/node_modules/.bin/variance ask symbol --name readFlags
  ```

  The answer on stdout and the exit code are unchanged. The line is not printed
  for a direct call, inside a package script, in CI, when the program runs in
  another directory than the command was typed in, or when the nearest
  `node_modules/.bin/variance` is not this program's file — missing, as under
  Plug'n'Play, a wrapper script, or another install's.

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
- 10702f8: A changed function a case ran is no longer counted under 🔴 in the review's package table

  A function a case entered, with a branch no case took, was counted under 🔴 in
  **Where this change lands**, whose legend reads *no case ran it*, while the
  table of what ran gave the same function 🟡 or 🟢. The package table now marks
  each function as that table does, by the nearest test that entered it, and a
  new column counts the functions holding code no case ran: the ones no case
  entered and the ones with a branch no case took. In `review.json`,
  `changedPackages[].reaches` counts each function by its own region, and
  `changedPackages[].uncovered` counts the ones holding code no case ran.
- 7f18de7: `variance ask` answers when a package it does not call is half-built

  `ask uses` and `ask symbol` read the source index, yet loading `ask` pulled in
  the whole `run` command, and through it `@variance-authority/observe`,
  `@variance-authority/png`, the raster store and the Storybook collector. A build
  interrupted part way through any of those stopped every question with a stack
  trace. `ask` now loads none of them. When a module the program loads for a
  command was never written, the program names the package and the missing file
  and asks you to rebuild that package, or to reinstall it when it is installed
  under `node_modules`, instead of reporting a defect in the tool. An output left
  empty or cut short still reports a defect.
- a57febe: `variance review --format json` prints a review too large for one string

  Every changed region in a review lists the cases that entered it, so a change that moves most of a suite's regions spells more JSON than V8 holds in one string. `variance review --format json`, and `--out` writing `review.json`, failed on such a change with `RangeError: Invalid string length` and wrote nothing. Both now write the JSON as it serializes, a region at a time, so the answer is never held whole. The text is the same as before.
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
- 90358a4: A proposed mock names the module, not a runner's call

  `distill` spelled its mock proposals in one runner's API: a file reading
  proposed `jest.mock('../src/editor', () => ({ edit: jest.fn() }))` for a test
  file Vitest runs, and a case reading proposed `vi.mock(...)` with a note that
  `jest.mock` and `sb.mock` said the same. Both now name the module and why, and
  leave the call to the test file's runner. A file reading reads
  `Or mock src/editor.ts in this file, so src/dialog.ts does not load it: stand a
  function in for each value it exports (edit, format); an automock loads the
  module to read its shape.` A case reading reads `substitution to try: mock
  src/heavy-chart.tsx in this test's file; loading it is all this test used of
  it. Stand in for what it exports: an automock loads the module to read its
  shape`. The module is the repository-relative path the rest of the reading uses,
  not a specifier relative to the test file. A script that matched either line's
  old text has the new wording to match.
- fcd716a: `report --format html` shows every picture when the page names them by path

  A run writes each picture under its subject id percent-encoded, so the after
  picture of `docs/test-level-coverage` is `docs%2Ftest-level-coverage.after.png`
  on disk. The page wrote that name into `src` as it was, and a browser decodes
  `%2F` to `/` and asks for `docs/test-level-coverage.after.png`, which does not
  exist. Without `--embed-images`, every picture of a subject whose id has a
  character the file name encodes did not load. Each segment of the path is now
  percent-encoded in `src`, so the browser asks for the file on disk. A page made
  with `--embed-images` is unchanged.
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
- 6b22c50: `report --format html --embed-images` writes a page for a run of any size

  On a run whose pictures came to hundreds of megabytes, such as 142 tall
  full-page screenshots with a before, a diff and an after each, the command
  failed with `RangeError: Invalid string length` and wrote nothing. It now
  writes the page as it goes, a batch at a time, and holds one picture at once.

  A picture two subjects share is carried once. Every card comes before the first picture,
  so you can filter, read regions and copy commands while the pictures load.
  Each picture arrives in the order the page shows it, holds its place at its
  own size before then, and is decoded only near the screen.
- 8b25316: An embedded HTML report opens on what changed and decodes what is shown

  `variance report --format html --embed-images` carried every subject's before,
  difference and after pages first and decoded every picture as it arrived. One
  documentation page 57,691 rows tall made a 42.5 MB file whose change picture
  arrived last, after 17 seconds on a 20 Mbit/s link. The picture each card opens
  on is now carried before every other picture, and a carried picture is decoded
  only when a view near the screen shows it. A full page longer than 16,384
  pixels is not carried when its run cut a change picture; the card names each
  page left out, with its size, and the pages stay beside `report.json`. The same
  run's page is 486 KB and shows its change picture within 90 ms on that link.
- b1a5160: An excluded subject is reported as excluded on purpose

  The pull request comment, the MCP summary and the tribunal's coverage line
  said "excluded by configuration". A subject is also excluded by a story's tags
  or by a page's own `data-variance-exclude`, so they now say "excluded on
  purpose", and the run report keeps each exclusion's reason.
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
- 8bf025b: The dependency lexicon is merged on every edit, not only the first since the index was readied. Each update after the first rewrites the index's working layer rather than appending to it, and the merge took that for a chain it could not follow, so it read every source file, resolved every dependency and re-hashed every declaration again. `variance index` now says when the lexicon was merged.
- 41ea367: A name nothing declares is an answer over MCP, and in `intersection`

  `variance-authority-help` and `variance serve` answer `docs_symbol` and
  `docs_uses` about a name nothing declares with the text `variance ask` prints,
  as a result rather than an error, after reading a reused generation again.
  `variance ask intersection` with a question about such a name answers that no
  file is in all of them, naming beside that question what was read and declares
  nothing, instead of refusing. `serve` takes `answered`, which turns what a tool
  threw into a result, and `foundNothingAnswer` is the answer every surface gives.
- 4d1161e: `variance review --format handover` names the changed source files that no record holds, in any language the source index reads, such as Rust. It no longer says the change touched no function when it could not read those files. The review comment's *not in the record* list now carries those files too. It drops test files whose cases the record holds.
- 0a9aefd: The review page opens on the change at its own size

  A full-page capture is tens of thousands of pixels tall, and the review page
  scaled it to fit its frame, so a sentence of the page was a grey line and a
  long page was a strip a few pixels wide. The page now opens each subject on the
  crops the run cut around its largest regions — before, after and the
  difference, one image pixel per screen pixel — under a new first mode,
  `change`, and falls back to `regions` when the run cut none. The other modes
  show the pages at full width in a frame that scrolls, the wipe handle runs the
  page's full height, clicking a region's row in the table — or pressing Enter on
  it — scrolls to its box and marks it, and the number keys reach every mode.
  Clicking a region's row no longer hides every subject: the cause filter
  listens to its own buttons only.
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
- 27ab269: The change image shows before beside after, labelled, the change marked on both

  The change image stacked before, after and a red pixel difference one under
  the next, so a reviewer had to find a reflowed paragraph by comparing panels a
  screen apart, and the red covered every line the paragraph pushed down.
  `changeImages` now lays each window out as its before beside its after, row for
  row through the alignment, with striped filler opposite rows only one side has.

  The sheet reads as one picture. Every window is cut as wide as the widest,
  framed, on a neutral canvas with a margin around and between the windows. A
  window's top and bottom move out of any line of text they would cut. Each column
  is labelled `Before` or `After`, beside a red or a green dot, and a new optional `labels`
  argument sets the subject over both and where each side came from beside its
  label; the CLI passes the subject's id, `baseline` and `this run`. The text is
  Inter, drawn from glyphs the package ships, under the SIL Open Font License 1.1
  in `glyphs/inter-LICENSE.txt`.

  What changed is washed in red on the before and green on the after, with an
  edge of the same colour just outside it, widened to the space either side of
  the words it starts and ends in, so it covers no neighbouring letter. Rows that
  only moved are not marked on the panels: a blue arrow in the gutter runs beside
  them, its head the way they went. A run of identical rows — a blank gap, or the plain inside
  of a box — that grew or shrank by more than a row gets a window while the changes leave one free, and a blue line across the
  gutter instead of a mark; one that changed by a single row is rounding and is
  left out.

  `AlignedRows`, exported from `@variance-authority/png/mask`, carries two more
  required spans for this: `grown`, the inserted rows that only repeat a run of
  identical rows that got taller, and `shrunk`, the removed rows such a run lost.
  Code that builds an `AlignedRows` itself has to supply both.
- f90242e: `variance ask symbol` and `ask uses` answer a name nothing declares on stdout and exit `0`, instead of refusing on stderr. The answer says what was read and declares nothing, where else the name may be written, and that a text search such as `rg` finds a name written only in a string or a comment. `variance-authority-help` answers the same way.
- b7be5b1: An unstable subject is described as read twice in a row, not seconds apart

  The second reading is taken as soon as the first has finished, each one once
  the page says it is ready. Nothing waits between them. The `[unstable]` reasons
  and the `UNSTABLE:` summary line used to say "seconds apart" and "seconds
  later", which read as a deliberate delay.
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
- 6755276: `variance distill --file <path>` lists each module no case entered under the
  import that made the test file load it: the topmost import every path from the
  test file to the module runs through, with nothing behind it that a case
  entered, often in a module the test used rather than in the test file. A module
  two imports reach is listed as shared, with the nearest file every path to it
  runs through; one no static import reaches, such as a dynamic import's, is
  listed apart. The file graph is read from the checkout only when the reading
  has a module no case entered. A module the file mocked with a factory was never
  evaluated, and its import is not walked.

  `@variance-authority/core/relate` exports `dominatorsOf`, each node's immediate
  dominator from a root. `distillFile` takes an optional `imports` lookup and
  sets `cause` on each module no case entered; `@variance-authority/distill`
  exports `LoadCause`.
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
- 76e7340: `variance layers --against` names a package that started or stopped importing another package and kept its layer. `layerMoves` returns these packages as `held`. A package that appeared or vanished is now named with its layer and every package it imports, and `layerMoves` returns it as a `LayerPresence` rather than a bare name. So every package edge that a change adds or removes is reported once, whether or not a layer moved.
- a9bcd21: `variance distill` walks dynamic imports of a quoted string beside static ones, so what
  only an `import()` reaches is listed under it, printed as `lazily imports`,
  rather than apart as unseen. A module a static and a dynamic import both reach
  is listed as shared, and a lazy import under an unused static import is owned
  by the static one. Only a dynamic import or `require` whose specifier is not a
  quoted string, or a load the runner made, is still unseen.

  `distillFile` and `distillScope` take an optional `lazy` lookup beside
  `imports`, and an import cause carries `lazy: true` when only a dynamic import
  brings its modules in.
- 69a3fcd: A mainline that gave no record is not asked again for 10 minutes. The window
  used to hold only for a remote that did not answer. It now also holds when the line has no record for
  the suite, or has one this version cannot keep. Within the window, every reader
  gets the same answer as the first. A record published in the meantime is read
  after the window closes, not halfway through a sitting or a CI run.
  `MainlineMissed.asked` and `earlier.asked` on a `MainlineRecord` give the time
  the line answered, and the reader's note includes it. An unreachable miss no
  longer appends that time to its `detail`.

  `readMissedMainline` and `writeMissedMainline` read and write that answer under
  a suite's read root. A job that is handed another job's read root can then
  stamp the answer as given now. `MissedMainline` is its type.
- ec42738: `variance distill --file` holds the test file's mocks against the file graph,
  whatever the record says. A mock of a module the file does not load, directly
  or through anything it imports, is an error: delete it. A mock of a module more
  than two imports away, past the subject's imports, is a warning naming the file
  that imports it. A file reading carries them as `mocks`, each `unloaded` or
  `beyond` with its `hops` and `importer`. `shadowReach` in
  `@variance-authority/sense/taint` gives each module a file shadows its shortest
  distance from the file along runtime edges, and `mayMock` says whether a file's
  text may mock at all.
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
- bd93f0e: `variance shards --at-distance <hops>` counts the shards of one leg of a change's selection, as `select --at-distance` cuts it, so a near wave run under `VARIANCE_AUTHORITY_AT_DISTANCE` starts only the shards its own files are worth.
- d432339: A page reads its clock in UTC and formats for en-US, not for the host

  The harness the route and Storybook collectors open, and the pages the renderer
  paints, took their timezone and locale from the machine. A date the page
  formatted read one way on a laptop in Sydney and another on a runner in
  Virginia, from one build, and the two compared against one baseline as
  `changed`.

  Both are pinned: `timezoneId` to `UTC` and `locale` to `en-US`. Declare either
  in `variance.config.json` (`"timezoneId": "Europe/Berlin"`, `"locale":
  "de-DE"`) and the collectors and the renderer pin that instead; an unknown
  timezone or a malformed language tag is refused by its field.
  `createHarness` and `createPlaywrightRenderer` take the same two options.
  `@variance-authority/core/format` exports their type, `PageRegion`, and
  `@variance-authority/playwright` exports `pinnedRegion`, which fills in `UTC`
  and `en-US` for a field left out.

  Both are part of the environment key, and the renderer's pair is part of
  `RenderIdentity.rasterization`. A capture read in another timezone or language
  is another environment, and an image painted in one is compared with a
  baseline painted in another, with `rasterization` named as the cause of
  whatever moved.

  `@variance-authority/playwright-test` paints each test in the timezone and
  locale its page runs in: whatever the Playwright project or `test.use` sets.
  When neither sets a `timezoneId`, `varianceFixtures` opens the page in `UTC`
  rather than the host's, so a laptop and a runner in UTC read it under one key;
  Playwright Test already opens it in `en-US` when nothing sets a `locale`. That
  reaches every test of a suite extended with `varianceFixtures`, including tests
  that never call `variance`, so a test that asserts a date formatted in your
  machine's timezone reads it in `UTC` after this upgrade; set `timezoneId` in
  `use` to keep your own. A page
  you hand to `createVariance` is read and painted in whatever its own context
  opened it in, which is the host's timezone when that context set none: open the
  context with `timezoneId: 'UTC'` to match. `varianceRenderer` is now a test fixture, chosen
  by the page, and `varianceRenderers` is the worker's set of renderers, one per
  timezone and locale; a project that overrode `varianceRenderer` at worker scope
  overrides it at test scope instead.

  **Every image painted by the Playwright renderer is compared under a moved
  recipe once after this upgrade**, because its recipe now carries the timezone
  and locale. Each subject names `rasterization` as the cause of what it reports,
  and one whose pixels moved is `changed`:

  - With `variance run`: the run exits `1` for each `changed` subject. Review
    them in `variance report --format html` and adopt them with
    `variance accept --all`. A rerun reports `unchanged`.
  - With `@variance-authority/playwright-test`: the suite fails each `changed`
    test, and `--update-snapshots=changed` adopts them.
  - With `@variance-authority/vitest-browser`: `vitest --update` adopts them, as
    `variance accept --all` does.

  `@variance-authority/vitest-browser` reads no `variance.config.json` and takes no
  timezone or locale, so it paints in `UTC` and `en-US` whatever its tab ran in,
  and neither it nor `@variance-authority/unit-test` writes a timezone or locale
  to the environment key.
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
- 9e03085: `variance review --format handover` prints breadcrumbs to the coverage of a
  change's area as one collapsed block for the pull request body, read from the
  record this checkout already has. A review bot reads the body when the pull
  request opens, before CI has finished. It gets a line for each changed
  function no case reached, the change wrote, or a case reached only from far,
  from a distance not measured or only while its module loaded, those no case
  reached first, with the test file to open; functions reached from near are
  counted. Past twelve lines the rest are counted, and the block ends with the
  `variance covering` command for one file. A suite run on the change answers
  alone for every changed file it read; when nothing is left unreached, what
  only a record from before the change reached is counted apart. Markers around the block mark what a later run's
  block is pasted over.
- 44f04f3: A review names what each case arranged

  The markdown `variance review` writes lists, under each changed function a case
  ran, up to 30 cases with the preconditions each said, in the form `covering`
  prints: `flag=ff-on (src/checkout/total.test.ts:31)`, and counts the rest. When those cases said more than
  one value of a name, the function's line names every value: `ran under
  flag=ff-off, flag=ff-on`. A record made before cases said anything says what
  they arranged is unmeasured, and cases nobody listened to are counted apart
  from the cases that said nothing. `review.json`, from `--format json` or
  `--out`, carries every case: `ReviewCase.preconditions` holds what it said, and
  `ReviewCase.id` tells apart two cases that share a file and a title.

  `variance covering --where` that keeps none of the cases that covered a line or
  function says the filter left none of them, and how many there were, rather
  than that no named test covered it. `CoveringWhere.ran` holds that count.
- 5c5b2f6: A review says what it read

  `variance review --format markdown` names what it read: the commit reviewed, the commit the change starts from, the commit the cases ran at, and the commit of each recording coverage is compared with. On a pull request CI checks out GitHub's merge of it, so the comment names the pull request's head and the merge it was tested as, and says it describes an earlier commit once the head moves on. Each changed place links to its lines at the commit reviewed.

  Each changed region is `new`, `modified` or `moved`, in place of `written`: moved when the lines the change wrote are text the diff removed, and `movedFrom` names the file it came from. `changedLineCases` counts the cases that ran a changed line, as `variance covering --line` names them for each one, beside `cases`, which counts the cases that entered the region. Changed functions are one table with both counts, how the edit wrote each, and the first three test files; the cases by title stay in `review.json`. The cases added and removed come first, and a legend explains the marks. The Mermaid graph of changed functions follows the table, folded, and gives each function its edit and both counts.

  Coverage changes are said in plain words, each signed by what it does to the count: `+51 newly run · −2 no longer run · +19 run in 22 added regions`. The markdown prints a suite's count at the base and now beside those parts, and says so when they do not add up. The review no longer folds in the source no suite recorded; `variance coverage` still prints it.

  `hunksOf` is exported from `@variance-authority/sense/test-selection`, the hunks of a diff under the names `changedLines` gives. `workingTreeChanges` is exported from `@variance-authority/sense`, the paths the working tree disagrees with `HEAD` about.
- 8146400: A review says where a change lands, a package at a time

  A review listed changed functions one by one, so in a monorepo you could not
  tell which owners a pull request touches, or whether a package's own tests ran
  its change or another package's happened to. When the changed functions sit in
  more than one package, the review comment now follows its verdict with **Where
  this change lands**: one row a package, as its nearest `package.json` names it,
  with its changed functions counted by mark, the packages whose tests ran them
  (`own` for its own), and how many other packages import its changed files,
  type-only imports included.

  | Package | Changed functions | Ran | Tests from | Packages importing it |
  |---|--:|---|---|--:|
  | `@acme/cart` | 3 | 🟢 2 · 🔴 1 | own, `@acme/checkout` | 4 |
  | `@acme/money` | 1 | 🟡 1 | `@acme/cart` | 12 |

  Packages with code no case ran come first. The table stays within 10 rows in a
  repository of any size: past that, the packages whose every changed function a
  test importing its file ran fold into one row, and the packages that do not fit
  above it into another. `review.json` lists every package under
  `changedPackages`.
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
- 24da158: `variance distill --file` says, under each import that loads what no case
  entered, what the test file can do about it, by how far from the test file the
  importer is. An import the test file writes is an error, with "delete the
  import" when the file references none of it. An import a file the test file
  imports writes is proposed as a `jest.mock` with a factory that stands
  `jest.fn()` in for every value the module exports, where that file reads none
  of it or reads it only in functions no case ran, and the module's exports are
  known. An import further away is a warning to fix it in its importer. A reading
  names a function by its name, not its region's path. An import cause carries
  `reach`: `test`, `subject` or `beyond`, and for a subject's import `exports`.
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
- da0cdbc: `variance collect` writes the suite index without a visual run: no baseline,
  no comparison, no image. Each CI job collects its shard into a part, and
  `variance collect merge evidence-*.json --out suite.index` folds them:

  ```bash
  variance collect --shard 1/4 --workers 2 --out evidence-1.json
  variance collect merge evidence-*.json --out suite.index
  ```

  Each part records its plan, its build (Storybook digest, commit, and every
  source file under `source.dirs` as it is on disk), the config that shaped the
  reading, the environment its engine reported, and an outcome for every
  subject its shard owns. The merge refuses parts from different builds, plans,
  configs or environments, a missing or repeated shard, and sharded and
  unsharded parts together, and names the shard to collect again. While any subject failed, it leaves the index at `--out` as it was,
  writes `<out>.incomplete`, and exits `2`.

  The suite index is version 2: it carries landmarks, the file that declares
  each subject, fields the reading did not reach apart from fields it read as
  empty, coverage with the reason each subject was not observed in a run
  report's words, and the build it came from. Version 1 indexes still open, without those facts.

  `variance run --workers` keeps where every worker located a component. Before,
  the report's lexicon carried only the last worker's locations, so a component
  another worker located fell back to the source scan's candidates.

  `variance share` refuses an unsharded part beside sharded ones, and two
  unsharded parts, rather than composing them into one index. A suite part that
  exists but cannot be read stops the command with its path.
- a4dadcb: `covering` answers a module the run loaded without instrumenting it with the test files that loaded it

  A module the run loaded without instrumenting it, such as one named in
  `unprobed` or one whose text the run could not parse, was refused as if the run
  never loaded it, while `variance select` selected every test file that loaded
  it. `covering` now answers with those
  files, in `preconditionOf`: each holds the module as a precondition, and a
  change to it selects every one of them. No case and no line is named, because
  nothing measured them. Under `--cases` or `--where`, only the test files of
  the cases asked about are named. A file no test file loaded and no suite declares is
  still refused, and a record whose coverage cannot be read is refused as unable
  to say, not as never having loaded it.
- 988d0a2: An export's doc comment can declare its role with `@testOnly` or `@production`, and `variance restrictions` checks it with no `.relations.json`. It lists every shipped file that imports a `@testOnly` export, directly or through re-exports; every `@production` export that only tests import; and every export that declares both. What a `*.stories.*`, `*.story.*` or `*.examples.*` file imports from its own directory or below is held to its role as shipped code is, while what it imports from elsewhere stays test code; the code map counts `*.examples.*` files as tests. `Export.roles` gives the declared roles, and `declaredRoles()` runs the check. The source index format is version 16, so `variance index` rebuilds it once.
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
- 86a05ca: `variance distill` finds a test by its file and title: `--file` takes the test
  file's path in the checkout, and `--test` takes the recorded id or the whole
  title, in the record's case index, and reads the case's journals by its id.
  When more than one test fits, the command prints their ids. `distill()` takes
  the same `file`, and `test` is optional when `file` names a file with one test.
- c06fa28: `variance distill` with neither `--test` nor `--file` reads every test file of
  the record, or with `--from <dir>` every one under a folder or a package, and
  ranks each import by the lines it loads for nothing, counted once in every test
  file it reaches. With no `--suite`, it reads every declared suite and names one
  that has not recorded. The file graph is read once, and only when some test file
  loaded a module no case of it entered.

  `@variance-authority/distill` exports `distillScope` and
  `formatScopeDistillation`, with `ScopeRecord`, `ScopeDistillInput`, `ScopeDistillation`,
  `Spill` and `SpillCause`.
- 8fa1aac: `variance distill --file <path>` reads the test file the path names, and no other

  `--file` takes the test file's path, relative to the checkout or absolute, and
  reads it as the record spells it: repository-relative, with `/`. A recorded
  path that contains the one you gave, or ends in it, is another file, so
  `--file test/dialog.test.ts` is refused when the record holds only
  `test/dialog.test.tsx`, and so is `--file dialog`. The refusal names no
  other path, and says the record names each test file from the repository root. A path outside
  the checkout is refused as outside it. The same holds when `--file` narrows
  `--test`. From Node, `distillFile` and `distill` take `file` as the
  repository-relative path and match it exactly.
- a07d9aa: `variance distill` reads the execution index your last recorded run left, the
  one `covering` reads, so a run wrapped in `withTestSelection` needs no
  `executionFile` and the command needs no `--execution`. `--suite <name>` picks
  one declared suite's index. `--execution <path>` still reads any other index,
  including JSON from another tool. With nothing recorded, `distill` refuses as
  `unrecorded`.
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
- fa48984: `variance prune` removes the cache entries whose checkout, worktree, process or
  commit is gone, now, and prints what it freed. It reads no project
  configuration, so a repository that only runs its test suites can keep its
  cache bounded in a CI cleanup step or a scheduled job.

  `variance doctor --prune` is removed; `variance prune` does what it did.
  `variance doctor` still prints what the next prune removes.
- 9bea264: A variation record carries `step` — the `axis`, its `position` among the format's axes, and the parent's and the subject's values on it, as `from` and `to` — when the configured name format read the pair. A pair linked any other way has none. `VariationStep` is exported beside `VariationRecord`.

### Patch Changes

- 8877994: `variance select` compares the install from the one the suite ran on, and names the lockfile when a bump keeps tests in the run

  A suite recorded over a lockfile you had not committed yet was compared from the
  lockfile at the journal's commit, so the bump the suite had already run on was
  read as a change, and selecting with nothing edited ran every test that loads
  the bumped packages: `skipping 0 of 198`. The comparison now starts from the
  install the recording kept, so the same selection skips the whole recorded
  suite, and a lockfile or manifest you change after recording, or undo, is
  compared from the recorded one. Tests a later run leaves where they last ran
  are compared from the install they ran on too, so committing the bump and
  running the selection does not put them back in the run. A recording that kept
  no install is compared from its commit as before; one whose kept texts this
  cache does not hold is compared from its commit too, and a note says so for each
  commit it happened at. A suite that ran with its lockfile deleted is no longer
  said to be missing it from the commit: the note says the suite ran without one.

  A package the lockfile resolves differently is walked back to the files that
  import it, and those files are read as changed whole. The selection then said
  that no skipped test "covered a changed line", named no lockfile and no
  package, and a suite that ran in full over a dependency bump looked like a
  recording that had stopped narrowing. Now the reason says a test may also have
  entered a file the install moved, and a note names the lockfile, where it was
  compared from, each package it moved with the package most of its files
  imported it through (`tinyglobby through vitest`), and the files that import
  them. A manifest whose `name`, `exports`, `main` or `type` moved is named the
  same way. `variance select --format json` gives the lockfile, the packages, the
  moved manifests and the count of files under `install`.
  `variance review --format json` names the same lockfile under `beyond`.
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
- 8187fb1: Each `variance` command loads only the modules it calls. Every command used
  to load every other command's modules first, Storybook, the pixel stores,
  history, the MCP tools and the help among them. On this repository:

  - `variance --version` takes about 85 ms, where it took about 170 ms.
  - `variance index` takes about 165 ms, where it took about 245 ms. The help
    is loaded only by the follow-ups `index` hands to another process.
  - `variance select --suite unit` takes about 445 ms, where it took about
    565 ms; part of that is fewer git processes.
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
- 21438bc: Reading the mainline's record no longer throws when the daily prune of the
  cache is due and finds something to remove. `variance review`, `select`,
  `coverage`, `share --suite` and the `suiteBase` export failed with `Cannot read
  properties of undefined (reading '0')` on the first fetch of the day whose prune
  removed an entry or failed to. The record note that `variance select` and `share --suite`
  print now ends with what the prune took, in the words `variance prune` uses,
  such as `cache: freed 8.0 MiB in <cache>: 1 directory nothing writes any more`.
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
- 261a6b2: `3-` runs the near tests the run `0-2` saved did not run

  `0-2` saves its run before `3-` is cut, so `3-` reads another record: the tests
  `0-2` ran are at HEAD, and every other test is read from where it last ran. That
  reading can bring a test within two imports of the change that the reading `0-2`
  was cut from did not select, and neither leg ran it. In this repository, an
  inserted function selected 5 such tests at 2 hops after `0-2` had run.

  A leg that starts past 0 hops, cut after a run was saved at HEAD, now also runs
  every selected test nearer than its first hop that still last ran before HEAD,
  and says how many on stderr. A test `0-2` ran is at HEAD, so none runs twice.
- f62f217: A config below the repository root loads when the root's suites carry to the root's share

  `variance run`, `adjudicate` and every other command reading a
  `variance.config.json` below the repository root used to exit 2 with
  `` `suites.<name>.carry` is "share", and the file has no `share` section to carry it `` whenever the root declared its suites with `"carry": "share"`. A suite carries
  to the root config's `share` section, which is where `share --suite` and
  `select` read it, so that is the section the check now reads. A member config
  needs no `share` of its own. A root whose suites carry to a share it has no
  section for is still refused, and a member config under it is refused naming
  the root file, which is where the section goes.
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
- 8380cb9: `covering` no longer offers a different file that shares the name as the one you asked about

  When the file you asked about is not in the record, `covering` points at the
  recorded spelling, because the usual cause is the right file under another
  root. It used to point at any recorded file with the same name, so
  `packages/core/src/format/stabilize.ts` was answered with "The record spells it
  `packages/dom/src/stabilize.ts`", a different module, which reads as a stale
  record. The sentence now names a recorded path as the spelling only when it is
  in `spelled`: one of the two paths ends in the other with a directory in common.
  One that shares only the file name is named as sharing it. The same holds for a
  `--cases` test file.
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
- eb2bff9: `review --coverage` reads the changed regions from every declared suite

  With `--coverage`, the changed regions a review lists are read from every
  declared suite, not only the one named with `--suite`. A suite answers for a
  changed file it ran as the tree holds it, so a region no unit case entered and
  an integration case ran is listed as run, by that case, and no longer as run by
  no case while the coverage section beside it counts it. Each region is the
  reading of the suite that came nearest, as the handover in a pull request body
  already joins them. Where no suite ran the file's current text, the suite named
  with `--suite` answers alone. The runs, the base and the freshness the summary
  states are still the named suite's.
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
- 8844d8d: A suite is set up by how it reaches the code

  The agent skill now covers setting up a suite's `before` and `relations` in
  `variance.config.json`, not only fixing a selection that came back wrong. It
  starts from how the suite reaches the code: a suite that imports what it tests
  keeps `relations`, and one that drives an app or a built Storybook from another
  process sets `"relations": false`. It lists which files the Vitest, Jest and
  Rstest integrations already record, and which you name yourself: `globalSetup`
  in every runner, Jest's `globalTeardown`, Jest's and Rstest's config file, Jest's `moduleNameMapper` and `transform`
  targets, and everything a Playwright config names. For a suite over Storybook,
  it names `.storybook/`.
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
- 29d0bf1: Comparing the install at a commit reads every changed `package.json` and the lockfile at that commit in one git process, instead of one `git show` per file. A diff that touched 46 workspace manifests made `variance select` 0.35 s faster on this repository. A patch handed to `variance select` is read the same way: every blob its `index` lines name, in one `git cat-file --batch`, where it started two `git cat-file` processes per manifest at once. Which manifests count as moved is unchanged.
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
- 10ab2ee: `variance distill` resolves its suite as `review` does

  In a repository that declares several suites, `variance distill` without
  `--suite` exits as an operator error that lists the declared suites and asks
  for `--suite <name>`, where it failed as a defect in the tool with a stack
  trace. With one suite declared, it reads that suite's record.
- c272d0a: `variance share --publish` refuses a shard's part it cannot read

  When a `report.suite-part.json` beside a shard's run report is there but cannot
  be read, such as one in another format or version, the command publishes
  nothing, exits 2, and names the part and why it cannot be read. It used to
  report a defect in the tool and print a stack trace.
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
- 337b108: `variance ask` refuses a word after the question when the question reads no
  report, and exits 2. Every word after the question is a report path, so a
  question about the code and a question asked of a watcher had no use for one
  and dropped it: `ask packages @kbn/name` listed every package, and `ask search
  --query rule executor` searched for `rule`. The refusal names the word and the
  flags the question takes, in the sentence a flag it does not take is refused
  in:

  ```
  `executor` is not an argument `variance ask search` takes; it takes --query, ...
  A value of more than one word is one argument, in quotes.
  ```

  To ask about one package, ask `variance ask entrypoint --package <name>`.
- 8fa094e: `variance carry restore` ends the restore keys for baselines and for an `actions-cache` report with each other mainline, as it does for a recording. A pull request into a branch that saves nothing, for example the base of a stacked pull request, restores what a mainline saved, instead of finding no store and reporting every subject as `new`.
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
- 6dd17a6: `covering` names only the path you asked about when the record does not hold it

  When the file you asked about is not in the record, `covering` used to guess
  which recorded file you meant and offer it as "the record spells it": any
  recorded file with the same name, so `packages/core/src/format/stabilize.ts`
  was answered with `packages/dom/src/stabilize.ts`, a different module. Two paths
  are two files, so the refusal now names the asked path, the record it read and
  nothing else, and says the record names files from the repository root. The
  same holds for a `--cases` test file the index holds no case of. `--file` is now
  read from the root with `./` and `..` collapsed, an absolute path as an editor
  copies it is accepted, and a path outside the root is refused.
- 7481996: `variance covering` across declared suites now prints the answers first, then
  any suite with no recording yet, and names every suite that never loaded the
  file on one closing line, `Not loaded by chromium (e2e): …`, instead of opening
  with a paragraph per suite that carried the record's cache path and file count.
  When no suite answers, each still explains in full, with the record it read.
  `--format refs` follows the text.
- ef496ad: `covering --where` and `review` name what was recorded

  `covering --where` prints `Kept the 2 of 4 cases that covered … and recorded
  prices=discounted.`, and `none recorded prices=sale` when it keeps none. A case
  recorded without preconditions is counted as `1 case was recorded without
  preconditions, so whether it ran under any of that is unmeasured.`; `review`
  prints `the state it ran under is unmeasured` for the same case. The refusal on
  a record with no preconditions says it was made before preconditions were
  recorded, or by a runner that does not record them. Anything that matches on
  the old `and said` or `not listened to` text needs the new wording.
- 73f40a8: `variance_changed_tests` prints what each case said, with the call that said it, on the case's line, as `variance covering --since` does.

  `variance covering` prints what each case said, and its twin, in every answer that lists cases. The `--since` text carries them on each case line, and the whole-file and plain `--line` or `--function` answers print each case's twin without `--where`; under `--format json` the answer carries `twins` in every form. A twin comes from the case's own test file, and a large set prints as its count and the first three names. `--where` counts out of the cases that covered what you asked about, not the whole record. When a case says one value twice, the row keeps the site that said it first. The `afterEach` warning, the invalid-value warning and the misplaced-call error name the call site from the checkout, as the row does, under every host that knows the checkout, including a runner built on `@variance-authority/sense/runner`.
- 5cd0075: The first run laid over a record that crossed a checkout — a seeded worktree, a
  mainline record fetched in CI, a shared one — names the commit that record's
  coverage stands at as the commit of the cases it replaced. A crossed record keeps
  its cases and drops the run that wrote them, so that commit used to go unnamed,
  and `variance review` and `covering --cases last` after the CI record job folded
  its shards over the mainline's record had no commit to diff the replaced cases
  from.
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
- b106be3: `variance journeys <shard.bin>... --suite <name>` lands the shards in a repository whose root `variance.config.json` declares its suites and configures no visual project. It used to stop on ``variance.config.json: `profile` must be a string``. Under `--suite` the command reads the root config only, the way `share --suite` does, and reads the suite's whole record, because no report names subjects to narrow it to. The pool line says so. `--config` next to `--suite` is refused.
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
- 36c40d5: `@variance-authority/sense/test-selection` reads the `names` grammar

  The `names.axes` grammar is now exported from `@variance-authority/sense/test-selection`:
  `parseNameGrammar`, which checks a `names` value and throws `NameGrammarError` naming
  the field, `nameIndex` and `structuralParent` for a subject id, and
  `heldValues`, `outsideVocabulary` and `caseTwins` for what a case said on the same
  axes. `variance run` pairs a subject with its parent, and `variance covering
  --where` reads a case's axis and twin, through this one implementation, so a
  reader outside the CLI holds a case to the same vocabulary and base. The config
  refuses what it refused, with the same messages.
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
- ba72ac6: Retired cases that do not read are refused

  `variance covering --cases last` and `variance review` compare a run with the
  cases it retired, kept in the record's `cases.before` section. When that section
  was there but did not decode, the report said the record held none of these
  cases, as if nothing had come before. It now stops with an error that names the
  record and why the section did not read. A record that kept no `cases.before`
  still says there was nothing to compare.
- bea4c97: The skill's producers reference says that the Vitest, Jest and Rstest recording
  seams hand an RTL `watchTest` journal to the case under its attempt, and that a
  run that does not record keeps it out of every record.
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
- 3716ab5: `variance select` no longer waits for the code map, the journeys, the
  dependency lexicon and the questions that `variance index` leaves to a process
  of its own on your machine. It reads none of them. It waits only while that
  process brings the index up to date and folds its working layer into its base,
  which it does before the four, and prints `waiting for process <pid> to fold the source index`
  on stderr while it does. `variance index` followed at once by `variance select`
  no longer pays for the follow-ups. Every other command still waits for all of
  them, and the `follow-ups:` line now says the next command that reads them
  waits. When that process ended before it finished, `select` reads the index as
  it stands and leaves the follow-ups to the next command that reads them, which
  makes them as before.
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
- bcc9eaa: The README leads with the runner selecting itself, and the skill shows the edit loop

  `@variance-authority/sense`'s README now opens with a wrapped Vitest or Jest
  run that leaves out what a diff cannot reach once `VARIANCE_AUTHORITY_SINCE` is
  set, and the selection API follows as the way to ask for the skip list
  yourself. Its retirement paragraph describes how a run over an edited module
  reads the edit from both texts, rather than marking every test that ran it.

  The `variance-authority` skill's test-selection reference adds the loop an agent
  runs after each edit, nearest tests first, and says that a wrapped runner
  resolves `@variance-authority/cli` from the project.
- 2de1f7b: `variance share --publish` writes the suite index as `suite-index-v2`, the
  format its bytes are in. It was written as `suite-index-v1`, so a CLI that reads
  only version 1 fetched it and failed to decode it, instead of saying `it holds
  suite-index-v2, a format this version does not read`. `variance share`, and
  every command that reads the mainline's suite index, reads `suite-index-v2` and
  still reads a line that holds `suite-index-v1`.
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
- 34c5e6b: `variance carry --format github` names the suites given to the share

  When the root `variance.config.json` gives any suite `"carry": "share"`, `variance carry restore --format github` and `variance carry save --format github` print `shared-suites=<name> <name>`: those suites, separated by spaces. A workflow loops over it to read, compare and publish each suite's base record, so it names no suite the config already names. A shared suite whose name holds a space is refused, because the loop reading the line would split it.

### Patch Changes

- 57307e3: A shallow clone no longer prints a distance its history cannot count

  In a shallow clone, `git rev-list --count` stops at the commits the clone was cut at and exits 0 with a smaller number. The distance a mainline lookup prints (`N commit(s) behind the merge base with this checkout`), the `record of "<suite>":` line's `N commit(s) before HEAD`, the merge base a reader uses to pick between mainlines, and how far HEAD is past a branch record all used that number. Each now prints `at a distance this clone cannot count` when the walk between the two commits reaches the cut, and the same number as before in a clone that holds the whole history between them.
- 73fb12d: A diff that a shallow clone cannot read names the checkout that can

  When `variance run --since` or `variance review` cannot read the diff from the base, the error names a checkout of every commit and no trees: `git clone --filter=tree:0`, or `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`. That checkout has an exact merge base. On material-ui it took 20 s and 252 MB, against 14.7 s and 231 MB for a depth-1 checkout; the cost depends on the repository's history.
- a7e7c9e: A changed subject with no difference shape is explained by what the run read, not by its retention

  A run fingerprints the regions of a changed subject whenever its collector gives a semantic snapshot, whatever its retention. When a subject has no shape, `variance_changes`, the PR comment and the review service's changelog page said the run compared without a document, in the ephemeral mode or on a raster-only path. They now say the run read no markup for that subject, or only its accessibility tree changed.
- d567e21: An unattributed change is named by what is missing, not by how it was grouped

  The `title` on the `shape only` marker in `variance report --format html` said the change was "grouped by silhouette alone", as though a change with a component were grouped by more. Every change is grouped by its fingerprint, a digest of the changed pixels that does not include the component. The marker now says that no region with that shape was attributed to a component.

  In the same way, `variance adjudicate` and the `variance_adjudicate` MCP tool named an unclaimed change with no component "(no component resolved; grouped by shape alone)". The line reads "(no component resolved)".

  The `@variance-authority/report` README said a change's fingerprint is built from the component responsible, so the same-looking change in two components stays two changes. It is built from the pixels alone: those two are one change, `accept --shape` on it promotes both, and `change.component` names the first component a region in it was attributed to. The `@variance-authority/tribunal` README's definition of a shape is corrected the same way.
- 58d3332: The help server and `variance serve` describe every source question they answer

  `variance-authority-help --help` said `serve` answers "all six" questions, and the instructions `variance serve` sends an MCP client said "nine"; both serve eleven. Neither states a count now, and the `variance serve` instructions name the two they had left out: which third-party packages a location can use (`docs_stack`) and which code the recorded tests ran around a file (`docs_journey_map`). The verb list in `--help` is padded to its longest verb, so `slowest-tests` and `journey-map` no longer run into their descriptions.

  The READMEs of both packages link the documentation on variance-authority.dev instead of a repository-relative path, which does not resolve where npm shows them.
- b29dd6f: `variance restrictions` outside a git checkout is refused in one line

  `variance restrictions` lists the `.relations.json` files git tracks. Run in a directory that is not in a git checkout, it printed git's own error and a stack trace calling itself a defect in the tool. It now exits with code 2 and one line naming the directory, saying it is not in a git checkout and that `--root` names one.
- ddc33fc: `variance run` no longer refuses to start in a repository that declares more than one suite. Without `--suite`, it does not read where its subjects parted in the source, and its report has no section for that. `--suite <name>` reads that suite's record, as before.
- 8d3d515: The skill states what the commands do now, in fewer words

  An audit checked every command, flag, exit code and quoted output in the `variance-authority` skill against the code. The skill now covers `journey-map`, `stack`, `costs` and `variations`, the per-suite answer of `covering`, and the `--suite`, `--since`, `--diff` and `--limit` flags it left out. It corrects what `ask` reads when the configured report is absent, the exit codes of `adjudicate` and of a `symbol` miss, the `--root` flag `variance ask` refuses, the recording path and read order when suites are declared or the checkout is a worktree, and which MCP tools a server serves. `orient`, `journey-map`, `stack` and `slowest-tests` move to their own reference, and the selection API moves out of the test-selection reference, so a name lookup loads about half of what it did. Text that restated what a command already prints is gone.
- 5dfaa50: The skill tells an agent where to look past the comment above a name

  `symbol` prints the comment above a declaration or, when there is none, the nearest README's passage if it names the name; a docs folder, an architecture chart, a decision record or a wiki is never read. The `variance-authority` skill now routes a question about why a name exists or what it connects to to a new reference, `written-about-a-name.md`. It has the agent search those documents for the declaring file's path and then each parent directory, stopping at the first chart or decision record or at the package root, then for the name and its specifier, then open any address the file names, ask a wiki outside the checkout only through a tool the session already has, and say which places it searched.
- 439b21b: The skill's MCP client config names `variance-authority-help` as its `command`, as the published workspace API page does, instead of a `node_modules/.bin` path.
- 59b4332: Present test evidence in one PR summary, with execution changes first and coverage inventories folded behind disclosures.

## 0.13.0

### Minor Changes

- ebbec80: A call the source leaves short is placed from what the case ran, and no test runner's config is read

  The journeys walk no longer reads Vite's or Vitest's `resolve.alias`. When an import resolves to no function, the walk places the call on the one function the case entered that a file of the checkout exports under the imported name. That is the default export for a default import, and the member for a call through a namespace import. When the import names a workspace package, the function must be exported from that package. An import of a Node builtin, or of a package a manifest declares and no workspace holds, is never placed this way. When several entered functions match, the call is reported as ambiguous, and the walk's other inferences still get a turn. An import that resolves to a function the case did not enter stays where it resolved. `variance index` counts both outcomes in its journeys line, and the orient legend names a recorded caller.

  `@variance-authority/sense` no longer exports `runnerAliases`, `runnerConfigs`, `runnerDigest`, `keptRunnerAliases`, `unlistedRunnerAliases`, or the types `RunnerAlias` and `RunnerAliases`. `NativeJourneysPrepared` loses the `aliased` and `runnerUnread` fields, and `prepareJourneys` on the native binding takes the Node builtin names as a new last argument.
- cbea135: Every base is main's record: `variance select`, `yarn test:since` and a runner of your own measure a change from the record your mainline's CI published, and the primary checkout's record is only the offline fallback.

  `variance share --suite <name>` reads one suite's execution record from its mainline, or with `--publish` publishes it to the line the run belongs to, taking the suite and the share from the root `variance.config.json`, so a repository with no visual project and no run report can share its unit suite's record. A `suite-v1/<suite>` entry carries the runs record beside the execution record.

  A mainline takes the entry only when the whole suite ran at the commit it names. `--collected <file>` names the test files your runner collects, one per line, repository-relative or absolute, as `vitest list --filesOnly` or `jest --listTests` prints them; without it the files git holds at that commit are counted, listed once from the top of the tree. A test standing on an entry at the publish commit counts as run there, and a commit git does not hold is named. A mainline publish that writes nothing exits 2; a branch line, or a run with no line, still exits 0.

  `suiteBase` answers which record a checkout measures from: its own, else the mainline's, else, where no mainline record was ever fetched on this machine, the primary checkout's, with `missed` saying why the mainline's was not read. `variance select` asks it, so a worktree that has run nothing selects from main's record and says `record of "<suite>": read from mainline <name>, published at <commit>`. A fetch is reused for ten minutes and a remote that did not answer is not asked again for ten minutes; past the window, an unanswered remote leaves the record fetched earlier as the base, and the reader names when it was fetched. `variance share --suite <name>` always asks. Each fetch runs the daily cache prune, which keeps the record the last fetch named. `layMainline` copies the mainline's record, its per-case index and its runs record into a fresh CI checkout's own layer; `mainlineRead`, `mainlineMissed` and `primaryRead` are exported beside them.
- 573afba: `variance ask stack --from <path>` lists every third-party package a path can use

  It takes no words. `variance ask stack`, and the `docs_stack` tool on the workspace API server, read the manifest that owns the path and list each package it declares or that the code under it imports: the version, the role (`runtime`, `dev` or `types-only`), how the manifest declares it, and how many times the code imports it, with the first import as `file:line`. Imported packages come first, then the ones declared and not imported, then the ones whose imports were not read. A declaration the resolver could not read is listed with the reason. A page is 40 rows unless `--limit` says otherwise, and `variance ask` takes `--offset <n>` to skip rows. Each page ends with how many rows remain and the `--offset` that asks for the next page. The answer reads only the dependency lexicon that `variance index` writes and opens no installed package. `dependencyStackNative` in `@variance-authority/sense` is the call it makes.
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
- 573afba: `variance review` follows a changed installed package to the files that import it

  When the change moves an installed package, the review lists each one with the chains of packages that lead from it to the files that import it, how many files depend on it, and how many test files run them: `` `pkg`: N files depend on it, and M test files run them. `` A package nothing here imports, directly or through another package, is named on one closing line. The block is printed in both the text and the markdown formats, and `--format json` gives it as `packages`.
- 573afba: `variance review --format markdown` names the changed functions no case ran

  The comment opens with up to five changed functions that no recorded case runs, and folds the rest: the places where no case ran, the cases that ran each changed function, and a Mermaid graph of the changed functions with an arrow from a test file only where its cases call into one. That graph replaces the diagram of test files and directories. When the record was taken before the change, the heading reads "What this change might do", and the cases listed are the ones that ran the changed lines as they stood then. In `--format json`, each changed region lists the test files and the cases that call it as `tests` and `called`, and `record` says which reading the review gives: `ran` or `before`. The text format is unchanged.

### Patch Changes

- 50fcb44: `variance coverage --format markdown` answers a change no suite loads in one sentence: which files changed since the base was recorded, and that no suite loads them. It prints this when every suite has a base recorded at one commit, no suite's count changed, and none of the changed files is a module, a test file or a harness file a suite loads. Otherwise it prints the whole report. The line about the source index now uses whole sentences, and the harness column is named for the test harness. `variance review` no longer lists a test file under "Not compared" when the case index holds no case of it, such as a browser suite whose every case is skipped on a machine with no browser. The text format is unchanged.
- af7e1b5: `variance journeys <shard>...` now writes `coverage.runs.json` beside the snapshot it lands. Before, it left the record describing the runs before the landing. The fold counts as one run at the shards' commit and follows the same rules as `landRun`. At a new commit, `standing` is carried forward from the record it replaces, and `over` names the commit the snapshot stood at. A test that record cannot place is listed in `standing` at that record's `over`, marked `assumed: true`, and carried there, so a later run's `over` no longer moves where `test:since` reads it from; `test:since` reads an assumed entry as an assumption and says so. A test that last ran at the commit a run lands at, and that the run did not observe, is listed there rather than left out. At the commit the record already names, the fold's test files are added to `files` and `over` is kept. `over` is written whatever the history between the two commits, without asking git, so a landing outside the checkout records the same thing as one inside it. `variance review` now asks git, where it runs, whether the runs' commit descends from `over`. When it does, the change is read from `over`. When it does not, as when the main line's shards land over a branch's runs, the review takes the path it takes for runs laid over nothing: the mainline record, or a refusal. When git cannot say, because the clone does not hold `over` or is shallow and its history between the two is cut, the review is refused, naming the commit to fetch. A record with no `commit` is asked about the checked-out commit. A record whose `over` is its own `commit`, which a first run at a snapshot already at that commit writes, starts there. A record whose commits are not full object names is refused. The review sets `GIT_NO_LAZY_FETCH`, so git 2.45 or later never fetches `over` from a partial clone's remote; older git ignores the variable, and a partial clone that lacks `over` fetches it from its promisor remote when asked. A snapshot at the run's commit beside a record of another commit is read as a landing that renamed its snapshot and not its record: the run names the commit the record names as `over`, and carries `standing` from that record, so landing again repairs the runs record. The same shape is left by a snapshot landed by an earlier `variance journeys`, which never updated the record, and by a snapshot restored without its runs record beside an older one: the first run at the snapshot's commit then starts at the commit that record names, and a review whose runs do not descend from it takes the path runs laid over nothing take. Outside a checkout, where neither names a commit, no start is written. A runs record the landing cannot read is written afresh, as `landRun` writes one, and the landing names it on stderr. The record is staged and renamed under the snapshot's lock, like the snapshot. A landing that fails leaves both unchanged. `@variance-authority/sense` exports `commitRunsAfter` and `writeCommitRuns`, the rules and the write `landRun` uses, and the `RecordedTests` type they read.
- b3c1bdf: `variance ask uses` and `ask symbol` answer for a name that no entry publishes but that another package imports by the path of its file, such as `addTax` from `@acme/lib/src/internal/math`. They no longer refuse it. Each import is listed with its file and line and marked as a deep import, past the entry the package declares, or as an import by path from a package that declares none. `symbol` also says where the name is declared and why nothing publishes it. A name that is exported without being published and that nothing imports is still refused, and the refusal names the file and line that export it.

  A workspace package with none of `exports`, `main`, `types` or `typings` is no longer skipped. `ask packages` and `ask entrypoint` list it by the files and names other packages import from it, each with the importer's file and line, and none of those imports are called deep. A `.js` `main` with no `types` and no `.d.ts` beside it opens at the `.ts` or `.tsx` source of the same stem, as TypeScript reads it.
- 59be40a: A pnpm workspace's packages open, and `reach` walks past a file the diff deletes

  A root manifest with no `workspaces` reads its members from `pnpm-workspace.yaml`, so `ask entrypoint --package @mui/material` answers on Material UI. The list is read as YAML and its entries as globs, so an entry starting with `!` excludes what it matches, a `**` glob reads every member under it, and a list written at its key's own indent, in flow style or under a byte-order mark reads the same as any other. A member two entries match is read once. A bare `.js` export opens by the `.d.ts` written beside it, and a published name followed through a JavaScript module reads that declaration. A workspace that publishes no package says so in a sentence, where it printed an empty list.

  `variance reach --since <ref>` takes the files the diff deletes out of the walk and names them on stderr. A diff that only deletes refuses, and the refusal names the deleted files.
- a91e761: A test run recorded over an edit keeps the text it ran over

  A run's line ranges count lines in the text on disk while the suite ran, and the commit the recording names holds a different text whenever the tree was dirty. Selection used to charge every region of such a module and ask for a recording over a clean tree, so the ordinary loop — edit, `yarn test`, then revert or commit — ran every test that ever entered each file it touched. On Zod that was 2 of 199 test files skipped where 197 could be.

  Landing a run now keeps the text of every recorded module git reports as changed, in the cache under `.texts/`, named by the digest the recording already holds. `variance select`, `variance covering` and `yarn test:since` read a change to such a module from the kept text to the text on disk. A module is still charged whole when its text was not kept: edited again while the suite ran, or the cache cleared since. The note then says so, and that the next run that loads the module records it again.
- db025cb: A worktree's first run, or its first landing, seeds a runs record beside the snapshot it copies from the primary checkout: a copy of the primary checkout's runs record, with no run of the worktree's in it. So after partial runs in the worktree, a test it never ran is read from where the primary checkout's record says it last ran, and is selected once a change reaches it. A test that record does not place is read from where its runs started and reported as assumed, in the worktree as in the primary checkout. When the primary checkout has no runs record, or one naming another commit than its snapshot, nothing is seeded. `variance review` in a worktree that has not run still asks for `--since`, and the worktree's first run at the primary checkout's commit starts its own change rather than counting as another run of the primary checkout's.
- 573afba: A git worktree that has not recorded reads the primary checkout's record

  In a worktree whose own cache layer holds no record, `variance select`, `covering`, `coverage`, `review`, `journeys` and `ask orient` read the record, and the case index beside it, from the primary checkout's layer. For a suite with `carry: share`, `select` says so: `record of "<suite>": read from the primary checkout, because this worktree has recorded none of its own; kept at <path>; the mainline's is read only when neither has one`. The first test run in the worktree copies the primary checkout's record, and the case index beside it, into the worktree's own layer and records on top of the copy, so the worktree's case index starts with the cases of the whole suite. The runs log is the worktree's own, because it says where this checkout's change starts, so `review` in a worktree that has not run asks for `--since <ref>` rather than starting where the primary checkout's runs did. `variance journeys`, given shard snapshots, merges them into the worktree's own layer, and the first such merge starts from the same copy.
- 2f75494: `review --since` compares only the test files a run before this commit recorded

  After a whole run into an empty cache and a selected run at the same commit, `review --since HEAD` reported every region the unselected files entered as gained: 231 on TanStack Query, 153 on Zod, where nothing moved. A run laid over no case index now names its files as having no base until a run at the commit runs them again, and `review` leaves them out of the comparison and lists them: "Not compared, no case of these was recorded before this commit's first run".
- 9d9c635: `variance select` no longer skips a test that a partial run left out when a file it entered changed after it last ran. It reads each test from the commit `coverage.runs.json` says it last ran at, reads the files changed since then whole for that test, compares the install at that exact commit, and prints a note for each such commit. When the runs record does not say where a test last ran, the note says which commit it was read from instead. A test file that is no longer on disk is left out of the reading and named in a note; a test git does not list, such as a generated or untracked one, is still read from where it last ran. An install that cannot be compared, because git cannot resolve the commit it is compared from, skips nothing. A patch handed in with `--diff` is read as the whole change, and a note says so when some test last ran before the journal's commit. `readCommitRuns` refuses a `coverage.runs.json` that is there and cannot be read, or is not a JSON object, with an error that names the file; `variance select` refuses it too, except under `--diff`, where it leaves out the note and says why. The lockfile in the working tree is read and parsed once per selection. `@variance-authority/sense/test-selection` exports this reading as `standsAt` and `readingFrom`, with `askPerStand`, `withoutFiles` and `wholeEntry`, and `yarn test:since` uses the same code, so both read a `standing` entry marked `assumed` as an assumption and say so. A runner's `landRun` and `variance journeys` write a `coverage.runs.json` they cannot read afresh and name it on stderr, through `heldCommitRuns`, which is exported with the `StandingEntry` type of a `standing` entry.
- 573afba: `variance journeys` lands each shard's case index with its snapshot

  `variance journeys`, given shard snapshots, merges them into the record this checkout reads, which is landing them. It now also merges the `<coverageFile>.cases.bin` beside each shard into the case index beside the landed snapshot, replacing the cases of every test file that shard ran to the end, and `covering`, `coverage` and `review` answer from the result. The landing prints `cases of N snapshots laid over <index>`. A shard that ran a test file to the end with no case index beside it removes the index, and the landing says why. When another process holds the record's lock, nothing is written and `journeys` exits non-zero with `nothing landed at <path>: another process is holding <file>.lock. Land again once that run ends.`

  `@variance-authority/sense/test-selection` exports `landCaseIndexes` and `withIndexLock`, the two a landing of your own needs to write the snapshot and its case index under one lock. The Storybook and Playwright recorders merge a run's cases into the case index rather than replacing it. When another process holds the case index lock, they keep the snapshot they wrote and print `variance-authority recorded this run's files, but not its cases: …`. Every reader opens the case index beside the snapshot it reads.
- 573afba: `variance review` compares only the test files a run at this commit wrote to the case index, and its markdown fits in one GitHub comment

  A test file is compared against the base only when the last run to write the case index wrote its cases at this commit. A test file the runs at this commit ran, and the case index holds a case of, but whose cases that last run did not write, is not compared, and the review lists it: `Not compared, no case index was written at this commit for: …`. When that last run was at another commit, no file is compared and every such file is listed. A test file the case index holds no case of is not listed, because there is nothing to compare: for example, a browser suite whose every case is skipped on a machine with no browser. In `--format json` those files are `motion.unwritten`, and `motion.lastRunUnread` names the file of the last run when it cannot be read, in which case nothing is compared. The markdown lists 40 moved regions and 40 test files, and says how many more `--format json` lists. A comment longer than GitHub's 65,536 characters is cut with every open fold and code fence closed, and a line saying how many characters are not shown. `variance comment` closes folds and fences the same way.

## 0.12.0

### Minor Changes

- 509e699: `variance coverage` lists the files no suite recorded. The source index now stores each JavaScript and TypeScript file's bytes, lines of code and the regions the instrument would cut from it, so the report adds a `source:` block: how many product files are in scope, which of them no suite recorded, by directory, and a second ratio over every region in that source. The files the test harness loads, which are what the preconditions every test declares reach through their imports, are listed apart as before reach, counted within the scope's own entry points, and counted as run in that ratio, which says what share of the run they are. Without `--from`, the source is what every declared directory's entry points reach, and each directory gets a row of its own. `--packages` gives every workspace the root `package.json` names a row, counted over its own files and over everything they import. `--from <dir>` measures one part of a monorepo apart: what the directory's entry points reach along its imports, with shared packages it imports included. Entry points are declared in the root `variance.config.json` under `entrypoints`, for example `{ "packages/apps/next": ["app/**"] }`; a directory with none declared starts from every file under it. `sourceScope`, `fileSizes` and `matchesGlob` in `@variance-authority/sense`, and `parseEntrypoints`, `declaredEntrypoints` and `sharedPreconditions` in `@variance-authority/sense/test-selection`, are what it reads. The source index format moves to version 14, so an existing index is rebuilt once.
- 4bea04c: A region an edit beside it renumbered, such as the second of two callbacks after the first was deleted, is no longer read as one region lost and another gained. Siblings of the same name are paired by their cases first, and `caseMotion` returns the ones it paired this way as `renumbered`, which the motion text counts on a line of its own. Each test file's line now names the functions it entered and left, grouped by file, instead of a count of regions. `variance review --format markdown` draws the same motion as a Mermaid diagram, from test files to directories, above the folded text. `variance review --from-run <run id or URL>` downloads the `variance-review` artifact with `gh run download` and prints the review the run made.
- 63751d2: `variance ask orient --files` names the calls into and out of each file

  `variance index` now walks each case of the latest recording over the static call graph and writes the result beside the source index. `orient --files <path>[:<line>]` reads it: for each file, the functions the most cases ran, the functions in other files that call into it and those it calls, each with its case count and how the call is known, and the package flows those cases take through the file. With a line, the calls narrow to the function holding it, and a line written after the recording says so. When the recording or the index changed after the walk, the answer says `not prepared` and why, and never answers from an older walk. The walk resolves an import the way the test runner did, through each Vite or Vitest config's `resolve.alias`.

### Patch Changes

- 7b9e936: `variance coverage --format markdown` leads with the share of loaded regions that ran, with an arrow and the change in points when there is a base. The table of what the regions the suites loaded ran has a share column and a mark per row (🟢 run, 🟡 one kind alone, ⚪ only at load, 🔴 no suite). The source line states its share first; the files no suite recorded, by directory, and the test files whose regions changed most are folded under summaries that count them. A suite with no base is printed as a note. The text format is unchanged.
- c15251a: `variance review --format markdown` leads with what the table adds up to, as a GitHub alert: a warning when changed regions have no case that covers them, a note when some are covered only from further away, a tip when every one is covered by a test that imports its file. The changed-regions table marks each row (🟢 near, 🟡 far, 🟠 unplaced, ⚪ loaded, 🔴 no case). A line says how many of the suite's test files ran at this commit and names `variance select --since <ref>`, which lists the files a change reaches. The edits, the cases, the files not in the record, the cases changed against the base and each changed file are folded under summaries that count them. The text format is unchanged.

## 0.11.0

### Minor Changes

- c2c4a55: `variance coverage` counts how much of the code your suites load each declared suite runs, from the case index each suite already records: one share per suite, all over the same total, how many regions more than one kind of suite runs, and how many only one kind runs. With a base, which is each suite's mainline record in the share, or `--suite <name> --against <record>`, it prints each count at the base and now, and the regions gained, lost, written and deleted that add up to the change. `--format markdown` prints a table for a job summary. It exits `0` whatever the numbers are. `countCoverage` and `coverageChange` in `@variance-authority/sense/test-selection` are the counts it prints.
- 7556a03: The cache is inside the checkout. Without `cacheRoot` in `variance.config.json`, it is `node_modules/.cache/variance-authority` at the repository root, so a coding agent whose sandbox allows writes only in the working tree records and reads the same cache as your terminal and CI. `XDG_CACHE_HOME` is no longer read; `VARIANCE_AUTHORITY_CACHE`, an absolute path, names the cache directory for a harness that keeps its runs apart. A recording under `~/.cache/variance-authority` is not read, so the first `yarn test` after upgrading records again. `variance index` also publishes the value `variance ask` answers from, so `ask search` answers in a fresh checkout, and prints a `questions:` line saying where it is or why it could not be written. [The cache](https://variance-authority.dev/docs/cache) page describes the order.

  `readWorkspace` in `@variance-authority/help` takes `packs`, whether the scan reads bytes from Git's object store, and `saveIndex`, whether publishing also writes the scan's records back to the source index; `variance index` turns it off, because it has just published that index itself.

### Patch Changes

- 2418e90: Instrumented code, worker journals and module records name every module by its repository-relative path, and the cache no longer keeps `names.bin`. Every record file already stores its paths in its own sorted table, so a `coverage.bin` or `journeys.bin` reads the same on any machine and needs no table from the one that wrote it. A Jest run no longer transforms a file a second time after its first recorded run, because the module's id is no longer part of the transform's cache key. The first run after upgrading transforms every file once, as Jest's cache key changes.

  A worker journal whose module row carries a number, and a module record filed under one, are no longer read: nothing writes either. The native addon is now installed by renaming a copy over the old one, because macOS kills a process that loads a `.node` file rewritten in place.
- 56282b1: `variance index` exits `2` with `source index not written: <reason>, at <path>` when the file system refuses the index, instead of reporting it built. `updateSourceIndex` returns the refusal as `refused`; a scan anywhere else still treats an unwritable cache as a cold next run. A `variance ask` question no longer narrows the source index it reads: a workspace whose path runs through a link, such as a checkout under macOS's `/var`, is scanned whole, and a scan of only some of a repository's directories publishes its answer without writing over the index of the whole. Before, either one could leave `variance select` unable to trace a lockfile bump to the tests it reaches.

## 0.10.0

### Minor Changes

- 86e9f94: `variance select` and `variance review` read the record your mainline published when the root config gives the suite to the share with `"carry": "share"` and your checkout has no base of its own: `select` when the suite has no recording here, and `review` when the runs here were laid over no recording and no `--since` names a start. The record is kept under `<cache>/share/read/<suite>/<commit>/`, never where the suite records. `select` says on stderr which record it read, and its `--format json` journal adds `from`, `mainline` and `distance`. `review` starts at the commit the mainline published at and compares cases with that record's; for a record published past the merge base it starts at the merge base, names both commits, and leaves the record's cases out. Its `base` is `mainline`, with a `mainline` field naming the line, suite, commit, distance and kept path. When the mainline's record cannot be read — a share section that does not parse, a share that refused or could not be reached, a record that cannot be kept, or one that does not read, names no commit, or was recorded at a commit other than the one it was published at — a note says so and what the share answered, `select` skips nothing, and `review` is refused with the same note. A per-case index that does not read is named and left out. The record a branch published to its `branch/<name>` line is never read. `@variance-authority/sense/test-selection` exports `rootConfig`.
- 947337c: A test-selection recording keeps each test file's and each test case's duration as its runner reported it

  The coverage file gains a `tests.duration` column: the whole milliseconds Vitest, Jest or Rstest reported for the file, or the `duration` you pass to `startRecording().finish()`. The case index gains the same column for each case: Vitest's task result, Jest's assertion result, Rstest's test result, or the `duration` of a case in the `cases` you pass to `finish()`. A file or case the runner reported nothing for has no duration, never zero, and recordings written before this open with every duration absent.

  `variance ask slowest-tests` (`docs_slowest_tests`) lists the files, then the cases, the latest recorded run spent longest in. `--from <path>[,...]` keeps the tests declared under those paths, `--to <path>[,...]` keeps the tests the recording says entered code in them, and the two combine; counts are within that scope, a `to` path the recording has no row for is named as unrecorded, and a path in neither the recording nor the checkout is refused with the nearest recorded path. `recordedDurations` and `recordedPaths` in `@variance-authority/sense` are the reading behind it. `didYouMean` and `nearest` move to `@variance-authority/mcp/tools`, so both binaries suggest a name the same way.
- 486caa3: Declare the test suites your repository runs, each with its kind, under `suites` in the root `variance.config.json`: `{ "suites": { "unit": { "kind": "unit" }, "stories": { "kind": "visual" } } }`. The kind is one of `unit`, `integration`, `e2e` and `visual`. Each declared suite records on its own, under `suites/<name>/` in the cache, with its case index and runs log beside it, so a run of one suite never replaces what another recorded. A worktree seeds each suite from the same suite in the primary checkout.

  Every recording integration takes a `suite` option: the Vitest, Jest and Rstest seams, `startRecording`, `recordExecution`, the Playwright reporter and `varianceExecution`, and the Storybook collector's `tests`. Once `suites` is declared, a run that names no suite, names one the file does not declare, or names both a suite and a `coverageFile` stops before it starts. A repository that declares no suites keeps its one record. `testCoverageFile` and `readableTestCoverage` take `{ suite, cacheRoot }` as their second argument, where they took a bare `cacheRoot` string, and `declaredSuites`, `parseSuites`, `recordFileFor`, `SUITE_KINDS` and `SuitesError` are exported from `@variance-authority/sense/test-selection`. The CLI refuses `suites` in a config file below the repository root.
- 6088ea6: `variance carry restore` and `variance carry save` print what a CI host moves between jobs: the path, the cache key and the restore keys of every artifact whose `carry` is `actions-cache`, plus the report, images and review directory to upload. `--format github` writes them as step outputs, so a workflow passes them to `actions/cache` and names no path the config already names. Only a push to a mainline saves a recording. On any other run, and when no mainline can be found, `carry save` prints no key for it and says why.
- 79173c4: `variance covering` asks every suite the root `variance.config.json` declares, and answers under each suite's name and kind: a suite that never loaded the file is refused as `unloaded`, and one with no recording as `unrecorded`. `--suite <name>` asks one record alone.
- 8aedf2f: `variance select`, `variance run --since` and `variance journeys` take `--suite <name>`. Once the root `variance.config.json` declares suites, each of these commands reads one suite's record: the one `--suite` names, or the only one declared. With more than one suite declared and no `--suite`, the command stops and lists the suites. Passing `--suite` together with `--execution` or `--into` is refused, because both name the record.
- 25297df: `variance ask orient` takes the files you already have, and searches no text

  `orient --files <path>[,...]` (`files` on `docs_orient`) answers each file in the order you gave it: its package, or that the source index does not hold it, then what those packages take from other packages and what other packages take from them, and the recorded cases that ran each file. `--query` is gone: finding a file is what `search`, `symbol` and `grep` are for, and a call without files names them. Nothing in the answer reads a file's text, so it no longer runs `git grep` over every tracked file once per word.
- 6e5d53a: A file-backed baseline store files each baseline under a directory named for the renderer identity that painted it: a digest of the renderer, engine, platform, scale and fonts. That directory is now named `v1-<hex>`. It was named with the digest as written, `v1:<hex>`. NTFS refuses a colon in a file name, so a baseline root that still holds a `v1:` directory cannot be checked out on Windows, and `actions/upload-artifact` refuses to upload it. The render cache, which is in your cache directory unless `cacheRoot` says otherwise, now uses `v1-` for its identity directories and for each entry's file name.

  A store treats `v1:<hex>` and `v1-<hex>` as the same identity and reads both. When `v1-<hex>` has no baseline for a subject, the store looks in `v1:<hex>`. A baseline under another machine's identity, in either spelling, still makes the subject `incomparable`.

  `variance accept` writes each subject it accepts under `v1-<hex>` and deletes that subject's copy under `v1:<hex>`. It does not touch a subject whose pixels did not change, so a baseline that never changes stays under the old name, and the root stays unreadable on Windows until you move it. For each `v1:` directory, `variance doctor` prints how many baselines it holds and the `v1-` directory to move them into. Move the files with `git mv`. Render-cache entries under the old names are never read again, and the sweep every run applies to the cache deletes them.

  `@variance-authority/core/format` exports `digestFileName`, which spells a digest as a path segment, and `digestOfFileName`, which reads a digest back from either spelling.
- 700f1de: `variance review --suite <name>` reads the record of the suite you name. Without it, `review` reads the only suite the root `variance.config.json` declares, and refuses when several are declared, the same rule `select` and `run --since` follow.
- 7b431e0: `variance review` says what a change did, after the suite ran it: how each changed module was edited, the changed regions no case covered and those only tests further than one import away covered, the cases added and removed, the changed files the tests declare as preconditions, and the installed packages the lockfile changed. It prints `text`, `markdown` or `json`, and `--out <dir>` also writes `review.json` and `review.md`. The markdown starts with a hidden marker line, so a pipeline edits its own pull request comment instead of posting another.

  Every run of the suite now writes `coverage.runs.json` beside the recording: the commit it ran at, the commit the recording stood at before the runs at that commit, and the test files they ran. A retry or a second shard at the same commit keeps that starting point. `variance review` with no `--since` starts there. `commitRunsFile`, `readCommitRuns` and `landRun` read and write it from `@variance-authority/sense/test-selection`, and `testsGovernedBy`, which names the test files that declare a given file as a precondition, is exported beside them.
- 6b4a6b8: A pull-request comment now groups subjects that have no baseline under one reason instead of listing each subject as its own cause. The reason for `new` and `incomparable` no longer repeats the subject id, which every line already shows: `no baseline under this renderer; nothing to compare against`.

  `variance report --format html --embed-images` writes the report as one file with its images inside it, so it opens anywhere, including on a phone. On GitHub Actions, upload it with `actions/upload-artifact@v7` and `archive: false`, and the artifact link opens the page instead of downloading a zip.

  `variance comment --to-accept <text>` tells the reviewer how to accept in your repository. When `--run-url` is given, the comment links the report and no longer prints the `variance report --subject <id>` command, which needs the report on disk. The GitHub action takes `to-accept` and `report-page` inputs. `report-page` writes, uploads and links that page.

  The comment now fits a phone's first screen: the count, the leading cause and its file, the report link and how to accept, then any font warning as an alert. The causes, the collateral count, what was skipped and what painted the images sit under one `<details>` fold.

  In the HTML report, each subject's commands (`accept`, `again`, `alone`, `report --subject`) sit folded under **Commands for a checkout**, each with a line saying what it does. The mark on a subject whose inspection found nothing reads `no defects found`. On a narrow screen the header scrolls away instead of staying pinned.

  On a phone, the HTML report shows each subject with its reason and images, and nothing else. The grouped changes, region tables, commands, composition, history, settled subjects, what was not observed and coverage stay on wider screens. A line at the top names the ones this report holds, so you know there is more.

  `variance comment --image-root <url>` shows the leading cause's before and after on the comment's first screen, and each further cause's pair in the fold. The address is where you published the report's directory. The GitHub action takes an `image-ref` input that pushes those images to a ref outside `refs/heads/`, as one commit, and links them by that commit.
- 3d15479: A Storybook run's recording times each story with the time the run spent on it

  The run hands its collector the time it spent on each subject, from the first collection to the decision, as the collector closes — `close(costs)`, where `costs` maps a subject id to whole milliseconds. The Storybook collector records that figure as each story's duration, on the story's row and on its case, so `variance ask slowest-tests` ranks stories by the same time `variance ask costs` reports and the next run shards on. A story read more than once is timed once, and a story the run did not time has no duration.
- e6d586a: Runs at one commit add to `cases.before.bin` instead of replacing it, so a suite split over several invocations keeps the replaced cases of every file it ran. `cases.last.json` names the commit those cases were recorded at under `before`, and drops it once a run at the same commit runs a file again, because that file's replaced cases are then the commit's own. Its `files` lists every test file the runs at the commit announced.

  `variance review` compares with those cases and leaves out, and names, what the base's branch changed after their commit. `--against` is no longer needed in a pipeline, and no copy of the case index is either. `variance covering --cases last` names that commit too.

### Patch Changes

- 5c970a8: `variance share --publish` publishes a suite's record only under the commit the record names, because its regions are line numbers in that commit's text. A record made at another commit, one that names no commit, and one that does not read are left out, and the publish names each with the reason: `left out suite-v1/unit: its record at <path> was recorded at <commit>, not at <commit>.` The rest of the run is still published.
- 6b3642c: `share.token` is read from its environment variable when a share command reads it, not when the config loads. A job without that variable still loads the config and runs, and `variance share`, `variance ask` and `variance serve` report the share as unconfigured, naming the field and the variable. When no mainline is known and a run's branch was written to its own line for that reason, `variance share --publish` says so and names the answers that were missing; a pull request's line is its head branch either way, and it says nothing of the mainline. When it writes the report, it also says how many images the report names that this machine could not read, and names the first. `createDirectoryLineCell` answers an entry or image path that resolves outside its root as `refused`, from `store` and from `blob`, and the detail names the path.
- 46bc11b: An import into a `build/` directory Git tracks lands on the file it names. The scan already read a tracked `build/` as source, but it declined any resolved target under a directory named `build`, so an import such as `./build/build` in Docusaurus's `src/commands/cli.ts` kept its specifier under `unresolved`, and an edit to that command reached nothing that imports it. A tracked `build/` file is now a target like any other, whichever way the scan reads the tree. An import of one that your change adds or removes lands on the same file, so selection walks from it when it asks the `sideEffects` field what loading it does. A `build/` your `.gitignore` covers stays declined, a scan with `digests: false` declines every `build/` because it does not ask Git, and `dist/` and the other output directories stay declined whatever Git tracks. Stored records are read again once, because records change where they point.
- c9852fa: A tribunal serves the share under `/share/`, so an `http` share whose `endpoint` is `<deployment>/share` stores its lines there. The ingest token reads and writes it. The new optional share token (`shareToken`, `SHARE_TOKEN` on Cloudflare, `VARIANCE_TRIBUNAL_SHARE_TOKEN` for the Node executable) only reads it. Every other route answers it with 403, except `GET /version`, which answers every token. The review token is refused under `/share/`. A manifest is replaced only on the version it was read at, so two writers publishing to one line keep both sets of entries. A manifest write with neither `If-Match` nor `If-None-Match` answers 428. `createTribunalRoutes` exports `PUT`, and `authorize` may return `'share'` when `tokens.share` is set. `R2Like.put` takes R2's `onlyIf` and returns the written object's `httpEtag`. The API version is 3. The note `push` prints about an older deployment names every capability it lacks, and names the share only when `PushOptions.share` is an `http` share under the deployment's endpoint, so a push to a deployment at API 2 whose share is elsewhere prints no note.
- fd1f3fc: An import that resolves into a workspace package's built output is read as the source file it is emitted from, taken from the `outDir` and `rootDir` the package's `tsconfig` names. A workspace whose manifests export only `./dist/index.js` now has file edges between its packages, so `variance reach` walks from a changed source file into the packages that import it, and the answer is the same whether or not the packages were built. Output whose source was deleted is not a target. A config that sets `noEmit` is skipped, so a package that type-checks with `tsconfig.json` and builds with `tsconfig.build.json` is read through the second. When two configs write into one `outDir`, the first whose `rootDir` holds the source answers. A config that sets `emitDeclarationOnly` maps only declarations, so code a bundler writes beside them is read as it is. A package under `node_modules` is never read this way. A `sideEffects` pattern that names built output, such as `./dist/register.js`, matches the source it is built from. Stored records are read again once, because the rule is part of their key.
- 6a62a0c: `variance carry` names where the baseline store sits on disk: `baselines-root` under `--format github`, and a `baselines:` line in text. A host step that commits what an accept wrote stages that directory, whichever carrier moves it. A `remote` store prints none, because the checkout does not hold it.

## 0.9.0

### Minor Changes

- fce1fd6: `variance covering --format refs` numbers each case once and names every range's cases by number

  The table at the end lists each test file once with its cases under it, and a
  range reads `1-5 walked: 1,3-11,2*`, where `*` marks a case that was inside only
  while the module evaluated. The text answer names each test file once, prints
  a case's id only when it is not the file and the name, and a range walked by
  cases already listed points at the range that listed them.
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
- b48283a: `variance covering` names a line's test files with their share, and `--hops` orders them nearest first

  A line or function answer carries `files`: each test file once, with how many of
  its cases went through the line out of how many it declares. `--hops` adds each
  file's import hops and sorts the files by them, so an editor can list thousands
  of cases as a few hundred files, the nearest on top.
- 9b0c94d: `variance covering --cases last|<test file>` answers from the chosen cases instead of the whole suite

  `last` is the run that wrote the case index last. A test file is every case the
  index holds for it. The answer starts by saying which cases it was read from,
  and `--format json` names them under `scope`. `caseLayerFiles` in `@variance-authority/sense/test-selection` names
  the files beside the index that record the last run and what that run replaced.
- 2958674: `variance reach` and `variance run --since` walk from the exports a JavaScript or TypeScript edit changed, not from the whole file. A file that imports only exports the edit left as they were is not reached, and a barrel passes each changed export on under the name it republishes it as. Stderr names the changed exports of each file, and `variance reach --format json` lists them under `exports`. A namespace import, a `require`, a dynamic `import()` and an import that binds nothing are still walked whole. `affectedBy` in `@variance-authority/core/relate` takes `moved`, the exports each seed changed, and `relationsOfFiles` takes `uses`, the names each import binds; `readPublishedSources` in `@variance-authority/sense` returns that lookup, read from the parses the index already stores.
- 665b527: `variance reach --whole-files` walks from every changed file whole without reading the edit, which is the list a file-by-file import graph gives. It is never shorter than the default list, so running both shows what the reading left out. Its JSON has no `quiet` and no `exports`, because no edit was read.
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

### Patch Changes

- f7e5b66: `variance select --execution` reads each changed module from both of its texts before charging its lines, as a selection from the snapshot already does. A comment added above a function sits between two declarations, in the region the module ran as it loaded, and it was charged to every file that imports the module: one comment in a widely imported file selected thousands of test files where the runtime change beside it selected six. The old text is the blob the patch names. A change that proves to run nothing now charges nothing, and one that leaves what the module does as it loads charges only the functions its lines fall in. A patch without `index` lines is charged by its lines, as before, and `select` prints each file's reading.
- aa57273: `ask uses` finds a name your code reads off `import()` or `import * as`. It used to answer that nothing imported `narrowByJourneys` when `select-command.ts` read it as `selection.narrowByJourneys` after `const selection = await import(…)`. Such a site now names the line that loads the module, and an `import()` site says the module loads when that call runs, not when the file loads.

  The parse carries these reads as `members`, apart from each request's `bindings`, so test selection reads exactly what it read before. The source index moves to version 12 and the help snapshot to version 3, and each is rebuilt on the first question after the upgrade.
- 1c5f88c: `variance covering --format json` names an unrecorded project as `{"refused":"unrecorded"}` on stdout

  A project no run recorded is refused with exit 2 as before, and the sentence
  still goes to stderr. An editor asking on every edit reads the kind, stops
  asking in that project, and asks again when the window comes back to the front.
- 47e6664: What the CLI, the MCP tools, the servers and the GitHub action print is shorter. An explanation that repeated on every row now prints once, as a header or on the first line that needs it. The reasoning behind an answer stays in the source and is no longer printed. The source snapshot footer is one line, `Snapshot <time>.`

  A changed file in a language the verdict does not read, such as Rust or Python, now reads as `unread (not a JavaScript or TypeScript module)` instead of as a file that does not parse. It is charged the same way.
- 990ac1a: The agent skills name the commands that ship

  The test-selection skill no longer says there is no command line: it routes
  to `variance select`, `reach`, `index` and `covering`. The CLI skill lists
  every command that reads no config, and covers `covering --hops`, `--cases`,
  the per-file rows, `gained` motion and the `unrecorded` refusal. The workspace
  skill names `variance ask` as the same six questions.
- b1ee579: The `variance-authority` skill's description is one line that names the CLI, so an agent opens the skill whenever it is about to run `variance`. The documentation gives the lines to put in `AGENTS.md`, which an agent reads every session, to send it to `variance ask` before it searches the code, and the link Claude Code needs in `.claude/skills`, which it reads instead of `.agents/skills`.
- 743385a: A file resolves under the `customConditions` of the `tsconfig` that governs it, added to `source`, `import`, `require` and `default`. A workspace whose packages export source under a condition of their own, such as `"@tanstack/custom-condition": "./src/index.ts"` beside an `import` that names built output the checkout does not hold, now has edges into that source, so `variance reach` walks from a changed package into the packages that import it. `extends` is followed the way TypeScript follows it: a config that sets the option replaces what it inherits, and `null` or `[]` clears it. A named `tsconfig` supplies its own conditions, and `conditionNames` you pass stay the whole set. Stored records are read again once, because the conditions a record was resolved under are part of its key.

## 0.8.1

### Patch Changes

- 96a50bf: `variance run --since` and `variance select` print one line per changed file saying how it was read, or why it was not, and name each test that loaded it through an import the file graph does not list; `variance select --format json` gives the same readings as `readings`, and `@variance-authority/sense/test-selection` exports the formatter as `readingLines`.

## 0.8.0

### Minor Changes

- e4ee0da: The repository names its cache. Set `cacheRoot` in the `variance.config.json` at the repository root, for example `".variance/cache"`, and every command, every test runner integration and every function that takes a `cacheRoot` option uses that directory. The path resolves against the repository root. Without the key the cache is `$XDG_CACHE_HOME/variance-authority`, or `~/.cache/variance-authority`, as before, so an existing recording stays where it is. The key is read before the environment, so a sandboxed agent that sets `XDG_CACHE_HOME` to a temporary directory no longer splits the recording away from your own runs. [The cache](https://variance-authority.dev/docs/cache) page describes the location, what is in it, worktrees and CI.

  `@variance-authority/sense` exports `cacheRootFor(root)`, which returns that answer, and `CACHE_CONFIG`. `defaultCacheRoot` is removed; call `cacheRootFor(root)`. A `cacheRoot` option now names the variance-authority directory itself, and `test-selection/` is created under it. `testCoverageFile`, `seedTestCoverage`, `readableTestCoverage`, `moduleNamesFile`, `openModuleNames`, `recordStore`, `recordStores` and `repositoryLayers` take an optional `cacheRoot`. An empty or relative `XDG_CACHE_HOME` is ignored rather than resolved against the working directory. A root `variance.config.json` that is not JSON, or whose `cacheRoot` is not a non-empty string, is an error.

  `@variance-authority/cli` accepts `cacheRoot` in the config and in the schema, and refuses it in a `variance.config.json` below the repository root. `variance run`'s render cache and suite indexes are under it. `renderCacheRoot` and `suiteIndexPath` take the config.

### Patch Changes

- 4250eda: Every run records which case entered each region. The `cases` option is removed
  from `withTestSelection` for Vitest, Jest and Rstest, from the Playwright
  recorder and reporter, and from the Storybook recorder: each writes
  `<coverage file>.cases.bin` beside the file-level snapshot, or `executionFile`
  when you name one. A test file that runs in a page is still recorded per file,
  and says so.

  Without `continuations: true`, a file whose cases overlap no longer fails the
  run. It is recorded as a whole, so a change it reaches runs every case in it, and
  the run names the two cases that were open at once.
- 5ecdc81: Selection asks the repository's `package.json` files for `sideEffects`, so a
  module a package declares is charged to every test that loads it or an importer
  of it.

## 0.7.0

### Minor Changes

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

### Patch Changes

- 3dc39cc: A mock no longer disowns what a case crossed. The runner installs a mock before the file's first case, so every crossing recorded inside a case or a hook ran the real module and selects that case, even in a module its file mocks. A mock still cuts what ran only while the module was evaluated, which is how a runner shapes an automock.
- 46f513e: A changed `package.json` is set aside only when the install comparison reads all of its change. A diff that moves `exports`, `imports`, `main`, `module`, `browser`, `type`, `sideEffects`, `name` or any field outside the dependency and publishing fields selected nothing and printed that the diff changed only manifests, while every importer of that package now loaded a different file. Each changed manifest is now read at both revisions, and one that moved a field the lockfile does not hold makes its package a changed directory: the walk reaches every importer, and a journal read charges every file of the package whole. `manifestMoved` in `@variance-authority/sense/lock` owns which fields the install speaks for.
- a006512: `run --since` observes a subject the recording saw enter the change

  A subject could be skipped by what its baseline names and the imports the file
  graph could read, even when the execution record showed that it entered the
  changed lines. That happened in two cases: the chain to the change ran through
  an import the scan could not read, or the baseline did not record the component,
  which is always true of a server component. The recording was consulted only
  about the subjects that survived the first check, so it could not keep this one.

  A subject that the recording saw enter the changed lines is now observed,
  whatever its baseline names, and the run names every subject it kept this way.
  The recording still rules out only subjects that passed the first check.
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
- 03984ae: A file whose imports could not all be read no longer widens selection

  A `require(name)` or `import('./' + name)` has no written target. The walk uses
  the edges that were read in such a file, and the recorded run answers the one
  that was not: the module loads under the test however it was named.
  `affectedBy` seeds only the changed files, the closure digest does not mark such
  a file volatile, and it does not void a deviation baseline.

  Removed, not kept as aliases: `Affected.opaque`, `Hole`, `ReachReport.opaque`,
  `ReachHole` and `ReachedComponent.throughUnread`.

### Patch Changes

- 8adc864: `variance covering --since` resolves a symlinked `--root`

  `variance covering --since` resolves a symlinked `--root` before making paths
  relative to it, so changed paths no longer print as `../../private/var/...`.
- 8adc864: `--no-git` reads source from disk, and a scan no longer makes Git fetch in a partial clone

  `variance select` and `variance reach` take `--no-git`: source is read from the
  disk rather than from Git's object store, and Git still supplies the diff. The
  scan walks directories instead of Git's list of tracked files, and cached parse
  results, which are keyed by Git object names, are not reused.

  Without the flag, a file whose object is missing from the local Git store is
  read from the disk. Before, in a partial clone, reading it made Git fetch the
  object from the remote.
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
- 8f65bcf: `variance select` and `variance covering --since` build the file graph, so a change inside a module a test mocked, or behind that mock, no longer selects that test.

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

### Patch Changes

- Finalize and stitch journey artifacts through `variance journeys`

  `variance journeys finalize <journey-file>` seals a Jest run after Jest exits,
  and `variance journeys stitch <shard-file>... --into <journey-file>` assembles
  downloaded CI shards. Both commands work without `variance.config.json`. Sense
  no longer publishes a second executable for these operations.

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

## 0.3.0

### Minor Changes

- fc59417: Both halves must name the same test, and the same root

  `variance distill` joins two recordings that were made by different tools, and it
  joins them on exact equality. Two independent mismatches made that join fail, and
  neither of them said so.

  **The test id.** Sense keys a case by its coordinate — `<project-relative file> >
  <describe path and name>` — because a name is the coordinate. Eyes takes whatever
  id you hand it, and its collision error recommended the runner's own positional
  task id, which is the opposite: unique within a run, and moved the moment a case
  is inserted above it. Follow both pages and the third reading is unreachable, and
  the refusal named only the id you asked for — never the ids it held — so there was
  nothing in the output to compare. The refusal now prints the recorded count and up
  to five real ids beside it, and states the contract. The collision error asks for
  an id stable across runs and unique within one, and names where the journal will
  be joined.

  **The root.** Eyes records source provenance as absolute paths; sense records
  project-relative module files. Compared directly, nothing matched, and *the file
  that was addressed* therefore appeared in *the files with no addressed target* —
  the distillation opportunity list degenerated to every file the test entered,
  confidently and silently.

  `distill` takes an optional `root` (`--root` on the CLI, defaulting to the working
  directory) and reconciles the two shapes against it. Where it cannot, it withholds
  the list rather than printing a wrong one: if no addressed file matches any entered
  module under the given root, the two sides are rooted differently, and the output
  says so and offers nothing. Suffix matching was considered and rejected — it picks
  a winner among plausible matches and hides that it was choosing.

  A withheld list is the reading working. An opportunity list built on a root that
  does not reconcile is not a weaker answer than none; it is an answer that names
  every file you have.
- fc59417: `accept` refuses without a run, and `--help` tells you what each exit code means

  Two ways the CLI left you to guess.

  **`variance accept` before any run crashed.** There was no report to promote from,
  and the failure surfaced as an uncaught exception — a stack trace, from a
  situation that is ordinary the first time anyone uses the tool. It now exits `2`
  and names the path it looked for, the config key that decides that path, and the
  one dead end worth calling out: a `playwright-test` project records through the
  runner and has no report here to accept.

  **`variance <command> --help` printed the global usage.** The per-command block
  existed and the flag was rejected before anything could reach it. Each command now
  answers with its own synopsis and flags, and with the exit codes *that command*
  can actually return. Only `run`, `report` and `adjudicate` can exit `1`, because
  only those three reach the review path; every other command exits `0` or `2`, and
  saying so uniformly would have been wrong for twelve of the fifteen.

  The three codes keep their meanings: `0` nothing needs review, `1` the run
  happened and found something a person must decide, `2` the run did not happen as
  configured.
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

- f42e141: `select --format vitest` names each file's place on disk

  A Vitest project matches an exclude pattern against its own directory, not
  against the root the record counts from. The exclusions were printed relative to
  that root, so in any workspace of more than one project they matched nothing:
  the command answered, the runner accepted the arguments, and the whole suite ran
  anyway. Nothing failed, which is the worst shape for this to take — a selector
  that is silently ignored looks exactly like a selector with nothing to say.

  `--format vitest` now resolves each path against the root it was recorded from,
  so the argument means the same thing from wherever the runner is invoked. The
  other formats are unchanged: `plain` and `json` are answers for you to read or
  parse, and they stay in the record's own coordinates.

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
- f4b328b: Mainline's evaluation can travel, so the next machine does not derive it again

  A suite index is bytes addressed by the commit they were written at, which is
  exactly the shape a cache already wants. What was missing was anywhere to put
  them: every checkout that wanted to know what `main` looked like had to run
  `main`, and in CI that is the whole suite, twice, on every pull request.

  `@variance-authority/core/share` is the transport, and it has two backends
  because there are two. A **directory** is what `actions/cache`, `aws s3 sync`, a
  network mount and a laptop all are once the bytes are on disk; an **HTTP
  endpoint** is what a bucket, a presigned URL and a tribunal deployment all are.
  `createDirectoryShare` in `@variance-authority/store/share` is the filesystem
  half, kept out of `core` because `core` takes no platform.

  A share never fails a run. `get` answers `null` and `put` resolves, whatever the
  network did — a share that is down, misconfigured or empty is indistinguishable
  from a cold one, and the run derives its own index and continues. The cost is
  deliberate: a typo in an endpoint is a suite that quietly got slower rather than
  a build that went red, and the `behind` count `variance share` prints is the
  signal that publishing has stopped.

  The CLI gained a `share` section in its config, a `variance share` command that
  says what the share holds for mainline or publishes what this run derived, and a
  line on `variance run` naming where the index went. A lookup walks the lineage —
  `merge-base` with the configured `mainline`, then first-parent — and asks this
  machine's own cache for every commit before it asks the share, because the run
  that just published is usually the one asking.

  `docs/sharing.md` is the arrangement end to end, GitHub Actions first.
- e546e21: A subject with no pixels is a baseline without an image, not a subject that got away

  A wrapper whose only child went to a portal, or a conformance mount with no
  children, occupies nothing. Refusing to photograph it is right; refusing the
  subject was not. On Material UI's unit tier that was 1109 of 4371 subjects
  reported as unobserved while the capture held their markup, their rules, their
  component hashes and their accessibility tree — none of which was in doubt.

  `Raster` makes the image optional: `bytes`, `width` and `height` are absent
  together or present together, and `pictured` is the one place that narrows all
  three. Absent means *this subject has no pixels*, which is a measurement — it
  never means the image was lost. `occupiesPixels` asks the same question of a
  record read without bytes, which is the only form a sidecar takes. `observe`
  gets a second tier in `unpictured.ts`, where the comparison such a subject can
  still take — document digest, component hashes, accessibility — is the whole
  verdict. `promotionOf` promotes the sidecar alone when there is no `after`,
  because the subject reached a verdict and the only missing half is the one a
  camera would have produced.

  The file-backed store carries the same nullable pair, and with it the split of a
  baseline's two halves into two path prefixes. `identities` scans the record root,
  because a subject with no pixels has no image directory to be found in and the
  sibling scan would otherwise call another machine's baseline new.

  Capture stops handing this to Playwright to fail on. Both screenshot paths used
  to refuse a zero-area subject in terms of their own arguments — the clip path
  with `Expected options.clip.height to be greater than 0`, the element path by
  spending the full actionability timeout and then complaining about visibility —
  so a reader had a component that rendered nothing and a sentence about a
  rectangle. `captureSubject` decides it now, and the renderer names the subject.

  **Operators:** this is schema **18**. `baselines` and `render_cache` drop
  `NOT NULL` from `width` and `height`, shipped as `0016_pixel-less-baselines.sql`.
  Apply it before pointing a CLI of this version at the deployment; `GET /version`
  reports the schema a build expects.
- 53e96ad: `variance push` asks what the deployment already holds, and uploads only the rest

  Objects in a tribunal deployment are addressed by their content, which made most
  of what a push sent redundant without anything being able to notice: a run's
  `before` **is** the baseline that deployment handed it over `/baseline/find`, and
  an unchanged subject's `after` is a second copy of that same picture. Every run
  re-encoded and re-uploaded them, and the second and every later copy landed at a
  key the store already had.

  A push now opens with one `POST /review/have` naming the SHA-256 of every image
  it is holding. Images the deployment can already produce travel as a digest; the
  rest travel as bytes. A suite where nothing moved sends its report and almost no
  pixels, and `variance push` reports how many images it did not have to upload.

  The digest form is re-checked on ingest rather than trusted. A digest this
  deployment does not hold — invented, or collected by retention between the
  question and the build — refuses the build naming the subject and the remedy,
  because the run still has the image on disk and may push it again. Recording a
  subject whose picture is not there would surface as a 404 on a review page days
  later instead.

  A deployment that does not answer `/review/have` gets the push this command made
  before the route existed: larger, and correct. Upgrading the CLI ahead of the
  service is not a breaking change.
- 53e96ad: Say which halves are talking.

  A deployment answers `GET /version` with the wire contract it serves and the row
  shape it expects, and `variance push` asks before it reads a byte off disk. The
  pair is printed on the line the operator keeps, and a difference between them is
  named in a sentence rather than left to be inferred.

  It had to be inferred until now, and it was not. A CLI newer than its deployment
  asks `POST /review/have` which images are already there, is answered 404, reads
  that correctly as *nothing is*, and uploads every pixel it is holding — a push
  that is eight megabytes and thirty seconds instead of a few hundred kilobytes,
  with no error anywhere in it. The same mismatch promotes a retina baseline under
  the run's identity rather than the document's, which presents as a subject that
  stays `new` after an approval the page reported as recorded. Three symptoms, one
  cause, and nothing in the chain could state it.

  `variance --version` prints the tool on its own.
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
- ff718d3: Distil one test to the behavior it witnesses.

  `@variance-authority/distill` combines an Eyes attention journal and a Sense
  execution index by exact test identity. It keeps authored Arrange, Act and
  Assert attention, React update initiators, and whole-test source entry separate,
  then names entered files without addressed source attribution as opportunities
  for a counterfactual check rather than safe mocks.

  `variance distill` reads the portable files from a shell and can emit text or
  JSON. A combined MCP connection exposes the same analyzer as
  `variance_distill`; the former `variance_testing_surface` name is replaced.
- faec91c: The difference mask is computed on the review page, not uploaded

  A mask is new bytes by definition whenever anything moved, so it is the one image
  content addressing can never deduplicate: `before` is always a hit and an
  unchanged `after` is a second copy of a baseline, but a mask matches nothing and
  never will. `variance push` now leaves it at home. The review surface holds both
  captures and makes its own when a reviewer opens the difference — through the
  same function, at the same policy, so the two cannot disagree about a threshold,
  an anti-aliasing rule, or what a grown capture does to the union box. Builds
  pushed by earlier versions kept a mask and are still served it.

  Runs are unchanged: the report still writes a diff PNG, because that is the
  picture a developer opens without a deployment, and a deployment is optional.

  `@variance-authority/png` gains a `./mask` subpath — the padding rule and the
  difference, over pixels somebody else decoded — so a caller holding RGBA reaches
  the arithmetic without a codec, and a bundler following it finds no `pngjs`.
- e546e21: `baselines.records` puts the sidecars where git is not looking

  A baseline is an image and a record of how it was painted. The image moves when a
  pixel moves; the record moves whenever the *document* does — a class name, a
  build id, a font that resolved somewhere else — so a record committed beside its
  image puts a tracked diff on every edit that moved nothing. At a few hundred
  subjects the baseline directory is the noisiest path in the repository, and a
  directory nobody reads is a directory that catches nothing.

  `"records": ".variance/records"` on a `directory` or `lfs` baselines section sets
  the store's `recordRoot`, and the rule it buys is worth stating plainly: if a
  change did not update an image, it updates no file under version control.

  Unlike `cacheRoot` beside it, this is not inferred. A lost cache entry costs a
  render; a lost record costs the run its `missingFonts` and its `findingMarks`,
  which are evidence a verdict is allowed to turn on — so where they go is your
  decision and the config is where you make it.

  It moves the record's directory and nothing else. Both halves are still written
  and both are still read, so half a pair still stops the run and still names the
  file it looked for, in whichever root it looked in. A repository that leaves
  `baselines.records` unset keeps `*.json merge=binary` as the stopgap it was.

### Patch Changes

- e546e21: A collector's complaints travel into the observation

  A finding produced at collection reached the CLI's record and nobody else. A
  suite driving this from its own runner asks the observation what is wrong with a
  subject, and the one diagnostic that explained the moved pixels — the host, not
  the stylesheet, chose the typeface — was produced, carried, and dropped one call
  short of the person reading the failure.

  `mergeDiagnostics` dedupes on every field, so the CLI, which now meets the same
  list twice, says a shared complaint once.
- 789405d: An `ignored` subject now ships the pair that makes it reviewable.

  `ignored` means pixels differed and every one of them fell inside a mask
  somebody wrote, which makes it the one verdict where the question is about the
  mask rather than about the render. The run shipped only the candidate for it —
  the single image that cannot answer *has this rule grown over a regression*,
  because inside a mask the candidate looks exactly as intended. A `before` and
  the difference mask are written and uploaded for it now, on the same terms as a
  changed subject, and the settled panel links each absorbed row to the page that
  shows all three.

  The browser accessibility snapshot a candidate sidecar could carry is stated as
  the missing acquisition it is, at the site that would have to close it: the CLI
  builds the sidecar from the render cache, which holds the renderer's output, and
  the collector contract has no field for one. The column, the transport and the
  promotion all carry it already.
- c8f0824: An approved candidate becomes a baseline a later run can find

  Every baseline lookup keys on the identity of the document that was painted —
  `identityAtScale`, which folds in the viewport's `deviceScaleFactor`. A build
  row carries the identity of the machine instead, whose own source says nothing
  may key a store on it: a run painting 1x and 2x viewports reports the scale
  there as 1. Promotion used that one. On any suite above 1x the approval was
  recorded, the page said so, and the next run looked under a digest nothing had
  ever been filed under — so the subject came back `new`, forever, and no amount
  of approving it helped.

  So `push` now sends the candidate's own sidecar identity, the service keeps it,
  and a promotion files under it. A push that predates the field still promotes
  under the build identity, which is what this did for every build and is correct
  at 1x.

  `components` and `findingMarks` travelled the same way and did not survive: the
  sidecar carries them, the request dropped them, and a baseline promoted through
  review came back without. Both describe the document that painted the image, so
  nothing downstream can recover them from the bytes — without the hashes a later
  run ranks causes by area, and without the marks it reports every standing defect
  as one the change under review introduced. Absent and `[]` stay apart end to
  end, because nobody having looked is not the same fact as having looked and
  found nothing.

  For the same reason `push` no longer defaults a missing `missingFonts` to `[]`.
  A sidecar that never said which fonts were missing now withholds the candidate
  with a sentence naming the file, rather than promoting a baseline that claims a
  font check it never ran.
- 53e96ad: `variance push` says where it is while it is there

  A push of a real suite spends most of its wall clock before the request exists:
  every image the report named is read off disk and base64-encoded into one body,
  and a few hundred subjects of that is tens of seconds of a command that has
  printed nothing. Silence there is indistinguishable from a hang against an
  address that is not answering, and the two call for opposite responses — wait,
  or interrupt and check the endpoint.

  So the two phases report themselves, on stderr, in the shape the reader is in.
  A terminal gets one line rewritten in place, cleared before the report lands on
  stdout. A log file gets one line per phase and nothing per subject, because a
  build log is read afterwards, where every intermediate count is noise.

  `sending` carries a size and no progress, which is the truth about it: the body
  is one POST, and the number that explains the silence after it is how large that
  body turned out to be.

  `PushOptions` gained an optional `onProgress`, and nothing computes an event for
  a caller that did not ask for one.
- e546e21: Four ways a large unit tier lost subjects, none of which said so

  **The styling was gone before the capture looked.** A capture taken from a setup
  file runs in the outermost `afterEach` a run has; every hook registered inside a
  `describe` has already finished, and `onTestFinished` runs later still. CSS-in-JS
  teardown lives in exactly those inner hooks — emotion's test renderer removes each
  `<style>` tag it inserted — so the capture read the page with the styling taken
  back off it. The class names were all still in the markup, they matched nothing,
  and every subject captured, compared and passed against a photograph of unstyled
  DOM. Measured on Material UI's unit tier: 399 of 400 captures carried no CSS at
  all, and 1201 subjects laid out to zero height because nothing was sizing them.
  `retainStyles` records style elements as they are inserted and puts the removed
  ones back, in insertion order, for the length of one capture. The next test still
  gets a clean page.

  **A subject id can be longer than a filename.** A suite that names subjects after
  the test that produced them — a file path and a full test name — passes 255 bytes
  on ordinary tests, and the point of that convention is that the id says where the
  subject came from. `fileNameFor` in core is now the one rule: a readable prefix,
  plus a digest of the whole id when the id does not fit, because truncation alone
  merges two tests into one file. The baseline store, the capture archive, the
  CLI's image directory, the Playwright evidence directory and the Eyes journal all
  use it; before this, each was one long subject id away from a raw `ENAMETOOLONG`
  that never mentions a subject. `@variance-authority/eyes` declares
  `@variance-authority/core` directly rather than reaching it through `react` — the
  host stacks it keeps optional are Playwright and Testing Library, and a filename
  rule is not one of them.

  **An inline `url()` is spelled in entities.** `style="background-image:url(&quot;/a.png&quot;)"`
  reaches the scan through HTML serialization, and reading it literally asked the
  caller for bytes at a URL that exists nowhere but in the escaping. The HTML half
  is scanned with the attribute's entities undone; the stylesheet half, which was
  never escaped, is scanned as before.

  **A stubbed `getComputedStyle` is not a broken asset scan.** Replacing
  `window.getComputedStyle` with a map of the two properties a component reads is
  the only way to drive some layouts in jsdom. The scan called `getPropertyValue`
  on the plain object it got back, and every test in the file died on a `TypeError`
  raised four frames below anything you wrote. There is nothing to scan and nothing
  to complain about — whatever those styles would have named, the stub already
  removed from the page. The attributes on the element are still read.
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

### Patch Changes

- 355e668: Stop labelling a changed region with the path of the node that contains it.

  A page this project did not write in React carries no component names, and both
  docket renderers fell back to the containing node's path. A pull-request comment
  led with **`0/1`** in code voice, and a failing Playwright assertion printed
  `1510px — 0` three times, the three rows separated only by their pixel counts.
  Where no component and no landmark phrase exist, both now print the region's
  geometry, which at least finds the rect in the diff image. Collateral counts only
  regions that have a component, so a page with none no longer reports "in 1
  component(s)".
- 9dfa2bd: Run when invoked through the symlink a package manager installs.

  `npm install` writes `node_modules/.bin/variance` as a link into the package, so
  `process.argv[1]` is the link while `import.meta.url` is its target. The
  main-module guard compared the two as written, which is true only when the file
  is run by its own path — inside this repository. Installed, `variance run`
  evaluated the module, dispatched nothing, and exited `0`: a gate reporting
  success without opening a browser. Both executables now resolve each side
  through `realpath` before comparing, and `tools/bin-symlink.check.ts` runs every
  declared bin twice, by path and through a link, and requires the two to agree.
