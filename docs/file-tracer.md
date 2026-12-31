# The file tracer: a build's inputs are what it read

A build runs through no test host, so nothing records what it used, and tools
that skip builds ask you to declare each task's inputs, a list that drifts from
what the task does. `variance job` runs the build under a file tracer instead:
the files it and every process it starts read are its inputs. The same record
shows [what a test suite rests on](#find-what-a-suite-rests-on) when it starts a
server or another program that its runner does not watch.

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

A package installed in `node_modules` is not in git, so its lockfile stands for
it. A job that opened anything under `node_modules` runs when the nearest lockfile
changes, from the folder that holds that `node_modules` up, even if the job never
opened the lockfile. Two lockfiles in that folder both count. The lockfiles are
npm's, Yarn's and pnpm's.

The right lockfile is missed when git tracks none, when Bun installed the package,
or when the package is not under `node_modules`, as with Yarn Plug'n'Play or a
store that `node_modules` links to. Unless git tracks the package itself, a new
version of it does not run the job. Name the file that decides the version, such
as `bun.lock`, under the suite's
[`before`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared).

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
pick up once it is added. A process that was already running before the job, such
as a daemon it calls, is not followed. Declare those under the suite's `before`,
with the workflow that starts the job, as [a change before reach](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
shows.

## Find what a suite rests on

A test runner does not record what a server reads when Playwright's `webServer`
or a global setup starts it, or what a program that is not Node reads. The suite
has to name those files in its
[`before`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared),
so that a change to one runs every test. Record the program as a job, and the
files it read are what to choose from.

A Node program that a test starts itself does not need `before`: name it in the module that
starts it, as
[`/// <depends path="…" />`](selecting.md#where-sourcedirs-starts-the-answer). A
change to the program, or to anything it imports, then runs only the tests that
load that module. The line does not cover a file the program reads without
importing, such as a JSON file: give each one a line of its own, and record the
program as below if you do not know them all. A suite with `"relations": false`
follows the line too.

Declare a job beside the suite. Give it a name of its own, because this record is
the program's and not the tests':

```json
{
  "suites": {
    "e2e": { "kind": "e2e", "relations": false },
    "e2e-server": { "kind": "job", "relations": false }
  }
}
```

The recorded command must start the program, use it as the tests do, and stop
it, because the tracer waits for every process the command leaves running. For a
server, that is a short script, here `scripts/visit-server.sh`:

```sh
#!/bin/sh
node server/main.js &
server=$!
curl --silent --show-error --fail --retry 20 --retry-connrefused --retry-delay 1 \
  --output /dev/null http://localhost:4173/
visited=$?
kill "$server"
exit "$visited"
```

Commit first, then record on Linux. A program that ends by itself needs no
script: put its own command after the `--`. If the program runs from built
output, delete that output and the build's caches, and record its build into the
same job first: a build restored from a cache reads no sources. Files
git does not track are not listed, so without the build its sources are missing.
Free the server's port too: if another server answers on it, the visit succeeds
and the record misses the pages yours never served.

```bash
variance job --suite e2e-server -- sh scripts/visit-server.sh
variance view --suite e2e-server
```

[`variance view`](view.md) prints the path of a page. Open it, and **Record**,
then **Preconditions**, lists every tracked file the command read, and the lockfile
of each install it read from. No command
prints that list in the terminal, so in a CI log or for an agent, print it with a
script, here `scripts/job-reads.mjs`. If it cannot
import `@variance-authority/sense`, add that package as a dev dependency:

```js
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const file = testCoverageFile(process.cwd(), { suite: process.argv[2] });
const { tests: [job] } = await readTestCoverage(file);

if (!job.complete) console.error('This recording is not whole, so files may be missing.');
for (const { name } of job.preconditions) console.log(name);
```

```console
$ node scripts/job-reads.mjs e2e-server
config/routes.json
package.json
scripts/visit-server.sh
server/main.js
shared/price.js
```

Now choose the entries for `before`:

- **Start with the program's entry file**, its source and not a built copy.
  `before` follows imports, so `server/main.js` already covers `shared/price.js`,
  which it imports.
- **Add what the program reads without importing it**, such as
  `config/routes.json`, a template or a schema.
- **Name a directory instead of a long list of its files.** It also covers a
  file added there later, which no recording has seen.
- **Leave out what cannot change a result**, such as `scripts/visit-server.sh`.
  The list is every file opened, and each entry runs the whole suite when it
  changes.

```json
"e2e": { "kind": "e2e", "relations": false, "before": ["server/main.js", "config/routes.json"] }
```

Check it once `e2e` has a record of its own: edit `config/routes.json` and run
`variance select --suite e2e`. It skips nothing, and names the file and the entry:

```text
skipping nothing: the suite e2e rests on config/routes.json before any test imports it, through its `before` entry `config/routes.json`, and this diff moves it.
```

The list is only as complete as the run. A route the script never visits leaves
its files out, and so does everything under
[what a tracer cannot see](#what-a-tracer-cannot-see). `before` does not follow
the record either, so record again when the program starts reading other files.
Recordings add up: to start a new list, or after a failed one, first delete the
job's record, whose path `variance doctor` prints.

## Next to declared inputs

Nx and Turborepo decide which tasks a change reaches from the inputs you
declare. Nx's Ultracache records a task's reads too, on Nx Cloud's agents and
for Nx tasks; `variance job` records any command on your own CI or machine,
wherever `strace` runs. It does not
restore a skipped job's outputs or order jobs, so those still need a build tool.

[`job` in the CLI reference](cli-reference.md#job-record-what-a-build-read)
covers the suite config, recording from a Mac through Docker, and
`--complete-on`.
