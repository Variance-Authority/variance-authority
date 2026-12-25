# ADR-0106 — a started program is a reason to run, never a doubt that does

**Status:** accepted
**Date:** 2026-12-25
**Supersedes in part:** [ADR-0062](./0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md),
its rule that a doubt in the record widens, at the gate and for started programs
only. [ADR-0102](./0102-a-doubt-on-a-local-seam-runs-only-what-evidence-reaches.md)
had kept ADR-0062 at the gate; every other widening there stays
**Relates to:** [spec 0091](../../specs/0091-a-suite-is-selected-by-a-machine.md)
item 5, [ADR-0080](./0080-built-output-is-read-as-its-source.md),
[`started-behind.ts`](../../../packages/sense/src/test-selection/started-behind.ts),
[`unfollowed.ts`](../../../packages/sense/src/test-selection/unfollowed.ts),
[`selection-safety.md`](../../selection-safety.md)

## Context

A record holds what a test's own process ran. When the test starts a Node program,
the record names the program and the module that started it, and nothing the
program loaded. #854 showed the harm of saying nothing: in a public project, a
break in a command was skipped with no word while its tests would have failed.

#3070 answered with ADR-0062's rule. A test that started a program with no
declaration, or one the source index cannot read, was kept in every run. ADR-0062
does not name started programs. It was written about a record that may have
witnessed less than it claims, and this record claims nothing about the program.

The gap is the same for every change, so it can only keep a test always or never.
It kept it always. #3070 measured it: 164 test files, 1,902 s of recorded time,
on every change here, and 163 of them had started a program that no declaration
could release. On #3130, a change to prose and to a check that these tests do not
use, CI ran 136 of 194 integration files and 33 of 102 Chromium files, and named a
changed file for none.

## Decision

**A test runs only for a reason that names something in the change.** Its own
record, a declaration, and, new here, the imports of a program it started. The
index holds what a source file imports, so a changed file such a program loads
runs the test, and the reason is the path through the program to the module that
started it. A file the change deletes or renames is one the program loaded before
the change, so the request that named it is resolved with the file in place. #3070 left this out because the recorded list is one run's. Every row
in the record has that limit, and an edit to the module that starts the program
reaches the test through the record.

**What selection cannot read of a program runs nothing.** Inline code, an installed
runner, an unreadable script, or a load by a computed name, in the program or in
any source file it imports: the test's row is whole for its own process, and is
skipped like any other when the change does not reach it. A changed file the index
does follow from that program still runs the test.

**The gap is named whenever it leaves a test out**, for every program the record
holds, with the tests, the module and the program. The note gives the declaration
that would connect them, and says that only what such a line names is followed.
The first five programs are printed, and JSON holds all. A skip nobody can see is the failure ADR-0062 was written
against, and this one is seen.

**Some gaps stay unseen, and are not named.** The record holds what a test's
process started, not what that program starts in turn, nor a worker thread or a
`module.register` hook it runs. The index does not open installed packages, so it
cannot say that one loads a file of the repository. A file that needs a loader,
such as `.vue`, counts as data: a change to it runs the test, and what it imports
is not followed.

A row from before starts were recorded is a different doubt: nobody watched. It
still runs, once, and that run records the answer. A test that failed or ran in
part keeps running, as ADR-0062 has it.

## The backstop, and the misses it carries

A change that only an unreadable program loads no longer runs its test. Here that
includes tests that start Vitest, Jest, Rstest or Playwright with this
repository's own plugins inside, unless a module declares the plugin. #2956 and
#2988 broke `main` through tests of that kind, so the miss is real.

Three things bound it. The run names the test. One `/// <depends>` ends it for the
source it names and all that source imports, in a second-level program too, when
the line is in the module that starts the first or in the first itself. The push
to `main` skips nothing here, so the test fails there, late and by name; a project
with no such run has only the first two. The cost is measured in this repository
alone.

## What this forecloses

- **A gap in what is known about a test, used as evidence about a change.** A
  program that cannot be read is named, never a cause.
- **An option that brings the rule back.** A suite that wants these tests on a
  change declares what they load.
- **Reading the script or guessing the build to avoid the note, here.** An
  entry with no extension, or a `tsconfig.json` with no `rootDir`, is the source
  index's question, and ADR-0080 decided the second.
