# pytest

[Variance Authority](README.md) records, for each pytest test, which functions
of your code it ran. `variance python` runs your suite with a recorder loaded
and writes that record. From it, a change to a Python function runs only the
test files whose tests ran it, and `variance covering` names the tests that ran
any function you ask about. This page takes each capability in turn under
pytest: what it gives, what it needs beyond the command, and what pytest does
not get.

CPython reports the lines itself, through `sys.monitoring` (PEP 669), so the
source is never rewritten and no `coverage` package is installed. A line costs one
event per test: the recorder disarms it once seen and arms it again at the next
test. It needs CPython 3.12 or newer and pytest.

## Record which tests ran each line

The CLI is a Node package, so you need Node 22.12 or newer. Install it at the
repository root:

```bash
npm install --save-dev @variance-authority/cli
```

Then, from the directory pytest runs in:

```bash
variance python --suite unit
```

`unit` is a suite you name under `suites` in `variance.config.json` at the
repository root, as `{ "suites": { "unit": { "kind": "unit" } } }`. What follows
`--` goes to `pytest`: the paths, markers and options to run.

```bash
variance python --suite unit -- tests/ -q
```

The command:

- runs pytest once, with the recorder loaded as a plugin, so tests share one
  process as pytest runs them;
- writes the suite's [execution record](execution-record.md), as every other
  runner does: one row per test file, one case per pytest node id.

It exits `0` when every test passed and `1` when one failed.

### What a function is

A function, method or nested function is a region of its own, named by its
scope, such as `Calc/twice/inner`. A class adds a scope and is not a region; a
lambda and a decorator belong to the function they are written in. The code a
module runs as it is imported belongs to the module's root, and a test that ran
any function of a file is charged the root too: a module imported at a test file's
top level runs once, while pytest collects the test files, so an edit to it selects every test
that ran the file. A test that only read a value the
file's top level set [is not charged](#when-a-left-out-test-could-still-have-failed).

A file pytest imports from outside the repository root, or from `site-packages`,
is not recorded.

## Run only the tests a change reached

pytest does not leave files out itself: `variance select` prints them, for the
script that runs `pytest` to leave out. After you change a function, name the
tests to run:

```bash
variance select --suite unit --since origin/main
```

It names the test files whose tests ran a function you changed, and skips the
rest.

### Skip the cases a change did not reach

Not under pytest: a kept file runs whole. Vitest and Jest skip cases; see [skip
the cases your edit did not
reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach).

### Split the run across CI jobs

Not under pytest: no test file is placed on a shard by recorded time. Vitest,
Jest and Playwright place test files that way; [split a test suite across CI
jobs](sharding.md) sets it up for them.

### When a left-out test could still have failed

All tests share one pytest process, so work pytest does once for many tests is
recorded under one of them. Each case below can leave out a test file that
would have failed. The whole run on main still runs it, and a suite's
[`before`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared) closes each one until the recorder does: a change to a file it names
runs every test.

- **A shared fixture or a cached function.** A fixture with `session` or
  `package` scope, and a function cached across test files, such as one under
  `functools.cache`, run under the first test that needs them, and only that
  test is charged. Name the file that holds one in `before`.
- **A value read at import.** A test that ran none of a module's functions and
  only read a value its top level set, such as a constant, is not charged for
  that module. Name the module in `before`.
- **A dependency, a pytest setting or a hook.** No test reads `pyproject.toml`,
  `requirements.txt`, a lockfile, `pytest.ini`, `setup.cfg` or `tox.ini`, and a
  `conftest.py`'s top level and hooks run outside every test, so a change to one
  keeps no test in the run. Name them in `before`:

  ```json
  { "suites": { "unit": { "kind": "unit", "before": ["pyproject.toml", "requirements.txt", "conftest.py"] } } }
  ```

- **A narrowed recording.** A run narrowed with `-k` or `-m` records only the
  tests it ran, yet takes their files as finished, so the tests it left out
  stop being selected. Record the whole suite.

## Read what one test did

pytest does not record [test stories](test-stories.md).
`VARIANCE_AUTHORITY_STORY=1` records one under Vitest, Jest, Rstest,
Playwright, Storybook and `node:test`; [record one](test-stories.md#record-one)
lists each runner's setup.

The record does name the tests that ran a function:

```bash
variance covering --file pkg/calc.py --function add
```

```text
1 named test covered function add of pkg/calc.py:
  tests/test_calc.py — 1/2
    tests/test_calc.py::test_add
```

## Add visual review

Not under pytest: no page sets visual review up for a pytest test. [Your first
run](start.md) picks the harness visual review starts from.

## What pytest does not get

- The runner leaving files out itself: `variance select` prints them, for the
  script that runs `pytest` to leave out.
- Skipping cases inside a kept file.
- Shard placement by recorded time.
- [Test stories](test-stories.md) and visual review.

[Supported frameworks](supported-frameworks.md) puts pytest beside every other
runner.
