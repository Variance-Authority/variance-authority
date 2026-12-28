# Which tests an edit needs, and which first

When a repository has wrapped its test runner ([supported frameworks](https://variance-authority.dev/docs/supported-frameworks)), a suite run records
which test file ran which region of which module. Test selection reads that
recording back and answers two questions about an edit: **which recorded tests
it reached**, and **how many imports lie between the edit and each one**. Both
are answers about what executed, not predictions from a build graph.

Use it to shorten the loop. It does not replace the gate: the full suite is the
only green that counts, and every narrowing here is a smaller claim than that.

## Check these first, in order

The first that fails is the whole answer.

1. **Node 22.15 or newer.** `@variance-authority/sense` declares that engine.
2. **`@variance-authority/sense` is installed.** From the repository root,
   `node -e "import('@variance-authority/sense/record-location').then(()=>console.log('ok'))"`
   prints `ok`. If it fails, add the package as a devDependency with the
   project's package manager. It has no binary; the commands below come from
   `@variance-authority/cli`, which reads the same recording, and a wrapped
   runner that selects resolves it from the project, so install both.
3. **The runner is wrapped.** `withTestSelection` from
   `@variance-authority/sense/vitest`, `@variance-authority/sense/jest`,
   `@variance-authority/sense/rstest` or `@variance-authority/playwright-test`
   is already in the runner config. Without
   it no run records anything. Wiring it is product work, not something to add
   during an unrelated task.
4. **A suite run has happened since the wrap.** Recording is a side effect of a
   wrapped run; there is no separate build step.
5. **The working directory is the checkout's root.** The recording is found
   from that path.

## Where the recording is, and what refreshes it

It is `coverage.bin` in this checkout's directory under
`<cache>/test-selection/`, with `<cache>` as [the cache](commands.md#the-cache) says. When the root
`variance.config.json` declares `suites`, each suite records its own, at
`suites/<name>/coverage.bin`. Do not compose the path:
`readableTestCoverage(root, { suite })` from
`@variance-authority/sense/mainline` returns the file a reader opens.
Leave `suite` out when no suites are declared, or when one is, which it then
means; with several declared, the call throws without one.

A reader opens the first of these that exists:

1. this checkout's own record;
2. for a suite declared with `"carry": "share"`, the mainline's record as last
   fetched on this machine;
3. in a git worktree, the primary checkout's.

Deleting a worktree's own record does not make the recording absent: the next
one answers.

- **Nothing on a timer, and nothing in git.** The default cache is inside the
  checkout at `node_modules/.cache/variance-authority`; a clean install or
  ignored-file cleanup can remove it. A branch switch does not change the file.
  [Cache locations](https://variance-authority.dev/docs/cache) lists the overrides.
- **A wrapped run records again.** Each run layers over what it finds, per test
  file. That is the only refresh.
- **Per test file, automatically.** Changing a test file's own source, its
  setup, or a declared precondition starts a new generation for that file and
  retires its inherited crossings. A run over an edited module reads the edit
  as selection does: a type, a type-only import or a comment marks no test; a
  body edit marks the tests on the regions it moved; an edit to what the module
  does as it loads marks every test that loaded it. A marked test is partial,
  and a partial observation never justifies a skip.
- **Whole, only by being unreadable.** A missing, corrupt or foreign-layout
  recording is treated as absent, and the suite runs whole, which cannot produce
  a wrong skip.

## Combine CI shard records

A runner wrapped by `withTestSelection` places `--shard k/n` by whole test
files — Vitest, Jest, and Playwright 1.62 or newer — so shards that read one
record run each file in one shard; a Playwright setup project runs in every
shard that needs it. Each shard prints one stderr line before its first test:
`shard k/n by the times recorded at <commit>` when the record has times, and
`shard k/n by file count` with the reason when it has none. `withTestSelection`
refuses a sharded Playwright run, before any test starts, on Playwright older
than 1.62, or when `--reporter` leaves out
`@variance-authority/playwright-test/reporter`. It also refuses a shard, under
any of the three, that selects through `VARIANCE_AUTHORITY_SINCE` when
`VARIANCE_AUTHORITY_READING` names no reading: write it once for every shard
with `variance shards --since <ref> --hand <file>`. The same three runners, sharded
or not, selecting or not, and `runNodeTest` start files at most one import from the change first, then those
two imports away, then the rest, longest recorded first in each, unless the project names its own sequencer.
The distances come from the source index, so run `variance index --fast-index` first, or, for shards that run every file, once before `carry hand`, which hands the distances with the record; without either files start longest first, and the line ends with why.
One stderr line says which: `files start …, by the times recorded at
<commit>`, or `files start in the runner's own order` with the reason. No line is printed, and the runner's order stands, under a shuffle, in watch mode, in Playwright's UI mode and `--list`, or for a project with its own sequencer.

To combine records written by `withTestSelection` into the one record an
unsharded run would have written, name every shard and an output file:

```bash
variance journeys combine shard-1/coverage.bin shard-2/coverage.bin \
  --into artifacts/coverage.bin
```

The combine reads the shards and nothing else: no configuration, no checkout, no
source index. Paths resolve from the working directory. `--into` names a new
file; a path that is already there, a shard among them, is refused. The output
is the same bytes whatever order the shards are named in. It keeps the case
sections for `distill`, keeps each test file's duration as its one shard
measured it. A shard with no test files adds nothing, and must still have
read, and been laid over, the record the others did. A shard whose
record names the record its selection read `unknown`, as a JVM shard's does, is
combined without checking that read, and the output names it. It refuses, by shard, overlapping
test files or case files, different commits, different probe recipes, a shard
that kept cases beside one that kept none, before layers that started from
different records, different Eyes journals for one case attempt or a journal of a case the index does not
record, a case index this build cannot read, with the reader's reason, and
lines on a file two shards cut into different regions, which combine only when
one build recorded every shard. Land the result with
`variance journeys <record>`; to lay the shards over a record that is already
there, run `variance journeys <shard.bin>... --into <record>`.
`journeys stitch` reads journey-only artifacts instead, which lack the per-file
loads `distill` needs.

## From the command line

These read only the `suites` and `cacheRoot` keys of the root
`variance.config.json`, when there is one. `index` writes the file graph the
other two read, so a pipeline pays for it once.

```bash
variance index                                  # write the file graph the others read
VARIANCE_AUTHORITY_SINCE= vitest run           # or jest, playwright test: skip what the change cannot reach
variance reach --since origin/main              # files a diff reaches over imports alone
```

- **`select` prints a skip list, never a run list.** A test the recording does
  not hold stays in the run when it is changed or imports a changed file. An
  empty stdout skips nothing, and runs the whole suite. Every sentence about the
  reading goes to stderr, so `$(...)` gets only arguments for the runner.
  `--format json` gives the counts, a changed `before` file as `widened`, the
  answer by imports as `fell`, and which reading was made as `ground` (`read`, `no-journal`, `no-coverage`, `no-diff`, `no-install`, or `before`
  with the changed files under `rests`). When the record narrowed, `selected`
  lists each test file the change reached with the positions of its reasons in
  `reasons`, where each `region`, `precondition`, `reader` or `importer` reason
  is named once; a journey file's reading names no reasons and carries
  neither. A region of a file under `install.files` was changed whole by a bump,
  with `through` the chain from the bumped package. `incomplete` lists the
  recorded test files not observed whole, which run whatever changed, and those
  the record does not hold that import the change.
- **With no record, imports choose**, in CI too: the test files that import a
  changed file run. The first line names why the record could not answer, and
  stderr names the test files left and the changed files the index does not hold,
  which select none. A package the lockfile moved counts its importers as changed.
- **Each part of a change is answered by itself**: a lockfile that cannot be
  compared selects no test and is named, and the rest of the change selects as it
  would without it. Only a changed `before` file runs the
  whole suite.
- **To try `select` before it skips anything**, ask it first in a job that still
  runs the whole suite, keep its `--format json`, and check each failed test
  file against `skip`: a failure in `skip` is a miss, and `widened` set means
  a `before` file changed and everything runs. The run records itself, so ask before it. The
  CLI answers one change and keeps nothing across pull requests; zero misses
  carries a bound ([what a skipped test promises](https://variance-authority.dev/docs/selection-safety#try-it-before-it-skips-anything)).
- **`select` flags.** `--suite <name>` names the record, and is required when
  the root config declares more than one suite. `--since <ref>` is the base when
  the recording names no commit. `--execution <journey file>` reads that file
  instead of the record, and `--diff <patch>|-` hands it the change; `--diff`
  needs `--execution` and is refused beside `--since`. `--ran-at <commit>`,
  beside `--since`, names the commit a merge queue's one pull request passed
  at, and `--since` must name the mainline commit that passed, not a stacked
  queue base; nothing checks either. A test file only one side of the merge reaches is skipped and named with
  that side, and a file two or more mainline commits changed since the merge
  base is read as it stood after each of them, since the check may have run
  with a line the mainline took back; a HEAD whose clean tree is the tested commit's tree
  skips every test file; otherwise anything but a HEAD whose tree is that
  clean merge selects as without it, with a note why. `shards --ran-at` counts
  from the same selection, and the runner reads `VARIANCE_AUTHORITY_RAN_AT`
  beside `VARIANCE_AUTHORITY_SINCE`. `--no-git` reads file
  contents from the working tree, not git's object store. `--at-distance <hops>`
  cuts the run to one leg of the selection and skips the selected files outside
  it; `0-2` then `3-` runs every selected file in one of the two. An edited test
  seen whole that declared the text it now holds already ran it and stays
  skipped. stderr counts the entered tests at each hop count and gives each
  changed file a `read` line: its reading, or why no reader was asked of it
  (nothing recorded holds it, it is stale, the suite declines or ignores it,
  or its rows answered for it), which `json` gives under `readings`. `json` gives the leg as `leg`,
  the files it left as `left`, and each entered test's hops, bearing
  and the reason none was measured as `distances`; an entered test with no hop
  count runs in the end leg, the one leg that holds the furthest hop measured,
  or the open leg when nothing was measured, and an unplaced incomplete test in
  the open leg only. An incomplete test the change did not enter is placed by
  the shortest path it ran to a changed file it loaded, and stderr counts the
  ones the leg runs. A changed file seeds no such path when the parser read its
  edit as changing nothing at runtime, when it is stale, when its text was
  checked and it has no line ranges (a rename, mode or binary change), or when
  the record has no rows for it. A placed test counts toward the furthest hop,
  so it decides which leg is the end leg.
- **`--format explain` is how far to test.** Read it before you choose a leg:
  one block per hop count the change travelled, nearest first, each with its
  test files, their seconds as the record times them, and the `variance
  select --at-distance` command that runs that block. Each test line
  names the trail from the changed file. Beside a leg, the hops the leg left
  are laid out too, marked as left, so their cost shows before you widen. A
  test no hop placed sits in the
  block whose leg runs it; with no hops measured, as under a journey file, or
  when imports chose, the selection is one block and its command carries no leg. A
  block past 0 hops lists, and prices, the nearer tests the last run left
  unrun, which its command also runs. A selection that runs the whole suite says why
  and what the record times the suite at, counting the test files it holds
  no time for; a changed file nothing reaches is
  named, with where to declare it: `/// <depends>` or `before`. It is no
  runner's input.
- **`reach` needs no recording**, and reads JavaScript, TypeScript, Python,
  Rust, Java, Kotlin and Swift. It does not yet read framework file formats or
  bundler-only aliases: not a Vue or Svelte single-file component, not the files
  an Angular component names in `templateUrl` and `styleUrls`, and not an alias
  declared only in a bundler's configuration. [The source scan's
  limits](https://variance-authority.dev/docs/source#limits) say what each
  leaves out. It prints a run list, so a reading that cannot produce one exits
  `2` with an empty stdout rather than print a short list. `--whole-files` walks
  from each changed file whole, the answer `jest --changedSince` gives, which is
  how you check what the reading saved. It takes `--format plain|json` and
  `--no-git`.
- **`index --wait`** returns once the process that builds the code map,
  journeys, lexicon and questions has finished, and prints its lines and exits
  as it did. They are built in a process of their own either way, so their
  memory never adds to the index's.
- **`index --fast-index`** writes the index and makes none of those. Use it
  in a job that only selects or orders tests. Every other
  reader, such as `ask`, `layers`, `restrictions`, `view` and the MCP server,
  needs a plain `variance index`.

Which cases ran one line, and what a change did to the cases, is `variance
covering`, in [covering](covering.md).

For what the commands do not print, read [selection API](selection-api.md): a
distance per test outside a leg, or a diff that is not a ref.

### Selecting in an agent-owned checkout

Start `variance daemon` on macOS and give it and the sandboxed runner the same
permitted `VARIANCE_AUTHORITY_CACHE` outside the source watch roots. For a
checkout whose edits the agent controls, set `VARIANCE_AUTHORITY_DIFF` to the
absolute path of its complete patch outside the checkout. Set
`VARIANCE_AUTHORITY_SINCE` to the full commit hash used to make the patch. It
must match HEAD and the commit every recorded test last ran at. Use Git
patch headers with the standard `a/` and `b/` prefixes. Write each rename as a
deletion and an addition, as Git does with `--no-renames`. Include every path
the agent changed. A restored file can be named by its `diff --git` header
alone. Keep the patch and checkout stable until recording finishes.

The runner waits through the existing daemon mailbox, checks each named file
against the published source index, and selects at file granularity. If the
daemon or evidence cannot answer, the suite runs whole. Recording uses the
same patch to identify edited files and keeps passes over them in the local
record. If recording cannot verify the patch or its base, it reports that it
saved the run locally and keeps the commit record intact.

### Hand a merge queue selection to its shards

On the planner's clean checkout of the merge commit, run
`variance shards --suite "$SUITE" --since "$BASE_SHA"
--ran-at "$PR_HEAD_SHA" --at-distance 0-2 --collected collected.txt
--hand "$READING"`.
Set `SUITE` to the configured suite name. For an unnamed suite, omit
`--suite "$SUITE"`.
Use full Git commit IDs for `BASE_SHA` and `PR_HEAD_SHA`. Pass every shard
that same reading and the same base record. Set `VARIANCE_AUTHORITY_READING`
to the file's path, `VARIANCE_AUTHORITY_SINCE` to `BASE_SHA`, and
`VARIANCE_AUTHORITY_RAN_AT` to `PR_HEAD_SHA`. The shard checks its own HEAD
and suite against the reading and compares both IDs before admitting files
from the planner's selection. Use the same clean checkout in every shard.
A shard also checks that its placement uses the planner's record. When both
read no record, placement uses file count.
A tested handoff prices the whole admission decision, so leave
`VARIANCE_AUTHORITY_BUDGET` unset.

Use `VARIANCE_AUTHORITY_AT_DISTANCE=0-2` when the planner counts `0-2`. When
it counts a different standalone distance range, use that range. When it
counts without a range, leave the distance unset. A reading made with
`--ran-at` binds the planner's distance range and refuses a different one.
For a queue commit with no tested pull request ref, omit `--ran-at`. Its
ordinary reading can be cut into multiple waves, so the workflow must ask
for the range it priced if it intends to partition that one range.

## Test an edit in a loop

With the runner wrapped and recorded, rerun it after each edit with the
variable set, nearest tests first:

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0-2 npx vitest run   # or jest, playwright test
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=3- npx vitest run
```

- **Read the first stderr line.** `variance-authority: selected N of M` is the
  run you asked for. `declined:` means a file the suite names in `before` changed
  and every file ran; the reason follows it. `selected none of M, so none of them runs:
  the change reached none of them` means the edit reached no recorded test: a
  type or comment edit, or a file no test ran. Ending `N test files are left for
  a later run` instead, a leg left them, and the lines below name the run that takes them. That run passes, with nothing run. A run that
  found no test file at all has nothing to select from and fails: check
  `testMatch` and the working directory.
- **Each run lands.** The next edit is measured from what each test last ran,
  so a test the near leg left out still runs in the far leg, and in the next
  run if you skip that.
- **Run both legs before you call the edit verified**, and the full suite
  before you call the change done.
- **Do not put paths on the command line.** The configuration drops the files
  itself; `variance select --format vitest|jest` is deprecated.
- **Skip cases, too, under Jest and Vitest.** `VARIANCE_AUTHORITY_GRAIN=case`
  also skips the cases of each selected file that entered none of the changed
  regions; the first stderr line then ends `skipping N cases in K of them`. A
  file runs whole whenever the record cannot say which cases the edit reached,
  and a cut file runs whole on the next run. A commit between runs turns the
  cut off: until one run takes the whole suite to that commit, every selected
  file runs whole, so commit after the loop, not inside it. A case that reads state an earlier
  case of its file left, such as a memoized result or a variable its `describe`
  shares, is skipped when it entered nothing changed itself: where cases depend
  on each other's order, keep the default, `VARIANCE_AUTHORITY_GRAIN=file`,
  before you call the edit verified.

## Use the repository's own entry point if it has one

Read `package.json`'s `scripts` and the repository's instructions first. A
repository may wrap the variable in its own script, one per leg; run the
script the way they document it, such as `npm run <script> -- <arguments>`. Do
not assume a command name or runner option.

A runner with no seam reads the skip list from `variance select`, one path per
line, and the repository's script subtracts it from that runner's own
inventory. If there is none, call the API directly ([selection
API](selection-api.md)). Do not build a selection from `git diff` and a grep
for imports: the answer depends on what executed, and only the recording has
that.

## Bearings, and the two findings

Every `TestDistance` has a `bearing`, one of six strings. Four have a `hops`
count: `precondition` (zero: the test's own source, or a setup or configuration
file it declared, changed), `direct` (one), `transitive` (more) and
`reach-through`. Two have none: `unexplained` and
`unmeasured`.

Two of the six are findings. Both are reported whether or not anything failed,
both have an address, and neither proves a defect's cause.

- **`reach-through`** — a hop on the path landed inside a directory rather than
  on the entry module that directory publishes. The report names the importer,
  the internal file and the intended entry. Start at the importing line, not at
  the failure.
- **`unexplained`** — the test ran the changed module along no chain of imports
  it executed, while the graph explains the rest of that run. Shared state, a
  registry, a singleton, a patched prototype, a module-level assignment two
  files both depend on and nothing declares. The label does not name which.

**`unmeasured` is not a finding.** The graph could not answer: a built file the
scan does not read, a directory it was not pointed at, a file whose imports
nothing could list, or no graph at all. It has the reason in a `because` string,
and `"no import graph was supplied"` is the first you will see. Treat it as
missing information about the project's wiring, not as a finding about its code.

A distance that could not be measured is absent, and a test whose distance is
unknown is still **selected**: unplaced is a fact about the graph, not
permission to skip. A report that renders a missing distance as `0` is wrong,
and sorts the least understood work in the run to the front.
