# Changes before and beyond

A config file outside the import graph or a change to an installed package
can widen a test run. [Selection](selecting.md) reads harness inputs and the
lockfile alongside the graph. Use [suite ignores](#what-a-suite-ignores) for
files that cannot affect a test result.

A wrapped Vitest test project records its `globalSetup` entries and the
application modules observed in the controller before test reporting. Use `before` when a setup
change must also run tests the record has never seen.

Read a run from left to right. The harness starts it, the tests it started run
your code, and your code goes out into what the install provides and never comes
back. The import graph tracks the middle stretch. Selection uses recorded or
declared inputs for the harness and uses the lockfile for installed packages.

```mermaid
flowchart LR
  subgraph before["before reach"]
    node["node version"]
    config["jest config, vite config, next setup"]
  end
  subgraph reach["within reach"]
    tests["your tests"]
    code["your code"]
  end
  subgraph beyond["beyond reach"]
    direct["@mui/material"]
    transitive["jsdom"]
  end

  node --> config
  config --> tests
  tests --> code
  code --> direct
  direct --> transitive
  transitive -.->|"wired into the environment"| config

  classDef outside fill:none,stroke-dasharray:4 3;
  class before,beyond outside;
```

**Beyond reach** is the far right: a dependency bump. Nothing in the diff names
a file you wrote, and yet the code that imports the bumped package renders
differently. That change is reachable, because the thing that changed has a
name and your files import that name.

**Before reach** is the far left. The Node version, harness config and bundler
setup affect the run outside the ordinary import walk. A suite uses recorded
preconditions and its `before` declarations to account for those changes.

## What a bumped package reaches

A package is a node in the graph like a file is, and an import of one is an edge
to it. So the question a dependency bump asks is the question every change asks
— *which subjects covered something that depends on this* — and it is answered
by the same walk, from a seed at the other end of the line.

| The diff contains | Selection does |
| --- | --- |
| `@mui/material` bumped | Every file whose imports reach it is treated as changed, transitively, and selection proceeds from there |
| `jsdom` bumped, and only `jest-environment-jsdom` depends on it | The bump is traced up through the install to the packages that rest on it, and then into your files. A transitive dependency is not a shorter question, only a longer trail |
| `@mui/material` bumped and no file imports it | Nothing. An installed package with no importer reaches nothing |
| Only a `type` import names the bumped package | Nothing. Types are erased before anything runs, so nothing a run can observe rests on them |
| A file that imports the bumped package was never measured | That file selects nothing, and every measured file the walk reaches beside it or above it selects the tests that ran it. The record has no crossing to charge an unmeasured file with, and declaring the file does not change that: a precondition selects on a change to the declared file's own text, never on a bump beneath it |

Which **copy** of a package an importer got is not asked. A specifier names
`@mui/material`; which of the installed instances a resolver hands it is
unanswerable without reproducing that resolver, and a selector that guessed
would skip on the guess. Names over-include, and over-including is the safe
direction.

## Why the lockfile is read and not diffed

`package.json` is a request, the lockfile is the answer, and neither is a
changed file here. They are read at two revisions — the base and the working
tree — and compared as installs, which is a different question from *did this
file's bytes change*. For `variance select` the base is the install the
recorded suite ran on: the journal's commit, unless the recording ran over
lockfiles or manifests you had not committed. A run keeps those texts, and they
are what your tree is compared from; a recording that kept none is compared from
its commit.

- A workspace edit rewrites `yarn.lock` and changes no package. Compared as an
  install it contributes nothing.
- A resolution or an override changes what `^4.17.21` means without changing the
  line that asked for it. Compared as an install it is a bump like any other.
- Both paths are then dropped from the changed-file list. They have no row in
  any record, so left in they would be reported a second time for the very
  thing they just explained.

`yarn.lock` (classic and Berry), `pnpm-lock.yaml` and `package-lock.json` are
read. **A lockfile that cannot be read widens the run**: a comparison that could
not be made is not a comparison that found nothing.

## How a change before reach is declared

A change to `vite.config.ts`, to the jest environment, to the node version in
CI: none of them is imported by anything, so there is no edge to walk back
along and no answer smaller than the whole suite. That much is decided for you.
What is not decided is whether the run notices.

A diff that is *only* a config file already runs everything when no execution
record is kept, because a diff no part of which is in the graph shows nothing
about which component changed. That stops being true the moment anything else
is in the diff, or the run has a record. If the record has no row for the config file
or precondition naming it, the edit keeps no subject by itself. A CI workflow edited
beside one component gives the walk a seed, and the run narrows to that
component, though it never examined the change that seeded it.

Name the files the run rests on and it stops being an accident. What every
suite rests on goes at the top, and what one suite rests on goes beside its
kind:

```json
{
  "before": [".github/workflows", ".nvmrc"],
  "suites": {
    "unit": { "kind": "unit", "before": ["vitest.config.ts", "test/global-setup.ts"] },
    "e2e": { "kind": "e2e", "relations": false, "before": ["playwright.config.ts", "src/main.tsx"] }
  },
  "source": { "dirs": ["src"], "relations": true }
}
```

A runner config names its setup files and its environment as strings —
`setupFiles: ['./test/setup.ts']`, `testEnvironment: 'jsdom'` — and a string
is not an import, so nothing in the graph runs from the config to them. The
runner integrations record some of them on every test they run, as
preconditions. Vitest records the config file Vite loaded, the local modules it
imports, its `setupFiles`, `snapshotSerializers` and `diff` file. A wrapped test
project also records its `globalSetup` entries and product modules observed in
the controller before test reporting. Configurations that run setup in the same
controller share its observed product inputs. Jest records `setupFiles` and
`setupFilesAfterEnv` when they are files of the repository, and the environment
it built for each test file — `testEnvironment` or the file's
`@jest-environment` — with every repository file it loaded. Rstest records
`setupFiles`. Every test a configuration runs declares its recorded
preconditions, so a change to one selects the tests it governs.

Use `before` for the other setup inputs. These include the root setup of a
Vitest config that only lists projects, helpers first loaded during global
teardown, other runners' global setup files, Jest's `globalTeardown`, Jest's and
Rstest's config file, Jest's `moduleNameMapper` and `transform` targets, and
everything a Playwright config names. Name a recorded file too, as the example
does with `vitest.config.ts`, when its change must run every test file: a
recorded file reruns only the recorded tests that declared it, and a `before`
entry also runs the tests no recording has seen.

Each entry is matched against the diff by path, so naming a directory of
workflows is one line rather than one per file. A directory is also walked: every
file under it is an entry point, so a `test/` that holds the setup brings in
what that setup loads, wherever it lives. When a top-level entry changes,
`variance run --since` runs whole; when either list changes for the suite
`variance select` reads, it skips none of that suite. Each names the file that
put it there.

Which paths govern a run is a fact about your repository, and no rule derives
it. *Every changed path the graph does not include* would be the README, the
changelog and the editor settings — a whole run each, forever — and switching
that off would switch the config files off with it. Declared, it is exact.

`variance run --since` reads the top-level `before`, and needs
`source.relations: true` to do it, because what an entry point buys is
everything below it.

`variance select` reads both: the top-level list and the list of the suite whose
record it reads, or with `--execution` the suite `--suite` names. A change to anything either one reaches runs that whole suite,
and `select` names what put it there. A suite with no `before` has nothing
before its reach, and `select` prints that beside its answer. Beside what they
record themselves, the Vitest, Jest and Rstest integrations take a
`preconditions` option: every test they record declares each file it lists, so a
change to one selects every test of the run. An entry is for what every test
rests on, such as compiler settings. A fixture a test reads is not an entry: name
it in the module that reads it, as
[`/// <depends path="…" />`](selecting.md#where-sourcedirs-starts-the-answer),
and a change to it selects the tests that load that module. A suite with
`"relations": false` declines that edge, so there it goes in `before`, unless the
suite's `ignore` matches it: an ignored file keeps the edge. A changed file
nothing imports and nothing declares selects nothing, and `select` names it.

An end-to-end suite reaches your app through a browser and imports none of it,
so the import graph names none of its tests, or names a unit test's neighbour by
accident. Give such a suite `"relations": false` and list the files it rests on
in its own `before`. A changed file its record did not measure then selects
nothing in that suite, without a walk, and `select` names it declined; a change
to an entry point runs the suite whole.

## What a suite ignores

Ignore a file only if changing it cannot affect this suite. Even under
jsdom, a test can read a CSS module export, check a computed style, snapshot
a class name or assert on an image URL. Check how imports are transformed
and what the application and tests read before excluding an asset.

Suppose the unit suite substitutes fixed values for two imports regardless
of their contents, while the stories use the real files. List just those
paths in the unit suite's `ignore`, relative to the repository root.

```json
{
  "suites": {
    "unit": { "kind": "unit", "ignore": ["src/card.css", "src/card.png"] },
    "stories": { "kind": "visual" }
  }
}
```

A changed file that matches loses what selection would infer from it: the
regions tests entered in it, the import and asset edges into it, and the
suite's `before`. It keeps what somebody declared. Every test the recording
saw enter a module with a `/// <depends>` on it still runs, because that edge
says the module reads the bytes, and so does every test of a run that lists
it in `preconditions`. A declaring module the recording holds nothing for is read as any
file it did not measure: the tests that import it run, or, in a suite that
declines relations, it is listed. A
`!` pattern takes a file back out of the list. A suite uses only its own
`ignore` list. In the example, the same stylesheet still selects the stories
that render it.

`select` names what it left out. With only `src/card.css` changed, the unit
suite selects nothing and says why:

```text
the suite ignores 1 changed file (src/card.css) by its `ignore`, so only a `/// <depends>` on it runs a test for it, or a `preconditions` entry, which runs every test of its run
```

and `--format json` carries the same list as `"ignored": ["src/card.css"]`.

`variance run --since` reads the list of the suite it runs for, named by
`--suite` or the only one declared. A matching file there moves no subject and
no `before`, a subject whose module declares it with a `/// <depends>` is still
observed, and the run's notes name the file.

## What comes with a declared entry point

A declared file is one name. The fixture only the setup imports, the polyfill,
the DOM package it registers: each is an ordinary file or package that nothing
in a test imports, whose change reaches no component, and which on its own
narrows a run to nothing. Declared once, they arrive with the file that
imports them — the entry point is the one thing walked **along** the arrows
instead of against them.

```mermaid
flowchart LR
  config["vitest.config.ts<br/>declared"]
  setup["test/setup.ts<br/>declared"]
  fixtures["test/fixtures.ts"]
  env["global-jsdom"]
  jsdom["jsdom"]
  theme["src/theme.ts<br/>sensed"]
  tokens["src/tokens.css"]
  button["Button.tsx"]

  setup --> fixtures
  setup --> env
  setup --> theme
  env --> jsdom
  theme --> tokens
  button --> theme

  classDef rests fill:none,stroke-width:2px;
  classDef sensed fill:none,stroke-dasharray:4 3;
  class config,setup,fixtures,env,jsdom rests;
  class theme,tokens,button sensed;
```

The `before` walk stops at the first file `source.dirs` already covers. For an
edit to `src/theme.ts`, selection follows its dependents and any recorded setup
preconditions. Files it imports, such as `src/tokens.css`, stay outside the
`before` walk too.

An entry the scan does not cover — a `.nvmrc`, a workflow, a `tsconfig` —
has nothing under it to read. It contributes its own name, which is all it has,
and the run prints that in a note.

The cost is real and it is yours to spend. A config that imports your bundler
rests on everything that bundler rests on, so a bump inside that set widens the
run. That is the correct answer, because the harness did change; a repository
that finds it too wide narrows what it declares.

## Where before and beyond meet

A `jsdom` bump is beyond reach, and the environment it is wired into is before
reach — the only arrow in the first figure that points back to the left. The
install comparison names `jsdom`; the harness depends on it through
`global-jsdom`, which the declared setup imports; and no file you wrote ever
spells the word. An environment the config names only by string is not
imported by anything, so its packages are not reached. Undeclared, that diff narrows to whatever else it
touched. Declared, the run is whole, and it names `jsdom`.

