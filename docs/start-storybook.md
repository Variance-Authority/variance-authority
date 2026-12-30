# Compare Storybook stories against approved screenshots

Story ids already name your UI states, and `storybook-static/index.json` already
lists every one. This page turns that list into screenshots you approved —
build, run, review, accept, rerun — and a story whose pixels move afterwards is
reported by the component that changed and its `file:line`.

Use this path when Storybook already owns mounting, decorators, play functions
and readiness. Those stay with Storybook; nothing here re-implements them.

## What you get that you do not have now

Storybook's Vitest addon, `@storybook/addon-vitest`, runs each story and its
play function as a test in a browser. It keeps no approved screenshots, so a
visual change nobody wrote an assertion for goes through green. Chromatic stores them and renders and reviews in its
own cloud.

Here:

- **Rendering, the images and the review surface are yours.** Pixels are made by
  a browser you launched or a renderer you host, and the approved images are
  kept by your repository or by its CI cache.
- **A changed region resolves to a component and a source line.** The report
  groups a red run by what caused it rather than by which story showed it, and
  points at the declaration in your own tree. [Attribution](attribution.md) is
  that chain.
- **A story can be skipped because nothing reached it.** `variance run --since`
  skips a story whose approved image records none of the components your diff
  touched — decided from what the last run actually rendered, not from a module
  graph. See [test selection](selecting.md).
- **A difference can be distinguished from a flake.** [Parting](parting.md)
  reads two renderings of one story and names the input that changed, or reports
  that every input agreed and the output changed anyway.

[Comparison](compare-visual-review.md) sets the four hosted products side by side.

## Before you collect

Build the Storybook you want to compare. A served development Storybook also
works, but this first loop reads `storybook-static/index.json`.

```bash
npm install --save-dev @variance-authority/cli @variance-authority/storybook-collector
npx playwright install chromium
```

Playwright's browser binaries do not arrive with an `npm install`, which is what
the second command is for.

## Point the collector at the build

The collector is the module that discovers your stories and captures them. Write
it once. Replace `src` if your components are declared somewhere else:

```js
// variance/storybook.mjs
import { storybookCollector } from '@variance-authority/storybook-collector';

export default storybookCollector({
  source: { dirs: ['src'] },
});
```

### `source.dirs`

A built Storybook ships bundled code. The browser can give the run the component
that produced an element, but not which file that component is written in, so
the collector scans your source tree instead and indexes where each component is
declared.

The value is a list of directory paths — not globs — resolved against the
directory you run `variance` from, or absolute. The scan reads `.tsx`, `.jsx`,
`.ts` and `.js`, and skips `node_modules`, `dist`, `storybook-static`, and any
path containing `.test.`, `.spec.` or `.stories.`.

Get it wrong in the large — a path that matches no source file at all — and the
run is refused, naming the directories it walked. Get it wrong in the small — a
package left out of the list — and the components declared there keep their
names in the report and resolve to no file.

### A story that is not ready when Storybook signals it is

Most stories are complete when Storybook emits `storyRendered`. A story that
keeps fetching or mounting after that signal needs a selector your application
attaches when it is genuinely done, keyed by Storybook story id:

```js
// variance/storybook.mjs
import { storybookCollector } from '@variance-authority/storybook-collector';

export default storybookCollector({
  ready: { 'checkout--deferred': '[data-testid="checkout-ready"]' },
  source: { dirs: ['src'] },
});
```

If the selector never appears, collection fails naming the story and the
selector, rather than photographing a spinner. React Suspense is handled without
a marker: the collector waits for every boundary under the story root to settle,
and reports a story still showing its fallback as not collected. Work an effect
starts is not waited for, and [content that loads late](late-content.md) shows
how to put it under Suspense instead.

### What a story declares about itself

A story states how it is read in `parameters.variance`, the same place it
already states its layout and its backgrounds. Storybook merges parameters from
`preview.ts` to the component's meta to the story, so a setting written once in
`preview.ts` covers every story, and one story can override it:

```js
// Chart.stories.jsx
export const Live = {
  parameters: { variance: { exclude: true } },
};

export const Dense = {
  parameters: { variance: { viewport: { colorScheme: 'dark' }, widths: [375, 1280] } },
};
```

