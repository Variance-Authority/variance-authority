# Review coverage on every pull request

A library on GitHub, tested under any of the [supported
frameworks](supported-frameworks.md), can get
one comment on each pull request that names the changed functions no test ran
and what the change stopped running that its main branch ran. The comparison with the main branch is kept between
runs in the GitHub Actions cache, and a badge on the README is one more line.
Your workflow names your test command and one action.

## Record your tests

The comment reads which functions each test ran, which your tests record when
their configuration is wrapped. Install the recorder and the command line that
reads what it records, with your package manager:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
pnpm add --save-dev @variance-authority/sense @variance-authority/cli
yarn add --dev @variance-authority/sense @variance-authority/cli
```

Keep the configuration you have and wrap what it exports; do not add a second
file beside it, which Jest refuses. A `jest.config.js` in CommonJS:

```js
// jest.config.js
const { withTestSelection } = require('@variance-authority/sense/jest');

module.exports = withTestSelection({
  preset: 'ts-jest',
  testEnvironment: 'node',
});
```

A `preset` and a `transform` with its own options stay as they are: the wrap
keeps each transformer, on the same pattern with the same options, and wraps
it. In a `jest.config.mjs` or `jest.config.ts`, import `withTestSelection` and
wrap the default export the same way. Vitest and Rstest wrap theirs:

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { withTestSelection } from '@variance-authority/sense/vitest';

export default withTestSelection(defineConfig({ test: {} }));
```

```ts
// rstest.config.ts
import { defineConfig } from '@rstest/core';
import { withTestSelection } from '@variance-authority/sense/rstest';

export default defineConfig(withTestSelection({}));
```

Under Playwright the package is `@variance-authority/playwright-test` in place of
`@variance-authority/sense`, and its README shows [the wrap and the
fixture](../packages/playwright-test/README.md#leave-out-the-specs-a-change-did-not-reach).

Then name the tests in `variance.config.json` at the repository root. `unit` is
the name the workflow uses for them, and `"carry": "actions-cache"` keeps what
they ran in the GitHub Actions cache between runs. [Choose by your
situation](record-lifecycle.md#choose-by-your-situation) says when to use a share
instead:

```json
{
  "suites": { "unit": { "kind": "unit", "carry": "actions-cache" } }
}
```

In CI the action keeps its working files, the review and what each push ran,
under `.variance/` in the checkout. Add `.variance/` to your `.gitignore`, so
those files are never committed from a checkout where they were made.

## Check it on your machine

The CLI needs Node 22.15 or newer, on your machine as in CI. Raise only the Node
you run: `.nvmrc`, and `node-version` in the workflow. Leave `engines` in
`package.json` alone; it says what your library asks of its users. Run your
tests once with your usual command, then name a source file they import, in
place of `src/index.ts`:

```bash
npm exec -- variance covering --file src/index.ts
```

Look for `unit (unit):` and the named tests that reached your file. If
`unit` is missing, check the suite name, the cache you're reading and
whether the wrapped run wrote a record there. The default cache is
`node_modules/.cache/variance-authority`. If the suite appears without
named cases, check whether the runner recorded individual cases.

## Add the job

This is the whole workflow, for npm. `test` is the command you run your tests
with — `npx vitest run`, `npx jest`, `npx rstest run` or `npx playwright test`;
the workflow shows Jest. If you already have a test job,
replace its test step with the action rather than adding this workflow beside
it, or your tests run twice. When that job runs a matrix of Node versions, keep
it as it is and add the `review` job beside it, once, in the same workflow:

```yaml
name: tests
on:
  push:
    branches: [main] # your default branch: master, if that is its name
  pull_request:

jobs:
  review:
    runs-on: ubuntu-latest
    permissions:
      contents: read # the checkout, and nothing it could write with
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0 # the review reads the change from where it starts
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24 # the CLI needs 22.15 or newer
      - run: npm ci
      - uses: Variance-Authority/action/review@v1
        with:
          suite: unit
          test: npx jest
          comment: 'false' # hand the review to the job below

  post:
    needs: review
    if: ${{ !cancelled() && needs.review.result != 'skipped' }}
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write # the comment
    steps:
      - uses: Variance-Authority/action/review@v1
        with:
          from: variance-review
```

By default, the action runs the full suite on a push to the default branch
and saves the record every pull request compares with. On a pull request it
[selects the affected test files](cache.md#in-ci) and saves what ran for the
next push of the same pull request. A failing test still gets its comment,
then fails the job with the test's exit code.

Two jobs, because the first runs the pull request's code: a test, or a package
it installs, can read whatever token its job holds, and GitHub stops what a
step left running only when the job ends. So that job can read and nothing more,
and the `post` job, which checks nothing out and runs no code of the pull
request, holds the write token and posts what the first handed it.

`test` and the install step are your own; the action installs nothing, so
whatever your tests need first, such as a build, is a step before it. Keep the
steps that set up your package manager, such as `pnpm/action-setup` and
setup-node's `cache:`. With pnpm, run `pnpm install --frozen-lockfile` and set
`test: pnpm exec` and your runner's command, such as `pnpm exec vitest run`; with
Yarn, `yarn install --immutable` (`--frozen-lockfile` on Yarn 1) and `test: yarn`
and the same command, such as `yarn jest`.

## The first runs

Until your default branch has run the job once, the comment says it has
nothing to compare with, and still names the changed functions this run's tests did not
reach. Merge the workflow, let the default branch run it, and the next pull request
compares with that record. On a push there is no pull request, so the review
goes to the job's summary.

A pull request from a fork gets a token that cannot comment. The review is
still in the job's summary, and the `post` job warns rather than fails.

## Require it, or show a badge

Both are inputs of the `review` job's step:

```yaml
- uses: Variance-Authority/action/review@v1 # in `review`
  with:
    suite: unit
    test: npx jest
    comment: 'false'
    fail-on-uncovered: 'true'
    badge: 'true'
```

`fail-on-uncovered` fails the `review` job, after it hands the review on, when a changed function
holds code no test ran. Name the `review` job as a required check in your branch rule, and
such a pull request cannot merge until a test runs it.

To see what [test selection](selecting.md) would skip before it skips
anything, put `npx --no-install variance trial run --suite unit --` in front of
the command in `test`: pull requests run every test, and
[the trial's report](selection-safety.md#try-it-before-it-skips-anything) says
what selection would have missed.

On every push to the default branch, `badge` publishes the share of regions
your tests ran. A region is a function, a branch or a run of statements with
no decision in it. The percentage can be above or below line coverage.
The action replaces one file at the Git ref `refs/badge/<default-branch>` for
a [shields.io](https://shields.io/badges/endpoint-badge) endpoint badge. The
`review` job counts the figure and hands it on; the `post` job pushes it, so give
that one `contents: write` beside `pull-requests: write`. Put the badge in your README
with your owner, repository and default branch:

```markdown
[![regions run](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2F<owner>%2F<repo>%2Frefs%2Fbadge%2F<default-branch>%2Fregions-run.json)](https://github.com/<owner>/<repo>/actions)
```

The badge is for a public repository: shields.io cannot read a private one.

## Go deeper

- [The review action's reference](https://github.com/Variance-Authority/action#reviewing-a-project-with-only-unit-tests)
  holds every input, and the recipe for a suite shared between jobs.
- [Compare coverage services](compare-coverage.md) says what the comment
  counts and what it does not replace.
- [Run the tests an edit needs](test-an-edit.md) uses the same record to skip
  the tests a change did not reach.
