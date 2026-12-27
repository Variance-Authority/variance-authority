# How pytest-testmon knows which tests to run

Edit a comment inside `derive_key`, a function of the itsdangerous library, and
pytest-testmon runs none of the library's 297 tests. Edit the code of the same
function and it runs 272. testmon runs your tests under Coverage.py and
remembers the code each test ran, so next time it runs only the tests whose code
is different. This page explains what counts as different, compares seven such
edits with a tool that selects whole files, and lists the changes testmon does
not see.

Written in December 2026 from public sources. pytest-testmon and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What testmon remembers about a function

The memory starts with the first run, once you have installed the plugin and
added one flag:

```bash
pip install pytest-testmon
pytest --testmon
```

During that run testmon [splits a Python file into
blocks](https://testmon.org/blog/determining-affected-tests/), roughly the body
of each function and what remains around them, and stores a checksum for each
block a test ran, in a file named `.testmondata`. On the next run it computes
the checksums again, and a test runs when one of its blocks changed.

Because the comparison is made block by block, against testmon's own file:

- You can edit a function a test never called, and the test does not run.
- Renaming a parameter changes the method, its class and the module, so more
  tests run than you may expect.
- [Git is not needed](https://testmon.org/). testmon compares file contents with
  its own database, so uncommitted edits count. A test that failed runs again
  until it passes.

## From `derive_key` to seven edits

How many tests run depends on which block you touch, so `derive_key` alone does
not show much. We made seven edits to
[itsdangerous](https://github.com/pallets/itsdangerous) at commit `672971d`,
which has its 297 tests in 5 files. Each edit was given both to testmon 2.4.2
and to Variance Authority, which records the [functions and branches each test
file ran](../execution-record.md) but selects whole files.

| Edit | Tests, testmon | Tests, Variance Authority |
|---|---|---|
| A comment in `derive_key` | 0 | 289 |
| The code of `derive_key` | 272 | 289 |
| The class attribute `default_key_derivation` | 289 | 289 |
| The return value of `validate` | 9 | 118 |
| The docstring of `validate` | 9 | 118 |
| The code of `get_timestamp` | 94 | 231 |
| The docstring of a property no test runs | 0 | 0 |

The two edits to `derive_key` are the first two rows. The comment
selected no test in testmon but 289 in Variance Authority, which counts a
comment as a change to a Python function. A docstring counts in both: editing
the one in `validate` selected as many tests as editing the return value.

Over all seven edits testmon selected fewer tests five times and never more,
since it chooses single tests, while on the other side a file with one matching
test counts in full. We measured this on 2026-12-16 with Python 3.15.2 and
pytest 9.2.0, on an Apple M4 Max. The whole suite takes about a second there, so
the table compares selection, not time saved.

## A change outside the blocks

All seven edits were made to Python code. [testmon
tracks](https://testmon.org/local/#what-testmon-tracks) that code, the Python
version, the versions of installed packages and the environment variables
you name. It does not track a data file such as `.txt` or `.xml`, or a service
on the network, so after a change to one of those, run `pytest` without the
flag.

The stored checksums need care too. In CI, `.testmondata` has to survive from
one run to the next, and [testmon's CI
guide](https://testmon.org/ci/testmondata/) restores and saves it with a cache,
one for each environment. Results from parallel jobs cannot be merged into one
file, so a sharded suite needs one database for each shard.

## When to stay with testmon

**A project with only Python tests should start with testmon.** It selects
fewer tests, and it is a pytest plugin that needs nothing else installed.

Variance Authority becomes useful when the question is a different one:

- **Your repository also has Jest, Vitest or Playwright tests.** One command
  and one kind of record cover them all.
- **You need the answer for a commit.** Selection compares your checkout with
  the commit the record was made at, and the record can be
  [shared through CI](../sharing.md).
- **You want to look up a line, not run it.** `variance covering --file
  pkg/calc.py --function add` prints [the tests that ran a
  function](../python.md#ask-which-tests-ran-a-function).

Those answers cost more setup in Python: you need Python 3.12 or newer, Node for
the command, and a script that passes the skipped files to pytest as `--ignore`.
[The pytest
reference](../python-reference.md#when-a-left-out-test-could-still-have-failed)
lists what Variance Authority can miss, such as a session fixture that is
charged to the first test only.

## Reading a zero

Back at `derive_key`, the zero after a comment and the 272 after a code edit now
have the same explanation: testmon looked at the blocks each test ran and asked
whether any of them was different. That also tells you when to trust a zero.
After an edit to Python code, it means that no test ran a block that changed.
After an edit to a `.txt` file it says nothing about that edit, because testmon
does not track the file.
