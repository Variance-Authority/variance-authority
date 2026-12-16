# Two ways to keep a test record in Python

[pytest-testmon](https://testmon.org) has been choosing which Python tests to run since long before we started. It records which code each test executes, and after an edit it runs the tests that executed the changed code. [Variance Authority](../README.md) is built on the same idea. We gave both the same six edits. On Python, testmon's answers were more precise than ours.

## The target: a small library with one busy file

[itsdangerous](https://github.com/pallets/itsdangerous) signs data so that you can give it to somebody you don't trust and check it when it returns. It has 297 tests in 5 test files, and most of them run `signer.py`. That makes it a good place to ask whether a tool can tell two edits in one busy file apart.

## Six edits

| Edit | testmon | variance |
| --- | --- | --- |
| A comment inside `derive_key` | no tests | 4 of 5 files |
| The code of `derive_key` | 272 tests | 4 of 5 files |
| A class attribute, `default_key_derivation` | 289 tests, 1 failed | 4 of 5 files |
| The return value of `validate` | 9 tests | 2 of 5 files |
| The timestamp function | 94 tests | 2 of 5 files |
| A docstring | no tests | no files |

The columns use different units, and that is the main finding. testmon lives inside pytest, so it picks individual tests. variance names files, which you give to the runner. For the `validate` edit, testmon ran nine tests. The two files that variance named contain many more.

With five test files there is also little room to show anything else. On a suite of thousands of files, a list of files is a reasonable unit. On this one it is blunt.

## The comment

The first row shows a difference in method.

testmon stores a checksum for each block of code, computed from the parsed code. A comment does not change the parsed code, so the checksum matches and nothing runs.

For Python, variance reads the diff and charges every test that ran the changed lines. A comment between two lines of a function counts as a changed line of that function. For JavaScript and TypeScript, variance does compare the code with comments left out. [For Python it does not](../python-reference.md). testmon gets this right and we do not.

## The class attribute

The third row is the one that worries people who select tests by function:

```python
class Signer:
    default_key_derivation: str = "django-concat"
```

Nobody calls this line. It runs once, when the module is imported, before any test starts. A tool that thinks only in functions called by tests can conclude that nothing depends on it.

Both tools handled it. testmon treats the module's own level as a block that every test using the module depends on. It ran 289 tests, and one of them caught the changed default. variance named the four files that load the module. If you evaluate any tool of this kind, try this edit first.

## Compared with what?

There is a second difference that the table does not show.

testmon compares the files on disk with its own database. It doesn't ask what a commit is. Edit, run, edit, run: each run does what is needed since the last one, and a test that failed stays selected until it passes. For one person at one machine, that is a pleasant way to work, and it's hard to misuse.

variance compares two states of a git repository, with a record from some known commit. This is more to set up. It suits CI, where a fresh machine asks "what does this branch need, compared with main?" and has no history of its own.

```mermaid
flowchart TD
  accTitle: What each tool compares an edit with
  F["files on disk now"] --> T["testmon: its database,<br/>from your last run"]
  F --> V["variance: a commit,<br/>and the record made there"]
  T --> A["tests to run, and those still failing"]
  V --> B["test files that ran the changed lines"]
```

testmon's database can be copied to CI, and people do that. Our record can be used locally. Each is most comfortable where it started.

## What testmon does better

- **It picks tests, not files**, and ignores a comment in Python.
- **There is almost nothing to set up.** Install it, and run `pytest --testmon`.
- **It reruns failures until they pass**, without being asked.
- **Its limits are well understood.** It [explains its method](https://testmon.org/blog/determining-affected-tests/), and inherits what coverage.py can and cannot see.

For a Python project, and above all for the loop on your own machine, use testmon. We would.

variance makes sense for Python when Python is one part of a repository. The same record and the same questions then cover the TypeScript next to it, including [which tests ran this function](../python.md), which is useful to ask even when you don't want to select anything.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- itsdangerous at `672971d`, Python 3.15.2, pytest 9.2.0, pytest-testmon 2.4.2. variance 0.39.0, built from source.
- Each tool recorded all 297 tests passing before the first edit. Each edit was made alone and reverted.
- We compared selections, not time. The whole suite runs in about a second, so nobody needs to select tests here. It was chosen because you can check every row by reading.
