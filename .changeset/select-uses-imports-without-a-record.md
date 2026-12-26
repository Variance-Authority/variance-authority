---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance select`, and a test run with `VARIANCE_AUTHORITY_SINCE`, narrow before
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

When the mainline moved past the commit a record was made at, only the branch's
own change selects tests.

A test that depends on a change without importing it is found by a run that asks
for no selection, so keep one on your main branch. That run also makes the
record.
