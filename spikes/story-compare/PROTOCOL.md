# Protocol: two runs of one test, compared

Written and committed before any project was cloned, installed or run.
Amendments go in `RESULTS.md` under "Deviations", never here.

## Question

When a test command runs on both sides of a served change, how often is the
first parting it names false, how often is a difference missed, and what does
the answer cost? Is a record of calls needed, or do janus, labels and
`compareReadings` already answer?

## Projects

| Kind | Project | Pinned at | Source |
|---|---|---|---|
| Application | excalidraw/excalidraw | `02fbf77ded170d9405ca7c4b94f30c4652d8278a` | `packages/*/`, `excalidraw-app/` |
| Library | honojs/hono | `4768f6665e5f5d3ed9c6dfe6ed80760669305fcc` | `src/` |

A project is replaced when it does not install without install scripts, when
janus cannot serve its source, or when under 90% of its tests pass on a plain
run: the application by actualbudget/actual `10a8b3486f73d46021ffda6a24bd581c5e70a8d5`,
the library by reduxjs/redux-toolkit `1785ba69363a1ffbbe4aa882c01359f67d60356b`.
The replacement and its reason are reported.

## The rule that picks the changes

Walk first-parent history back from the pin. A commit is eligible when all hold:

- it modifies 1 to 10 source files (`.ts`, `.tsx`; not a test, a declaration or
  a story), and adds, deletes or renames none;
- it changes no `package.json` and no lockfile;
- its title starts with `fix`, `feat`, `perf` (class **real**) or `refactor`
  (class **refactor**).

Take the first 8 of each class in each project, within 400 commits. Nobody reads
a diff before the list is written to `changes.json` and committed. A change
whose plain run has no case green on both sides is reported as not runnable and
is not replaced.

Each change runs the test files that import a changed file, found by
`vitest related`, first 20 by path. Dependencies are the pin's install.

## The sides

The checkout is the commit. The other side serves the changed source files at
the parent's text, by `variance janus`. **Both sides run the tests and snapshots
at the parent's text**, so a green case is an old test that a real change did
not turn red.

Runs per change, one at a time: plain, head, head again, base, base again, and
head a third time. The extra repeats are for measuring noise; the answer uses
head, base and one more head.

## The arms

- **A, today.** The published recorder, janus, two labels, `compareReadings`.
  Nothing new.
- **B, calls, shallow.** A call tree. Primitives by value, an object by kind and
  size.
- **C, calls, contents.** The same tree, and a digest of contents, to depth 4
  and 200 values. A digest that was cut is marked.

B and C are one throwaway transform with a switch. It reads no getter and no
proxy.

## Known truth

- **Same side twice.** Every parting left after one repeat is false.
- **Planted.** In the first 8 files, by path, that the real changes touch in
  each project, up to 3 functions each, in source order, get one returned
  expression changed: a number plus one, a boolean negated, a string with a
  character added, an object with its first own property dropped, anything else
  skipped at run time. The planted text logs, by itself and per case, whether
  the value returned differed. A case that logged a difference is a true
  difference; a case that logged none and entered the function is a true same.
  Only cases green on both sides count.
- **Real changes.** No truth exists per case. Every distinct first parting is
  read against the diff and put in one class: *caused by the change*, *noise*,
  or *wrong pairing*. The changed tests of the commit, where it has any, run at
  the commit's text on both sides: a case that goes red on the base must be
  reported as parted, and one that is not is a miss.
- **Refactors.** The same reading, with one more class: *internal*, when a
  function's signature or an intermediate value changed on purpose and every
  outermost call returned the same.

## What is reported

- **False:** cases parted by noise or wrong pairing, over cases compared.
- **Missed:** planted and red-on-base cases reported *same*, over those that
  truly differed, for each arm.
- **First:** for planted cases, how often the call named is the planted one.
- **Cannot tell:** cases, by reason.
- **Noise:** calls dropped after 1, 2 and 3 repeats.
- **Time:** each run over the plain run of the same files, with the load average
  beside it, and the comparison alone. Medians.
- **Size:** bytes per case, compressed, median and largest.

## The decision, fixed here

Calls are worth recording when C or B finds planted differences that A misses in
both projects, and the false rate on *same side twice* is under 1% of cases
after one repeat. Between B and C the smaller record wins unless C finds at
least a tenth more of the planted differences. If neither arm passes in one
project, the replacement of that kind is measured before anyone says no.
