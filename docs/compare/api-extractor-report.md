# API Extractor's report: what `.api.md` changes for, and what it misses

API Extractor writes the public API of a TypeScript package into one Markdown
file that you commit. When a pull request changes the API, the file changes, and
a reviewer sees it. This page explains the approval flow, and the kind of
breaking change that leaves the file untouched.

Written in December 2026 from public sources. API Extractor and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## How the approval works

The report is `etc/<package>.api.md`. The [report
tutorial](https://api-extractor.com/pages/overview/demo_api_report/) describes
two ways to run the tool:

- On your machine, `api-extractor run --local` updates the file.
- In CI, `api-extractor run` fails when the file does not match the code.

So nobody can change the API without committing a changed report. You can then
set a branch policy that asks for an owner's approval whenever an `.api.md` file
is in the pull request.

A changed signature makes a small, readable diff:

```diff
 // @public
-export function parse(text: string): Config;
+export function parse(text: string, options: ParseOptions): Config;
```

Every caller must now pass a second argument. The reviewer can see that without
opening the implementation.

## The same signature, another result

The report contains signatures and release tags. It does not contain function
bodies. Take this change:

```diff
 export function parse(text: string): Config {
-  if (text === '') return defaults;
+  if (text === '') throw new Error('empty config');
   return read(text);
 }
```

The report is the same, and CI passes that check. A program that passed an empty
string now stops. Types describe the shape of a result, so only a test can catch
this one, and only if some test calls `parse` with an empty string.

## Check that a test ran the changed line

Variance Authority records which code each test case ran. On a
branch, this lists the changed regions, the cases that ran each one, and the
regions that none ran:

```bash
npm exec -- variance covering --since main
```

For a public function, a changed line with no case is a reason to
[ask for a test](../agent-code-review.md#ask-the-record-what-covered-the-change)
before the release. A line with cases is a reason to read them: one of them
should now fail or have a new expectation. If none does, no test checks that
behaviour.

It does not read signatures. It can compare the
[entry points and exported names](../how-to-check-public-api.md) of a package
between two versions, and that reports a removed export but not a changed
parameter. It also needs a recorded run of your tests.

## Which check for which risk

| Change | API report | Recorded tests |
| --- | --- | --- |
| Export removed | In the diff | Only if a test used it |
| Parameter added | In the diff | Only if a test runs it |
| Other result, same type | No | Shows whether a test ran the line |

If you publish a typed library, begin with the report. It covers every consumer,
including those whose use you never tested. Add the second check for functions
whose behaviour people depend on, such as parsers and formatters.
