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

**The source index answers which files a pattern could load, never which files
Vite loads.** The two may differ in one direction only: a file too many runs a
test that need not run, and a file too few skips one that must.

- `fast_glob` matches, over the files git lists. No matcher is written here.
- A pattern that `fast_glob` and Vite's matcher are not known to read alike, or
  whose meaning a configuration decides, is refused and counted unread.
- A rule of Vite's that only leaves files out is not repeated. Dotted names and
  installed files stay in. An exclusion takes a file out only where Vite takes
  it out too, so its wildcards never take out a dotted name.
- Vite stays the judge. `glob-vite.integration.test.ts` gives Vite and the index
  the same patterns over the same files, and fails when Vite loads a file the
  index lacks.

## Consequences

- An edit to a dotted file beside a glob's matches can run a test that did not
  load it.
- A Vite release that loads more than the index gives fails that test in the
  pull request that raises the version.
- This covers `import.meta.glob`. Another bundler answer the index would give
  needs a decision of its own.
- If Vite exports a function that takes a pattern and a file list, call it and
  delete the matching here.
