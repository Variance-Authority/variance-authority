# How pytest-testmon knows which tests to run

pytest-testmon runs your tests under Coverage.py, remembers the code each test
ran, and next time runs only the tests whose code is different. This page
explains what counts as different, compares it on seven edits with a tool that
selects whole files, and lists the changes testmon cannot see.

Written in December 2026 from public sources. pytest-testmon and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A checksum for each block

Install it and add one flag:

```bash
pip install pytest-testmon
pytest --testmon
```

testmon [splits a Python file into
blocks](https://testmon.org/blog/determining-affected-tests/), roughly the body
of each function and what remains around them. It stores a checksum for each
block a test ran, in a file named `.testmondata`. On the next run it computes the
checksums again. A test runs when one of its blocks changed.

Three results follow from this:

- You can edit a function a test never called, and the test does not run.
- Renaming a parameter changes the method, its class and the module, so more
  tests run than you may expect.
- [Git is not needed](https://testmon.org/). testmon compares file contents with
  its own database, so uncommitted edits count. A test that failed runs again
  until it passes.

## Seven edits to one library

We made seven edits to [itsdangerous](https://github.com/pallets/itsdangerous) at
commit `672971d`, which has 297 tests in 5 files. Each edit was given to testmon
2.4.2 and to Variance Authority, which records the
[functions and branches each test file ran](../execution-record.md) and selects
whole files.

| Edit | Tests, testmon | Tests, Variance Authority |
|---|---|---|
| A comment in `derive_key` | 0 | 289 |
| The code of `derive_key` | 272 | 289 |
| The class attribute `default_key_derivation` | 289 | 289 |
| The return value of `validate` | 9 | 118 |
| The docstring of `validate` | 9 | 118 |
| The code of `get_timestamp` | 94 | 231 |
| The docstring of a property no test runs | 0 | 0 |

testmon selected fewer tests five times and never more. It chooses single
tests, and a file with one matching test counts in full on the other side. A
comment also counts as a change to a Python function in Variance Authority.
Measured on 2026-12-16 with Python 3.15.2 and pytest 9.2.0, on an Apple M4 Max.
The whole suite takes about a second there, so the table compares selection, not
time saved.

## What testmon does not track

[testmon tracks](https://testmon.org/local/#what-testmon-tracks) your Python
code, the Python version, the versions of installed packages and the environment
variables you name. It does not track a data file such as `.txt` or `.xml`, or
a service on the network. After a change to one of those, run `pytest` without
the flag.

In CI, the database has to survive between runs. [testmon's CI
guide](https://testmon.org/ci/testmondata/) restores and saves `.testmondata`
with a cache, one for each environment. Results from parallel jobs cannot be
merged into one file, so a sharded suite needs one database for each shard.

## Which one to use

**A project with only Python tests should start with testmon.** It selects
fewer tests, it is a pytest plugin, and it needs nothing else installed.

The other tool becomes useful for different questions:

- **Your repository also has Jest, Vitest or Playwright tests.** One command
  and one kind of record cover them all.
- **You need the answer for a commit.** Selection compares your checkout with
  the commit the record was made at, and the record can be
  [shared through CI](../sharing.md).
- **You want to look up a line, not run it.** `variance covering --file
  pkg/calc.py --function add` prints [the tests that ran a
  function](../python.md#ask-which-tests-ran-a-function).

It costs more setup in Python: Python 3.12 or newer, Node for the command, and a
script that passes the skipped files to pytest as `--ignore`. [The pytest
reference](../python-reference.md#when-a-left-out-test-could-still-have-failed)
lists what it can miss, such as a session fixture that is charged to the first
test only.
