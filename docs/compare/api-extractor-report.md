# API Extractor's report: what `.api.md` changes for, and what it misses

API Extractor writes the public API of a TypeScript package into one Markdown
file that you commit. When a pull request changes the API, the file changes, and
a reviewer sees it. A breaking change that keeps the same types leaves the file
untouched.

Take a function `parse`, which turns a text into a `Config`, and two edits to
it. One adds a second argument. The other makes an empty string throw an error,
where it used to return the defaults. The report shows only the first.

Written in December 2026 from public sources. API Extractor and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The second argument reaches a reviewer

The report is `etc/<package>.api.md`, and for the first edit its diff is small
and readable:

```diff
 // @public
-export function parse(text: string): Config;
+export function parse(text: string, options: ParseOptions): Config;
```

Every caller must now pass `options`, and the reviewer can see that without
opening the implementation, as long as the committed file matches the code. The
[report tutorial](https://api-extractor.com/pages/overview/demo_api_report/)
describes two ways to run the tool, which together keep it so:

- On your machine, `api-extractor run --local` updates the file.
- In CI, `api-extractor run` fails when the file does not match the code.

So when that check is required, a pull request that changes the API has to
commit a changed report, and you can set a branch policy that asks for an
owner's approval whenever an `.api.md` file is in the pull request.

## The empty string does not

The second edit stays inside the function:

```diff
 export function parse(text: string): Config {
-  if (text === '') return defaults;
+  if (text === '') throw new Error('empty config');
   return read(text);
 }
```

The report contains signatures and release tags, but no function bodies, so it
is the same after this edit and CI passes that check, although a program that
passed an empty string now stops. Types describe the shape of a result, and the
shape is still `Config`. That leaves this one for a test to catch, and only if
some test calls `parse` with an empty string.

## Find out whether a test ran the `throw`

Variance Authority records which code each test case ran. On a branch, this
lists the changed regions, the cases that ran each one, and the regions that
none ran:

```bash
npm exec -- variance covering --since origin/main
```

When a changed line in a public function has no case, that is a reason to
[ask for a test](../agent-code-review.md#ask-the-record-what-covered-the-change)
before the release. When it has cases, read them, because one of them should now
fail or have a new expectation. If none does, no recorded test checks that
behaviour.

This needs a recorded run of your tests, and it does not read signatures, so the
first edit still needs the report. Variance Authority can compare the
[entry points and exported names](../how-to-check-public-api.md) of a package
between two versions, but that reports a removed export, not a changed
parameter such as `options`.

## When to begin with the report

If you publish a typed library, begin with the report. It covers every consumer,
including those whose use you never tested.

| Change | API report | Recorded tests |
| --- | --- | --- |
| Export removed | In the diff | Only if a test used it |
| Parameter added | In the diff | Only if a test runs it |
| Other result, same type | No | Shows whether a test ran the line |

Add the second check for functions whose behaviour people depend on, such as
parsers and formatters. For `parse`, the new argument is in the second row,
where the report shows it in the diff. The new `throw` is in the third, where an
unchanged `.api.md` says only that the signature is the same.
