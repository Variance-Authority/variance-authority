# pytest

Your pytest suite gets one thing from [Variance Authority](README.md) that
everything else builds on: a record of which functions of your code each test
ran. `variance python` runs pytest with a recorder loaded, under CPython 3.12
or newer, and writes it. Then `variance select` names the test files a change
did not reach, and `variance covering` names the tests that ran a function.

## Try it

The CLI is a Node package, so you need Node 22.15 or newer. Install it at the
repository root:

```bash
npm install --save-dev @variance-authority/cli
```

Declare the suite in `variance.config.json` at the repository root. The files
in `before` are ones no test reads, so a change to any of them runs every test:

```json
{ "suites": { "unit": { "kind": "unit", "before": ["pyproject.toml", "requirements.txt", "conftest.py"] } } }
```

Commit this setup, `package.json` and the lockfile included: a run made before
the commit is not used to select. Then record the whole suite once, from the
directory pytest runs in. What follows `--` goes to pytest:

```bash
npm exec -- variance python --suite unit -- tests/ -q
```

It exits `0` when every test passed and `1` when one failed. After a run
narrowed by `-k`, `-m` or a node id, `variance select` keeps the test files that
ran only in part, until a run takes each of them whole.

Now change a function and hand pytest the files to leave out, through its own
`--ignore`, from the repository root:

```bash
pytest tests/ -q $(npm exec -- variance select --suite unit --since origin/main | sed 's/^/--ignore=/')
```

## What you get

### Leave out the test files a change did not reach

pytest does not leave files out itself; `variance select` names them.

`variance select` prints a skip list, never a run list: on stdout, one test
file per line, relative to the repository, the files the change did not reach.
On stderr it prints one summary, such as `skipping 212 of 240 test files
recorded whole: none covered a changed line; a test file this record does not
hold runs when it imports a changed file.` An empty list means every test file
runs.

### Ask which tests ran a function

```bash
npm exec -- variance covering --file pkg/calc.py --function add
```

```text
1 named test covered function add of pkg/calc.py:
  tests/test_calc.py — 1/2
    tests/test_calc.py::test_add
```

A method or nested function is a region of its own, named by its scope, such as
`Calc/twice/inner`. [What a function is](python-reference.md#what-a-function-is)
says what else counts.

## Not yet

- A pytest plugin that leaves files out itself: `--ignore`, as above, does it.
- Skipping cases inside a kept file.
- Shard placement by recorded time.
- [Test stories](test-stories.md) and visual review.

## Go further

- [The pytest reference](python-reference.md): how CPython reports the lines, and what the command writes.
- [When a left-out pytest test could still have failed](python-reference.md#when-a-left-out-test-could-still-have-failed), and what `before` closes.
- [The `select` command](cli-reference.md#select-what-your-own-runner-may-skip): every format and what stderr says.
- [Supported frameworks](supported-frameworks.md) puts pytest beside every other runner.
