# ADR-0105 — a glob's files are read from its pattern

**Status:** accepted
**Date:** 2026-12-23
**Relates to:** issue 3000,
[`resolve_glob.rs`](../../../packages/sense/native/src/resolve_glob.rs),
[`loads.rs`](../../../packages/sense/native/read/src/loads.rs),
[`glob-vite.integration.test.ts`](../../../packages/sense/src/glob-vite.integration.test.ts),
[Not ours](../../../.compass/COMPASS.md#not-ours)

## Context

What `import.meta.glob` loads is Vite's answer, and the bundler's answers are
not ours to grow. Selection needs a different one: which modules a changed file
could reach, before anything runs, when the file may have been added or deleted
since the recording.

Vite cannot be asked that:

- **A deleted file is gone from its answer.** On Vite 8.3.5, a module holding
  `import.meta.glob('./parts/*.ts')` transforms to `a.ts` and `b.ts`. With
  `b.ts` deleted it transforms to `a.ts`, and nothing names the module `b.ts`
  belonged to. That module's test is the one the deletion can break.
- **It answers for a running server**, made from the adopter's configuration
  and plugins. The source index is built with no bundler, and for repositories
  whose tests run under Jest or Rstest too.
- **It exports no function** that takes a pattern and a list of files.

The recording cannot be asked either: it holds what a test loaded, so an added
file, or a lazy match no test awaited, is not in it.

## Decision

**The source index gives a glob every file below the directory its pattern
names whose name ends as the pattern ends.** It matches no pattern, so it holds
no second reading of Vite's syntax that could disagree with Vite's.

- The directory is what the pattern writes before its first wildcard, and the
  ending is what it writes after its last one. Every file the pattern loads has
  both. `./parts/*.ts` gives every `.ts` file below `parts/`, at any depth.
- An escaped bracket is a name, so `./\\(docs\\)/**/page.tsx` searches `(docs)/`.
  Any other escape is read as a wildcard.
- A file in a directory the scan declines, such as `dist/` or `coverage/`, gets
  no edge, as it gets none from an `import()` that names it. Given one, it would
  enter the index with its own imports resolving to nothing.
- A pattern with a group or a `|` has no ending: Vite loads `a.css` for
  `./parts/!(a).ts`.
- A `+` right after a wildcard is part of it, not of the ending: Vite loads
  `ab.ts` for `./parts/[ab]+.ts`.
- Such an edge says it is only possible, and the call has no resolved target:
  the pattern names no one file.
- An exclusion only takes files out, so it is not read.
- A pattern that writes no relative path, such as `/src/*.ts`, `**/*.ts` or an
  alias, depends on the configuration and is counted unread. So is a call with
  the option `base`, `exhaustive` or `caseSensitive`.
- Vite stays the judge. `glob-vite.integration.test.ts` gives Vite and the index
  the same patterns over the same files, and fails when Vite loads a file the
  index lacks.

An earlier form matched the patterns with `fast_glob` and refused those the two
matchers were not known to read alike. Each review found another pattern they
read differently, and a difference could skip a test.

## Cost

A file the pattern does not load, in that directory and with that ending, runs
a test that need not run. Measured on 2026-12-23 over the public repositories
GitHub code search returns for `import.meta.glob(`, against picomatch, the
matcher Vite uses:

| 542 repositories, 569 calls with a relative pattern | |
| --- | --- |
| Files a pattern matches and the index lacks | 0 |
| Calls given exactly the files they match | 512 |
| Files too many per call, median | 0 |
| Files too many per call, 90th and 95th percentile | 0 and 2 |
| Files too many, worst call | 10,582 |

The worst call is `./content/**/app.{tsx,jsx}` over a tree of examples. Without
it, all calls together match 24,870 files and are given 25,716, 3% more.

The same search returned 165 more calls, of 734 in all, that write no relative
pattern: 99 from the project root, 48 through an alias spelled with `@`, `~` or
`#`, and 18 others.

## Consequences

- A test behind one of those 165 is still skipped when a file is added, or
  when a lazy part the recording never loaded is edited, and `select` does not
  say so.
- A file a glob loads from a declined directory is missed, tracked or not. The
  same file imported by name is missed too.
- A file reached through a linked directory is missed: Vite follows the link,
  and git lists the file only where it really is.
- An added file that a pattern excludes, or that lies deeper than the pattern
  goes, selects the test that loaded the glob.
- `variance restrictions` judges written imports only, so a glob that crosses a
  fence is not reported. A rule fails a build, and an edge the bundler may never
  make is no ground to fail one.
- A Vite release that loads more than the index gives fails the comparison in
  the pull request that raises the version.
- This covers `import.meta.glob`. Another bundler answer the index would give
  needs a decision of its own.
