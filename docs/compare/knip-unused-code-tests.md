# Why Knip does not report code that only your tests use

Knip finds unused files, exports and dependencies in JavaScript and TypeScript
projects. By default it treats your test files as users of your code. This page
explains why a function that nobody ships can pass Knip's check, how production
mode finds it, and what to check before you delete it.

Written in December 2026 from public sources. Knip and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Test files are entry files

Knip starts from entry files and follows their imports. A project file that is
never found on the way is unused. [Entry
files](https://knip.dev/explanations/entry-files) come from defaults, from
`package.json`, and from plugins. The plugin for your test runner adds the test
files.

```ts
// src/legacy-price.ts
export function legacyPrice(n: number) { return n * 1.2; }

// src/legacy-price.test.ts
import { legacyPrice } from './legacy-price';
```

The application stopped using `legacyPrice` last year. The test still imports
it, so a plain `knip` run reports nothing. The test keeps the function in use,
and the function is the only reason for the test.

## Ask again without the tests

[Production mode](https://knip.dev/features/production-mode) leaves out tests,
stories and development scripts. Mark the patterns you ship with `!`:

```json
{
  "entry": ["src/index.ts!"],
  "project": ["src/**/*.ts!"]
}
```

```bash
npx knip --production
```

Now `src/legacy-price.ts` is unused. Run both modes, because they answer
different questions: the default run also covers your test helpers and build
scripts. If production mode lists a helper that only tests should use, exclude
its folder with a pattern such as `"!src/test-helpers/**!"`.

## Before you delete the file

Some findings are code that Knip could not connect. An import whose path is
computed when the program runs is one example, and the fix is to add that file
to `entry`.

Variance Authority has no command that lists unused exports, and
it does not remove code. It can add two facts about a file Knip named:

- `variance ask orient --roles src` sorts the files of a folder into
  production, test, support and loose ends, and names
  [the roots that lead to each](../agent-questions.md#route-from-the-evidence).
- `variance covering --file src/legacy-price.ts` names the recorded test cases
  that ran the file.

The second is useful when the cases are not the ones you expect. If only
`legacy-price.test.ts` ran the file, delete both. If a checkout test ran it too,
something loads the file in a way the imports do not show. Look for that before
you delete.

You need [a recorded run](../test-level-coverage.md) for the second command. It
is not proof that code is dead: code that no test ran may still run for your
users.

## Use Knip for the search

Knip is the tool for finding unused exports, files and packages, and for
failing CI when a new one appears. A recorded run is worth the setup here only
if you already have one, or if your project loads many files by computed paths
and you often doubt a finding.
