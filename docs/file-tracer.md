# The file tracer: a build's inputs are what it read

A build runs through no test host, so nothing records what it used, and tools
that skip builds ask you to declare each task's inputs, a list that drifts from
what the task does. `variance job` runs the build under a file tracer instead:
the files it and every process it starts read are its inputs.

## Record a job, then ask about a change

A job is a suite of kind `job` in `variance.config.json`. Record it once, on a
build of the mainline, then ask about each change:

```json
{ "suites": { "site-job": { "kind": "job", "relations": false } } }
```

```bash
variance job --suite site-job -- yarn build
variance select --suite site-job --format json
```

`select` says whether the job runs for the change and why, and a CI step skips
the build when it does not. A pull request's machine needs the mainline's record
to answer, and without one it runs the job:
[how other machines get the mainline's record](record-lifecycle.md#how-other-machines-get-the-mainlines-record).

## The operating system sees the whole job

The tracer is `strace`, below every language: Node, Rust, Python and a shell
script are recorded the same way, and so are the processes they start. A job of
several commands is recorded by wrapping each, into one record. It records on
Linux, where `strace` runs; on a Mac, record in a Linux container.

## A file it read selects the job, a file it wrote does not

`variance select` selects the job when a file it read changed. A file it only
wrote is its output, and a change to it says nothing about its inputs.

## Access errs towards running

The record is of file access, not file use. A file the job opened counts
whether or not it shaped the output, so among the files it read, the job runs
too often and never too rarely. A file it never read is the exception, below.
For the same reason every doubt runs the job: a missing record, one
held incomplete, and a command that failed.

## A job runs whole or not at all

A step that finds its output current reads nothing, so a first record taken
from a warm build comes out short. So the recorded run starts with no output
and no build cache from an earlier run: delete the build's output folders and incremental caches before
it. Skipping belongs to `variance select`, before the job starts, never inside
it.

## What a tracer cannot see

A tool that asks `git`, `watchman` or `variance` for an answer reads their
stores, not your files. Files outside the repository are not selected on, and a
file the job has never read is not seen, such as a page a folder scan would
pick up once it is added. Declare those under the suite's
`before`, with what a job leaves running, such as a server, or the workflow
that starts it, as [a change before reach](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
shows.

## Next to declared inputs

Nx and Turborepo decide which tasks a change reaches from the inputs you
declare. Nx's Ultracache records a task's reads too, on Nx Cloud's agents and
for Nx tasks; `variance job` records any command on your own CI or machine,
wherever `strace` runs. It does not
restore a skipped job's outputs or order jobs, so those still need a build tool.

[`job` in the CLI reference](../packages/cli/README.md#job-record-what-a-build-read)
covers the suite config, recording from a Mac through Docker, and
`--complete-on`.
