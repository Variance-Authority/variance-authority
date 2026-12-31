# Everything an agent can ask

Look up a question by the evidence it needs and find its CLI command or MCP
tool. A checkout and a published [source index](source-index.md) are enough
to find a declaration and its importers. To see which tests ran the code, you
need a recording.

[Connect an agent](agent-workflows.md) for the first time, look up
[commands and flags](cli-reference.md#commands), or check
[which tool supplies a missing reading](#supply-a-missing-reading).
The [CLI skills](agent-cli.md#point-an-agent-at-it) help an agent choose a
question and check a proposed test change.

## Route from the evidence

| Evidence in hand | First question | CLI | MCP |
| --- | --- | --- | --- |
| completed visual report | What changed? | `variance ask summary` | `variance_summary` |
| live watcher | Is this the watcher the suite connected to? | `variance ask self` | `variance_self` |
| [execution index](execution-record.md) and the [Eyes](eyes.md) journals it keeps | What can this test be distilled to? | `variance distill --test <id> …` | `variance_distill` on a [combined connection](../packages/mcp/README.md#serve-several-kinds-of-evidence-at-once) |
| indexed source | What is each package imported for, and which packages are imported past their entry? | `variance ask packages` | `docs_packages` on the workspace API server |
| indexed source, a product label and a version or state value | Which source files contain both clues? | `variance ask intersection 'grep --query "<product>" --from <path>' 'grep --query "<version>" --from <path>'` | `docs_intersection` on the workspace API server |
| a code map and task text | Which words name a package, an entrypoint, an exported or declared name or a file, where on the code map is each, and which question comes next? | `variance ask classify --query <words> [--from <path>]` | `docs_classify` on the workspace API server |
| indexed source | What does this package publish, and what do other packages import from it? | `variance ask entrypoint --package <name>` | `docs_entrypoint` on the workspace API server |
| indexed source | Where is a name declared? | `variance ask symbol --name <name>` | `docs_symbol` |
| indexed source | Which files import this name? | `variance ask uses --name <name>` | `docs_uses` |
| indexed source and an importing file | Where does that file use the name, including an alias? | `variance ask uses --name <name> --consumer <path>` | `docs_uses` with `consumer` |
| indexed source | Which files only pass on names other files declare, with no package entry publishing them, and which file should each import through one name instead? | `variance ask barrels [--from <path>]` | `docs_barrels` on the workspace API server |
| indexed source | Which names do other packages import without documentation? | `variance ask gaps` | `docs_gaps` |
| indexed source | What rests on this file or this name through imports, at any depth, and by which chain? In a Next.js application, which routes have one of those files as page, handler or layout, and which recorded cases have a page path that fits each? | `variance ask discover --to <path>` or `--to <file>#<name>` | `docs_discover` on the workspace API server |
| indexed source | Which lines in the files this path reaches match this pattern, or, past 20 of them and with no `--limit` or `--offset` said, which folders and files hold them, below every line of the files the path names where those are 20 or fewer, and never fewer than the first 10? Where none does, which does the nearest folder around the path reach? Where neither the path nor any folder around it holds a name as written, which lines hold it in another notation or a letter off? | `variance ask grep --query <pattern> --from <path> [--limit <n>] [--offset <n>]` | `docs_grep` on the workspace API server |
| indexed source | What is the name for the thing I can only describe, in the part of the repository I am working in? | `variance ask search --query <word> --from <path>` | `docs_search` on the workspace API server |
| a code map | What are the parts of this repository, and which packages does each one put in front? | `variance ask orient [--area <id>]` | `docs_orient` with no `files` on the workspace API server |
| indexed source | Which files under this folder are production, test, support or a loose end, which roots reach them, and which file does nothing reach? In a Next.js, React Router or TanStack Router application, which address does each page serve? | `variance ask orient --roles <folder> [--files <path>[,...]]` | `docs_orient` with `roles` on the workspace API server |
| indexed source and, for test details, a recorded run | What do these files declare and where? Which packages do they use? Which tests and calls did the run record? | `variance ask orient --files <path>[:<line>][,...]` | `docs_orient` on the workspace API server |
| indexed source | Which third-party packages can this file already use, does the code import them, and which [agent skills](tech-stack.md#read-the-skills-a-package-ships) do they ship? | `variance ask stack --from <path> [--limit <n>] [--offset <n>]` | `docs_stack` on the workspace API server |
| indexed source and a recorded test run | Which test has this title, however its file registers it? | `variance ask search --query <words>` | `docs_search` on the workspace API server |
| worktrees, remote branches and a Git mainline ref | What else is changing these files or lines? | `variance ask concurrent --files <path>:<line>` | `docs_concurrent` on the workspace API server |
| a recorded test run | Which lines that write this text did one test run, and in which branch or function did it go elsewhere from the others? | `variance ask grep --query <pattern> --test <file> [--name <words>]` | `docs_grep` with `test` on the workspace API server |
| a recorded test run | Which test cases are closest to their limit, and which test files and cases did the runner spend longest in, under these tests or in the tests that ran this code? | `variance ask slowest-tests [--from <path>[,...]] [--to <path>[,...]] [--over <time>] [--limit <n>]` | `docs_slowest_tests` on the workspace API server |
| a recorded test run | Which test cases did the runner retry in the recorded run, and which of them failed on one attempt and passed on another, or passed in one run and threw in another over the same code? | `variance ask retried-tests [--limit <n>]` | `docs_retried_tests` on the workspace API server |
| a recorded test run | Which checks did a test declare and an attempt of it pass without executing? | `variance ask not-run` | `docs_not_run` on the workspace API server |
| a recorded test run | What code around this file did the recorded tests run, along which paths, and what beyond it did most of them run? | `variance ask journey-map --file <path> [--query <words>]` | `docs_journey_map` on the workspace API server |
| a recorded test run | Which smaller tests sit inside this test, which larger ones hold it, and which of its code did no smaller test run? | `variance ask test-composition --file <path> [--name <name>]` | `docs_test_composition` on the workspace API server |
| a recorded test run | Does this test check what its name says: what it ran, what only it covers, and which branches it did not take? | `variance ask test-claims --file <path> [--name <name>]` | `docs_test_claims` on the workspace API server |
| Git history | How far did the commits of a window cross package boundaries? | `variance ask containment [--after <date>]` | `docs_containment` on the workspace API server |
| the times the mainline published | Where does the suite spend its time? | `variance ask costs [--limit <n>] [--from <path>[,...]]` | `variance_costs` |
| a review deployment and its share token | What did reviewers decide, and what do they suspect about a render? | `variance ask decisions` and `variance ask concerns` | `variance_decisions` and `variance_concerns` |

For [source orientation](orientation.md), start with `symbol` if you know
the name or `search` if you can describe it. Read the named lines and check
the imports with `discover` or `uses`.

When the editor, ticket or stack trace supplies a path, `search --from` keeps
candidate names used by files reachable from that path, while `--to` keeps
candidates used by files that reach it. Those candidates are not every match;
`git grep -i <word>` prints every tracked line that writes it.

Those relations are resolved module imports, not runtime function calls. A
member of an interface, a type literal or a class is never imported: `uses`
names where a member by that name is declared, after any imports, and under
each declaration the lines that call, read, write or destructure it through a
value whose type is written, on the line or on the value's declaration, such as `props: Props` or `value as Props`. A line
whose value's type a checker would infer, `const p = getProps(); p.size`, or
a JSX attribute such as `<Box size={2} />`, is not in that list, and the answer
says so in two lines after the members. Finding those uses needs the type
checker of the declaration's language, so the answer names the declaration's
`file:line`, or with several declarations the one you
pick from its list, for find-references in that
language's tooling: TypeScript's language service for JavaScript and
TypeScript. Members are read from JavaScript and TypeScript files and Java
top-level and member types only, so a Python class's methods, a Rust struct's fields and
`impl` methods and a Java local or anonymous class's members are not, and the lines that
use a member are read from JavaScript, TypeScript and Java files;
top-level declarations are read in every language the index reads:
JavaScript, TypeScript, Python, Rust, Java, Kotlin and Swift. `symbol` answers a top-level
declaration of the name first, in any of those languages, then each container
that declares it as a member, with the member's `file:line`, and points to
`uses`. A dotted name, `Tree.has`, asks for the member `has` of `Tree` alone.

Framework file formats and bundler-only aliases are not read yet: a Vue or
Svelte single-file component is not indexed, so nothing it declares or imports
is answered; the files an Angular component names in `templateUrl` and
`styleUrls` are not linked to it; and an import through an alias declared only
in a bundler's configuration resolves to no file.
[The source scan's limits](source.md#limits) say what each
leaves out.

When the workspace also holds Python, Rust, Kotlin or Swift files, or Java
files, whose local and anonymous classes are not read,
an answer of `symbol` or `uses` that looked for members ends with a sentence
that names those languages, whether or not it found one: a member of theirs
is found by their language server's workspace symbols, then its
find-references. Use `variance` for
declarations, imports, the module graph and the recording, and the language's
type checker for anything that needs a value's type.

Bare `variance ask` lists the questions and their arguments. After an edit,
run `variance index --wait` to refresh the indexed source for CLI questions.
The [workspace server](agent-workspace-api.md#add-the-mcp-server) offers
`docs_*` tools. The [report server](agent-mcp.md#serve-the-report-to-a-client)
and [live watcher](agent-live-run.md#start-the-watcher-before-the-suite)
offer different sets of `variance_*` tools.

A host that [serves several kinds of evidence](../packages/mcp/README.md#serve-several-kinds-of-evidence-at-once)
can expose `variance_observability` and `variance_distill`. Ask
`variance_observability` which readings the host supplied. For missing
readings it names the producer and integration guide.

## Supply a missing reading

Each reading comes from the instrument that owns the fact. MCP does not install
that instrument or reconstruct its output:

| Missing reading | Producer route | Required boundary |
| --- | --- | --- |
| indexed source | [Publish the index](source-index.md#publishing-it) with `variance index --wait` | run from the checkout you plan to query |
| visual report | `variance run` with a configured report path; see [run an existing collector](start-cli.md) | supply the resulting `RunReport`, not configuration interpreted after the run |
| full presentation graph | `sensePresentation` from `@variance-authority/presentation/playwright`; see [presentation](presentation.md) | acquire the live subject once and supply its `PresentationReport` |
| per-test source execution | a Vitest, Jest, Rstest or Playwright run wrapped with `withTestSelection`, [any other runner](../packages/sense/README.md#record-a-runner-this-package-has-no-seam-for) through `@variance-authority/sense/runner`, or a debugger or editor integration that owns per-test crossings; see [Sense](../packages/sense/README.md#record-which-case-covered-a-region) | supply stable test ids in an `ExecutionIndex`; the per-file test-selection snapshot cannot substitute |
| live events | compose `varianceFixtures`, then follow [inspect a live run](agent-live-run.md) | start the watcher before the suite and use the exact address it prints |
| Eyes attention | compose the RTL or Playwright adapter using the [Eyes integration reference](../packages/eyes/README.md) | author AAA markers, record the run so each case's journal lands in its record under the case's id, and install React observation before `react-dom` loads |
| scenario AAA | record host-produced snapshots and Acts using the [scenario reference](../packages/scenario/README.md) | archive the semantic executions when they must survive the process |

A durable presentation signal inside a run report and a full presentation graph
are separate readings. Supplying one does not make the other available.

## Review a completed visual run

A run report is immutable evidence. Asking it does not open a page, take a
screenshot or rerun a test. Follow the dependency between answers:

1. `summary` counts verdicts and names subjects that need attention or were not
   observed. Unobserved is not unchanged.
2. `changes` groups subjects under the distinct changes behind them. A token
   edit reaching many stories remains one decision.
3. `adjudicate --claims <path>` compares an edit with intent declared before
   the diff was read. Skip it when reviewing somebody else's run.
4. `composition` explains a change and separates a subject read twice that
   differed from one never read twice. `variations` compares intentional peers.
5. [`locate --query <words>`](locate.md) finds the subject when the agent has a
   description rather than an id. It searches every name the run wrote down —
   component, role, accessible name, visible text, file, region, token — and
   prints the field each hit matched on, so a wrong first hit is visible rather
   than inferred.
6. `describe`, `explain-verdict`, `trace-component` and `findings` narrow to one
   subject or component.
7. `changelog` previews what acceptance would record. It is the last reading
   before proposing an accept.

For these report questions, use `variance ask <question>` in the shell.
The MCP tool names start with `variance_` and use underscores, as in
`variance_explain_verdict`. Both call the same tool functions. `diff`
compares the current reading with the previous successful one.

## Inspect a suite in flight

A suite in flight has no completed artifact. Its lifecycle and application
announcements go to `variance watch` or `variance-authority-mcp --watch`.
Both support `self`, `run-signals`, `waiting`, `test-signals`, `ran` and
`diff`. For the shell, use `--at <address>` or `VARIANCE_AUTHORITY_VANTAGE`.
Live `variance ask diff` also requires `variance.config.json`. The
[live command table](agent-live-run.md#ask-the-same-questions-from-either-entrance)
lists the MCP equivalents. For an application used by hand, `ran` lists
the regions each request ran.

`variance ask waiting` and `variance_waiting` list tests paused at
`await variance.observe()`. Only the MCP watcher offers `variance_continue`
to [release a paused test](agent-interrogate.md#ask-the-questions-the-stop-was-for).

Live signals do not report authored AAA attention. They answer where progress
stopped, not what UI the test owns.

## Distill one test

AAA is authored structure, not an inference:

- **Arrange** establishes the state the test deliberately needs;
- **Act** performs the user or system operation under test;
- **Assert** reads the consequence that makes the test valuable.

Eyes records explicit phase markers alongside queries, consumed Playwright
locators, DOM events and React commits. [Sense](../packages/sense) records source covered by the
whole test. `variance distill` combines them by exact producer test id, reports
addressed targets per authored phase, separates React update initiators inside
and outside addressed paths, and lists covered files without addressed source
[attribution](attribution.md) as opportunities.

The deterministic command and `variance_distill` MCP tool return the same
reading. The skill then tries one reversible substitution, reruns the exact
test, and compares the witness before keeping an edit. This division matters:
the analyzer can nominate a file; only the counterfactual run can justify the
new boundary. See [distill a test to the behavior it witnesses](distill.md).

A plain unit test, fake component or non-React harness remains eligible. With
execution evidence it receives a source reading. Without Eyes, attention and
the opportunity comparison are unavailable; a complete empty Eyes journal
licenses the comparison. No Fiber percentage is invented.

## Read each evidence type literally

- `PerformedWork` names render bodies that ran; it does not name the initiator.
- React `memoizedUpdaters` identifies live component instances whose queues
  initiated a commit; it does not identify the source statement that called a
  setter.
- A covered file without an addressed target is a distillation opportunity,
  not a safe mock.
- An authored phase marker classifies later observations until the next marker.
  Execution indexes remain whole-test evidence.
- Stable test ids are the only cross-domain join. Titles and files are not
  guessed when identities disagree.

## Boundaries

Questions read; they do not run tests, mutate pages, approve baselines or edit
files. The skill may perform those actions only when the user has asked for a
test-changing workflow. A report remains canonical for the visual run, the
watcher for live signals, Eyes for attention, Sense for execution, and the
workspace for its published source API.
