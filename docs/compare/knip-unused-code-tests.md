# Why Knip does not report code that only your tests use

Knip finds unused files, exports and dependencies in JavaScript and TypeScript
projects, yet it can report nothing about a function that you no longer ship and
that only its own test still imports. By default Knip treats your test files as
users of your code. Below are the reason such a function passes the check, the
way production mode finds it, and what to check before you delete it.

Written in December 2026 from public sources. Knip and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The test that keeps `legacyPrice` in use

Suppose the function is `legacyPrice`. The application stopped using it last
year, but its test still imports it:

```ts
// src/legacy-price.ts
export function legacyPrice(n: number) { return n * 1.2; }

// src/legacy-price.test.ts
import { legacyPrice } from './legacy-price';
```

A plain `knip` run reports nothing here, and the reason is where Knip starts. It
begins from entry files and follows their imports, and a project file that it
never finds on the way is unused. Those [entry
files](https://knip.dev/explanations/entry-files) come from defaults, from
`package.json`, and from plugins, and the plugin for your test runner adds the
test files. So Knip starts from `legacy-price.test.ts`, follows its import, and
arrives at `legacy-price.ts`. The test keeps the function in use, while the
function is the only reason for the test.

## Ask again without the tests

To find the function, Knip has to start from the code you ship and from nothing
else. [Production mode](https://knip.dev/features/production-mode) does that by
leaving out tests, stories and development scripts, once you have marked the
patterns you ship with `!`:

```json
{
  "entry": ["src/index.ts!"],
  "project": ["src/**/*.ts!"]
}
```

```bash
npx knip --production
```

Now nothing leads to `src/legacy-price.ts`, so it is unused. Production mode
does not replace the default run, which also covers your test helpers and build
scripts. The two answer different questions, so run both. If production mode
lists a helper that only tests should use, exclude its folder with a pattern
such as `"!src/test-helpers/**!"`.

## Before you delete the file

A file that Knip names may still be in use, because some findings are code that
Knip could not connect. An import whose path is computed when the program runs
is one example, and the fix is to add that file to `entry`. So the question
about `legacy-price.ts` is whether something loads it in a way that the imports
do not show.

Variance Authority has no command that lists unused exports, and it does not
remove code, but it can add two facts about a file Knip named:

- `variance ask orient --roles src` sorts the files of a folder into
  production, test, support and loose ends, and names
  [the roots that lead to each](../agent-questions.md#route-from-the-evidence).
- `variance covering --file src/legacy-price.ts` names the recorded test cases
  that ran the file.

The second is useful when the cases are not the ones you expect. If a checkout
test ran the file too, something loads it in a way the imports do not show, and
you should look for that before you delete. If only `legacy-price.test.ts` ran
it, the tests give no reason to keep it, but that is not proof that the code is
dead: code that no other test ran may still run for your users. Look for the
computed paths that could load it, and when there are none, delete both files.

That command needs [a recorded run](../test-level-coverage.md).

## Use Knip for the search

Knip is the tool for finding unused exports, files and packages, and for
failing CI when a new one appears. A recorded run is worth the setup here only
if you already have one, or if your project loads many files by computed paths
and you often doubt a finding.

For `legacyPrice`, the two Knip runs already show most of the answer. The
default run is silent because the test imports the function, and the production
run names the file because it finds no import from the code you ship. What is
left to check is an import that Knip could not follow.
