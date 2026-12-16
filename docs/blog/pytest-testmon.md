# Two ways to keep a test record in Python

[pytest-testmon](https://testmon.org) has been choosing which Python tests to run since long before we started. It records which code each test executes, and after an edit it runs the tests that executed the changed code. [Variance Authority](../README.md) is built on the same idea. We gave both the same seven edits. On Python, testmon selected fewer tests in five of them and never more. If your project is only Python, we would start with testmon. Variance Authority makes sense when Python is one language of several in a repository.

## The target: a small library with one busy file

[itsdangerous](https://github.com/pallets/itsdangerous) signs data so that you can give it to somebody you don't trust and check it when it returns. It has 297 tests in 5 test files, and four of the five use `signer.py`. Can a tool tell two edits in that one file apart? Six of our seven edits are there.

## Seven edits

testmon lives inside [pytest](https://docs.pytest.org) and picks individual tests. Variance Authority names test files, which you give to the runner. So that the columns can be compared, the last one counts the tests inside the files that Variance Authority named.

| Edit | testmon | Variance Authority | Tests in those files |
| --- | --- | --- | --- |
| A comment inside `derive_key` | none | 4 of 5 files | 289 |
| The code of `derive_key` | 272 tests | 4 of 5 files | 289 |
| A class attribute, `default_key_derivation` | 289 tests | 4 of 5 files | 289 |
| The return value of `validate` | 9 tests | 2 of 5 files | 118 |
| The docstring of `validate` | 9 tests | 2 of 5 files | 118 |
| `get_timestamp`, in `timed.py` | 94 tests | 2 of 5 files | 231 |
| The docstring of a property that no test runs | none | none | 0 |

The `validate` rows show the unit. Nine tests run that function, and the two files that contain them hold 118. A file is the smallest thing Variance Authority selects, so the more tests a file holds, the more of them run for nothing.

## The comment and the docstring

testmon stores a checksum for each block of code, computed from the parsed code. A comment is not in the parsed code, so the checksum matches and nothing runs. A docstring is in the parsed code, because a program can read it, so testmon runs the nine tests.

For Python, Variance Authority reads the diff and charges every test that ran the changed lines. A comment between two lines of a function counts as a changed line of that function. For JavaScript and TypeScript, Variance Authority does compare the code with comments left out. [For Python it does not](../python-reference.md). testmon gets this right and we do not.

## The class attribute

People who select tests by function worry about this one:

```python
class Signer:
    default_key_derivation: str = "django-concat"
```

Nobody calls this line. It runs once, when the module is imported, before any test starts. A tool that looks only at functions called by tests could conclude that nothing depends on it.

Both tools handled it. testmon has a block for the code outside functions, and every test that uses the module depends on that block. It ran 289 tests, and one of them caught the changed default. Variance Authority charges the lines a module runs on import to every test that ran a function of that module, and named the four files that hold the same 289 tests. Its rule has a hole: a test that only reads such a value, and runs no function of the module, [can be left out](../python-reference.md#when-a-left-out-test-could-still-have-failed). If you evaluate any tool of this kind, try this edit first.

## Compared with what?

testmon compares the files on disk with its own database. It doesn't ask what a commit is. Edit, run, edit, run: each run does what is needed since the last one, and a test that failed stays selected until it passes. That fits one person at one machine.

Variance Authority compares two states of a git repository, with a record made at a known commit. This is more to set up. It fits CI, where a fresh machine asks what a branch needs compared with main, and has no history of its own.

```mermaid
flowchart TD
  accTitle: What each tool compares an edit with
  F["your files now"] --> T["testmon: its database,<br/>updated by your last run"]
  F --> V["Variance Authority: a commit,<br/>and the record made there"]
  T --> A["tests that ran a changed block,<br/>and those still failing"]
  V --> B["test files that ran<br/>a changed line"]
```

Neither is limited to that. testmon's database is a file that CI could keep, and Variance Authority's record can be used on your machine. We tried neither in CI.

## What testmon does better

- **It picks tests, not files**, and ignores a comment in Python.
- **There is almost nothing to set up.** Install it, and run `pytest --testmon`.
- **It reruns failures until they pass**, without being asked.
- **It explains itself.** Its [description of the method](https://testmon.org/blog/determining-affected-tests/) is worth reading even if you never install it. It is built on [coverage.py](https://coverage.readthedocs.io), and inherits what coverage.py can and cannot see.

## When Variance Authority makes sense for Python

If the repository also holds TypeScript, Java or another language that Variance Authority records, one record format and one set of commands cover all of them. You can also ask a question without selecting anything:

```bash
variance covering --file src/itsdangerous/signer.py --function Signer/validate
```

It lists the tests that ran that function. [The Python guide](../python.md) shows how to record a suite.

## How this was run

Run on 16 December 2026.

- itsdangerous at `672971d`, Python 3.15.2, pytest 9.2.0, pytest-testmon 2.4.2. Variance Authority 0.39.0, built from source.
- Each tool recorded all 297 tests passing before the first edit. Each edit was made alone and reverted.
- We compared selections, not time, and did not try either tool in CI. The whole suite runs in about a second on an Apple M4 Max, so nobody needs to select tests here. It was chosen because you can check every row by reading.