| key | what it decides |
| --- | --- |
| `exclude` | `true` leaves the story out of the run. The report lists it under not observed, with the reason. |
| `viewport` | Any of `width`, `height`, `deviceScaleFactor` and `colorScheme`, laid over the run's `viewport`. The story keeps its subject id and its approved image. |
| `widths` | The story is read once at each width, as `<story id>@<width>`, and each width has its own approved image. Put `widths` in `preview.ts` when every story in a design system should be seen at every breakpoint. A component library usually leaves it out, and each story is read once. |

The collector reads these values when it reaches the story, from the file the
preview loads to show it, so no story file is imported before its story comes
up and each file's import is timed on the first story that needed it. Every
width is read on that same page: a story at three widths costs one visit, not
three. A key the collector does not recognise, or a value it cannot use, such
as a width written as `'1280px'`, leaves that story out of the run, and the
report names the key. Reading the story at the run's size would hide the
breakpoint you asked for. If the preview cannot give a story's parameters, the
run reads that story at the run's `viewport` and prints a warning saying its
parameters did not apply.

## Write the run config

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
  "fonts": [],
  "report": ".variance/report.json"
}
```

Unknown keys are refused by name, and paths resolve against this file's own
directory rather than the working directory.

| key | what it decides |
| --- | --- |
| `project` | The label this project's rows are filed under in a shared history store. Required even with no history configured, because rows written under a project nobody chose cannot be re-attributed later. |
| `profile` | What the run is *capable* of observing: `chromium` resolves computed style, layout and pixels; `jsdom` resolves structure, ARIA and declared style only, and paints nothing. A Storybook loop paints, so it is `chromium`. This is not the engine — that is `browser`, one of `chromium`, `firefox`, `webkit`, defaulting to `chromium`, and the `npx playwright install` above installs its binary. |
| `viewport` | `width` and `height` in CSS pixels, plus optional `deviceScaleFactor` (default `1`) and `colorScheme`, `light` or `dark` (default `light`). This is the size every story is read at unless the story's own `parameters.variance` sets another. |
| `timezoneId`, `locale` | The timezone a story's clock reads in and the language its dates and numbers are formatted for. Unset, every story reads in `UTC` and `en-US` rather than in the timezone and language of whichever machine ran it. Set once for the whole run. A story painted under another pair names the moved pair as the cause of what it reports, and a story that formats a date or a number moved its document too. Review and accept the affected ids individually ([the first loop](#run-the-first-loop)). |
| `retention` | `durable` compares against an image a previous run stored, and requires `baselines`. `ephemeral` renders both sides inside one run and keeps neither, and then `baselines` must be absent — a config that sets both is refused rather than silently storing nothing. |
| `subjects.kind` | `storybook` reads a built story index. The alternatives are `list`, where you write the subject ids down yourself, and `collector`, where the collector module discovers them. |
| `baselines.kind` | Where approved images live: `directory` is a folder of files that you commit or your CI cache keeps, `lfs` is files you commit through the Git LFS filter, `remote` is a deployment and a token with nothing in the repository. No default — see [baseline placement](placement.md). |
| `fonts` | Fonts this machine is asserted to have, each as `family/weight/style/hash`. The hash is of the font bytes and is yours to supply, because a page can ask whether a family resolves and can never read the file behind it. With `[]` you assert nothing, so two machines with different cuts of Inter produce the same identity, compare, and report the difference as a component regression. Naming them makes the fonts the named cause instead. `variance doctor` measures the asserted families and lists the ones it could not find. |
| `report` | Where `run` writes, and where `report` and `accept` read. Defaults to `.variance/report.json`. |

### Choose who keeps the baselines

`variance accept` writes approved images under `.variance/baselines`, and the next
run compares against what it finds there. The CI cache or git gives CI that
directory. A missing baseline gives `new` and leaves the candidate
awaiting approval, so an unexpected set of new subjects is a reason to check the
path and the checkout. If the store cannot be read, fix that error before
accepting anything.

On GitHub, let the CI cache keep them, so a reviewer accepts a change
[in the pull request](#running-this-in-ci) and no baseline enters git. Add `carry`
to `baselines` in the config:

```json
"baselines": { "kind": "directory", "root": ".variance/baselines", "carry": "actions-cache" }
```

and ignore the directory:

```gitignore
.variance/
```

CI and your laptop then have separate baselines. What you accept on your laptop
stays there, for your own runs. Merging the pull request that adds the workflow
accepts each stable story as `main` renders it. CI records those images, and later
pull requests compare against them.

To give CI, your teammates and your laptop the same files, keep the images in git:
leave `carry` out and commit them. The rest of
`.variance/` is a report and candidate images that every run writes again. Ignore
its contents rather than the directory, because git does not look inside an
ignored directory and would skip the approved images too:

```gitignore
.variance/*
!.variance/baselines/
```

## Run the first loop

Run `doctor` on the same machine or CI image that will execute the run, then
collect:

```bash
npm exec -- variance doctor --config variance.config.json
npm exec -- variance run --config variance.config.json
```

`doctor` opens a browser here, measures the asserted fonts inside it, and lists
which identities the baseline root stores images under and whether this
machine's is one of them. It makes no network calls, so a remote renderer or
store is reported as configured. If the browser cannot open, fix the
launch error before collecting. A different renderer identity is a warning.

The first successful durable run exits `0` and reports the stories as `new`.
Nothing moved, and an image nobody approved is not a pass either.

Render the HTML report beside the JSON report so its relative image links
resolve:

```bash
npm exec -- variance report --config variance.config.json --format html > .variance/report.html
```

Open it and look at the candidate — the screenshot this run just took. Copy the
subject id it shows; Storybook subject ids start with `story:`. For a story
whose Storybook id is `checkout--empty`:

```bash
npm exec -- variance accept --config variance.config.json story:checkout--empty
npm exec -- variance run --config variance.config.json
```

`accept` makes that candidate the image later runs compare against. The rerun
exits `0` and reports the story as `unchanged`.

### Accepting several hundred stories on day one

If the CI cache keeps your baselines, skip this step: the merge accepts the
stable stories. Look through the report before you merge.

Otherwise, review the images before approving them, even when every story is `new`.
Name the ids you checked. Use `--all` only if you intend to adopt every
eligible candidate in that report. Inspect any refusals. If you keep the
baselines in git, check the files before staging them.

For a repeated change, [accepting a shape](ignores.md#accepting-a-shape-instead-of-silencing-it)
limits approval to subjects where the selected differences cover the
whole change. The usual promotion checks still apply.

## Running this in CI

On GitHub, paint only in CI: keep the baselines in the runner's cache, and accept
by the tick in the pull request's comment, beside the pictures and the report.
[Baseline placement](placement.md#the-whole-job) prints the three workflow files.

If you [keep the baselines in git](#choose-who-keeps-the-baselines), use
[the job for git](placement.md#git) instead. Its comment has the pictures and the
report, and a reviewer accepts by running the workflow on the branch with
**accept** ticked.

The renderer records its engine build, platform, scale and fonts with the
baseline. A run that finds the baseline compares it across those changes
and reports the differing fields. A different environment can therefore
produce many differences at once.

With baselines in git you can also approve on your laptop. Keep its rendering the
same as CI's with one of these arrangements.

- run local and CI through the same pinned container image, and accept images
  from inside it; or
- set `"renderer": { "endpoint": "…" }` to one machine both use, which paints
  for both and owns the identity. It is mutually exclusive with `browser`, and
  it has no authentication of its own, so it belongs inside a network you
  control.

## Go deeper

Against a built Storybook, component names arrive minified: a run names the
cause `Ce` because the bundler renamed it and nothing in the browser keeps
the original name. Two decisions follow, and both are optional.

- **Keep component names in the build**, so the report prints `Button`. Vite 8
  spells it `build.rolldownOptions.output.keepNames`; Vite 7 and below spell it
  `esbuild.keepNames`.
- **Install `@variance-authority/jsx-source`**, if the report must point at the
  line the changed element is written on rather than the line its component is
  declared on. A development Storybook needs no instrumentation for this.

Then:

- [attribution](attribution.md) — how a changed region becomes a component and a
  `file:line`, and what each hop needs to succeed.
- [parting](parting.md) — which input changed between two readings, and how a
  flake is distinguished from an edit.
- [baseline placement](placement.md) — `directory`, `lfs` and `remote`, and what
  each costs.
- [test selection](selecting.md) — the top-level `source` block and
  `variance run --since`.
- [`@variance-authority/storybook-collector`](../packages/storybook-collector/README.md)
  — every collector option: `baseUrl` for a Storybook you already serve,
  `loading` for a fallback you mean to review, `readyTimeoutMs`, `roots`, and
  the rest.
