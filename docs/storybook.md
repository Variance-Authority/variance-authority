# Storybook

[Variance Authority](README.md) records, for each Storybook story, which lines
of your code the preview ran to show it: [test-level
coverage](test-level-coverage.md), kept per story rather than merged into one
report. Under Storybook the story is the test, and `variance run` is the runner
that shows each one. One addon in `.storybook/main.js` and one option on the
collector write the record. From it a run leaves out the stories your change did
not reach, a [test story](test-stories.md) shows the code one story ran in
order, and visual review compares what each story renders with approved images,
on your machine and in CI with no hosted service. This page takes each in turn
under Storybook: what it gives, what it needs beyond the addon, and what
Storybook does not get. Stories that already run as Vitest tests under
`@storybook/addon-vitest` are Vitest tests: [the Vitest page](vitest.md) covers
them.

## Record which tests ran each line

Install the collector and the CLI, and list the collector as an addon:

```bash
npm install --save-dev @variance-authority/storybook-collector @variance-authority/cli
npx playwright install chromium
```

```js
// .storybook/main.js
export default {
  stories: ['../src/**/*.stories.@(js|jsx|ts|tsx)'],
  framework: { name: '@storybook/react-vite', options: {} },
  addons: ['@variance-authority/storybook-collector'],
};
```

The addon places probes in your source as the preview is built: under Vite,
Rspack and Webpack 5 alike, after every compiler your build runs. It does so in
a dev server and in `storybook build --test`, and in no other build, so the
Storybook you publish stays as it is. Build the preview that records with
`--test`:

```bash
npx storybook build --test -o storybook-static
```

Then turn recording on in the collector module your run config names:

```js
// variance/storybook.mjs
import { storybookCollector } from '@variance-authority/storybook-collector';

export default storybookCollector({
  source: { dirs: ['src'] },
  tests: true,
});
```

The run config names that module and the built index:

```jsonc
// variance.config.json
{
  "project": "checkout-ui",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": {
    "kind": "storybook",
    "index": "storybook-static/index.json",
    "collector": "variance/storybook.mjs"
  },
  "baselines": { "kind": "directory", "root": ".variance/baselines" },
  "fonts": []
}
```

Run `variance run --config variance.config.json`. The run shows
each story in one preview, and the record keeps one row per story, named by its
file and its `title/name`, the coordinate you read in the sidebar. A story that
did not render still records what it ran, and never justifies leaving itself
out later. A `preview.js` that decides what renders belongs in `preconditions`
on `tests`, so that editing it runs every story. [Skipping stories nothing
touched](../packages/storybook-collector/README.md#skipping-stories-nothing-touched)
lists every option, and [write the run
config](start-storybook.md#write-the-run-config) every key of the run config,
including the approved images visual review compares against.

## Run only the tests a change reached

Add `--since` to the same command, and the run leaves out every story your
change did not reach:

```bash
variance run --config variance.config.json --since origin/main
```

Two things decide it: the components each story's approved image records, and,
with `tests: true`, the lines the record shows the story ran. A story the record
shows running a changed line is observed, whatever its image records. A story left
out is in the report with the reason:

```text
[not observed] story:checkout--summary
not affected by the diff against origin/main: none of its 4 components touched
```

The change is measured from the merge base of the ref and your working tree,
uncommitted edits included. [Running less of the suite](selecting.md) says how
the two records join, and [what a CI checkout
needs](selecting.md#what-a-ci-checkout-needs) for the same command in CI.

### Skip the cases a change did not reach

Does not apply: a story is already the case. Each story is recorded, kept and
left out on its own.

### Split the run across CI jobs

`variance run --shard k/n` places each story file on one job by the time its
stories took on the mainline's last run:

```bash
variance run --config variance.config.json --shard 2/3
```

A last job merges the shards' reports, fails any story no shard observed, and
publishes the times the next build splits by. With
[`Variance-Authority/action`](https://github.com/Variance-Authority/action) that
is a matrix job and one merge step, which [split stories and routes the same
way](sharding.md#split-stories-and-routes-the-same-way) prints whole.

### When a left-out test could still have failed

A story is left out only when the record shows it ran none of the code you
changed, and when the record cannot answer, nothing is left out. A preview built
before the edit is read against your checkout as it is now: a file whose text
changed since the build is recorded as not instrumented, so a change to it
observes every story that ran it.

The gap is the preview. `variance run` shows every story in one preview, so
the stories share one page and one module graph. Work a module does as it
evaluates is charged to every story the preview showed, so a change to it
observes all of them. A result the page cached for an earlier story is not
recorded for a later one, and a change to the function behind it can leave the
later story out: [a result a cache returned](selecting.md#a-result-a-cache-returned) says
what closes it. [What a skipped test promises](selection-safety.md) states the
rule for every runner.

## Read what one test did

Name the stories with `--subjects` and set `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_STORY=1 variance run --config variance.config.json --subjects "story:cart--empty"
variance story --file src/cart.stories.tsx --name "Cart/Empty"
```

`variance` is the CLI, `@variance-authority/cli`. The test story lists the calls
of your code the preview made to show that story, in order, with the branches
each one took and what it printed. `--name` is the story's title and name.
[Test stories](test-stories.md) shows how to read one and compare two.

The same record answers questions in [test-level
coverage](test-level-coverage.md): which stories walk this branch.

## Add visual review

The collector you set up above is also the way into visual review. Every
`variance run` paints each story, compares it with its approved image, and
reports a changed region with the component that drew it and the `file:line`
where that component is declared. Storybook keeps mounting, decorators, play
functions and readiness; nothing here does them again.

[Compare Storybook stories against approved screenshots](start-storybook.md)
sets it up: build, run, accept, run again. Visual review alone works without
the recording: leave the collector out of `addons` and `tests: true` off, and
every story is compared, none left out.

## What Storybook does not get

- Recording from a build without `--test` or a dev server: the Storybook you
  publish gets no probes.
- Recording inside `@storybook/addon-vitest`: that run is a Vitest run, and
  [the Vitest seam](../packages/sense/README.md#cut-a-vitest-run-down-to-a-diff)
  records it where you configured one.
- The line of each element from `@variance-authority/jsx-source` under Webpack
  or Rspack: it is a Vite plugin.

[Supported frameworks](supported-frameworks.md) puts Storybook beside every
other runner.
