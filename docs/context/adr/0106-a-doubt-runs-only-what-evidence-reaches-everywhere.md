# ADR-0106 — a doubt runs only what evidence reaches, everywhere

**Status:** accepted
**Date:** 2026-12-26
**Supersedes in part:** [ADR-0102](./0102-a-doubt-on-a-local-seam-runs-only-what-evidence-reaches.md),
its limit to local seams, its flag and its variable; and
[ADR-0062](./0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md), its
decision that every doubt in the record erases the whole difference, which
ADR-0102 had kept for the gate
**Relates to:** issue
[#3162](https://github.com/Variance-Authority/variance-authority/issues/3162),
[`select-fallback.ts`](https://github.com/Variance-Authority/variance-authority/blob/e3bdc3b3f754204bbafce314deadfa9c63e8daca/packages/cli/src/commands/select-fallback.ts),
[`selection-safety.md`](../../selection-safety.md),
[the best signal available answers](../../../tools/tla-test-plans/promises/the-best-signal-available.md),
[a doubt adds no tests](../../../tools/tla-test-plans/promises/a-doubt-adds-no-tests.md)

## Context

ADR-0062 made every doubt run every test file. ADR-0102 replaced that on a
local seam: a doubt there selects the test files that import a changed file. It
kept ADR-0062 at the gate, the selection of a pull request and of the merge
queue, and told the two apart by `--local` and `VARIANCE_AUTHORITY_LOCAL`.

**The doubt is the first state of every project.** There is no record on the
first day, on a CI machine whose cache missed, or on a fork that cannot read the
share. In each the gate ran every test file, while the import graph that could
have narrowed the run was already readable (#3162). `precision: file`, which is
described by imports, did the same.

**Nothing said that imports are evidence.** ADR-0102 and the promises it fed
described what a doubt costs, not which signal answers when the better one is
missing. So the answer by imports was an exception, and an exception needs
somebody to ask for it. Few readers would find the flag, and in CI it refused
unless an earlier step had published the source index.

**The gate was not the last line.** It was exempt because it stood before
`main`. The push to `main` runs with no selection, and a red `main` is found and
reverted. A test the gate missed fails there.

Two widenings with a record in hand depended on the same split: a source index
behind the checkout (#3005), and an install whose change could not be traced
(#2891). Each was added after a reproduced escape. With no flag there is nothing
to tell a local run from a gate by, and reading `CI` would be the same flag set
by the machine.

`jest --changedSince`, `vitest --changed` and `nx affected` each narrow by
imports with no recorded run.

## Decision

**Each test file is answered for each part of the change by the best signal
there is for the two, with no flag, and the same in CI as on a laptop.** A part
is an edited region, a file, or a moved package. The test runs when any part says
so.

- Where the record holds a test, the regions it ran decide.
- Where it does not, imports decide: the test runs when it is itself changed or
  imports a changed file, directly or through other files, by the source index.
  Otherwise it is left out.

**A gap is filled for the tests it touches.** A record that lacks one test file
leaves that one to imports, and the others keep their regions. A test file no
run recorded no longer runs on every change. Without a record, or with one that
holds no coverage, imports answer for the whole suite. A test recorded incomplete
still runs, and so does every one of them when nothing is recorded whole: the
record holds them, and knows they are partial.

**A signal missing for one part cancels no answer for another.** The record, the
import graph, the two lockfiles and the declared readers are asked separately.
The first design chose one of them for a whole run or a group of tests, so a
lockfile it could not read turned the record off, and a test that had run the
edited code was skipped. A moved package needs the lockfiles and the graph alone,
so its importers count as changed with no record too.

**A doubt never adds a test.** The first line of output names it. A changed file
the index does not hold selects no test and is named; a file a test reads
without importing it is declared by `/// <depends>` in the module that reads
it. An install that cannot be compared selects no test and takes none away: the
output names the lockfile and the reason, and the rest of the change is answered
as it would be alone.

**Only a changed `before` file runs the whole suite**, because that is declared
and not a doubt. A project that wants every lockfile change to run everything
lists the lockfile there.

**The index is brought up to the checkout, and built where none is kept**, in CI
too. No earlier `variance index` is required.

**With nothing to select by, the command refuses.** A `--since` git cannot read,
or no diff from any base, exits non-zero and says how to fix it. No record and an
empty diff is an answer: nothing is selected, and the output says that a run
that asks for no selection makes the record.

**Selection is time critical, and Rust answers it.** It runs before every test
run, so its time is added to each one. The record, the graph and the walk between
them are read in the native addon. A step that hands its work back to Node is a
gap to close, not a part of the design.

`--local` and `VARIANCE_AUTHORITY_LOCAL` are removed with no compatibility.
`VARIANCE_AUTHORITY_BUDGET` stays: it is the edit loop's own cut of a selection,
not another way to make one.

## Consequences

- A project narrows its pull requests before it has recorded a run. It needs git
  history back to a base, and nothing else.
- The net is a push to `main` that asks for no selection: it runs everything and
  makes the record. A project with no such run has no net, under this selection
  or any other, and the guides say so.
- The escapes that #3005 and #2891 closed on a pull request are possible again,
  where the index cannot be refreshed or the install cannot be compared. The
  same net finds them.
- A test that depends on a change through no import, and no declaration, is found
  on `main` and not in the pull request. So is one behind a lockfile that cannot
  be compared.
- The selection models hold one answer for a doubt, whatever the place.

## What this forecloses

- **A switch between a careful and a quick selection**, as a flag, a variable or
  a reading of `CI`.
- **A new doubt that runs the suite, or turns a signal off.** It names itself and
  leaves its own part of the change to the next signal. What must run everything is declared in `before`.
- **A wider selection as the way to keep `main` green.** A red `main` is answered
  by a faster verdict and a cheaper revert.
