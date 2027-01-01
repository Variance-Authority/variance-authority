# Run visual review from the command line

Use the [CLI](../packages/cli/README.md) to review exactly the capture
your collector produced. Check the machine with `doctor`, capture the
subjects with `run`, inspect the saved `report` and `accept` the ids you
reviewed. A second run checks the stored baseline.

This page assumes you already have a **collector** — the module that mounts each
UI state and signals when it is ready to be captured. The CLI never navigates,
logs in, or starts your application; that boundary is the collector's. If you do
not have one, pick the shipped adapter for the harness you already run —
Storybook, Playwright, served routes, Vitest, Jest or Rstest — from [the
first-observation guide](start.md), and come back here for the review loop.

## Confirm the collector's shape

A **subject** is one named UI state you asked for and can ask for again — one
story, one route at one viewport, one component mounted in a test — captured and
compared under an id you choose, such as `checkout/empty`.

The module named by `subjects.collector` must default-export a factory the CLI
calls once per run. Its signature is
`(context: CollectorContext) => Promise<Collector>`, and the object it returns
owns three methods:

```js
// variance/collector.mjs
import { openHarness } from './harness.mjs';

export default async function collector(context) {
  const harness = await openHarness();

  return {
    // Every subject this run will look at, plus the ones this source refuses up
    // front, with a reason each. `context.plan` is the plan the CLI already
    // built from `subjects.ids` or from a Storybook index.
    async plan() {
      return context.plan;
    },
    // One subject: `{ ok: true, document }`, or `{ ok: false, because }` — a
    // refusal carrying a sentence, so the run reports the subject as failed
    // instead of dropping it silently.
    async collect(subject) {
      return harness.collect(subject);
    },
    // Once, after the last subject and before the report is assembled.
    async close() {
      await harness.close();
    },
  };
}
```

`Collector`, `CollectorContext`, `Plan`, `PlannedSubject`, `Collected` and
`SubjectSource` are type-only exports of `@variance-authority/cli`. A module
whose default export is not a function is refused by path before anything is
collected.

Two optional methods are worth knowing about: `collectAlone(subject)` lets the
run re-read a changed subject in a world nothing else has touched, and
`callSites` resolves a changed region to the call site that drew it.

## Start the application the collector talks to

The CLI reads no URL. Nothing in `variance.config.json` names an origin, a port,
or a server, so start whatever your collector talks to before you run anything,
and let the collector own the address:

- your own collector connects to the application however its code already
  does — an environment variable, a fixed loopback port, a harness it starts
  itself;
- [`@variance-authority/storybook-collector`](../packages/storybook-collector/README.md)
  takes a `baseUrl` option for a Storybook that is already served, and otherwise
  serves the directory `subjects.index` sits in on a loopback port for the run;
- [`@variance-authority/route-collector`](../packages/route-collector/README.md)
  takes full absolute URLs per subject in `routes`, or a `sitemap` URL, or a
  built `directory` it serves itself.

The same goes for readiness. A subject's **ready condition** is the collector's
declaration of when that state has finished settling — for the shipped adapters
a CSS selector per subject id, under a `ready` option with a `readyTimeoutMs`
budget; for your own collector, whatever your harness already waits on. The CLI
does not invent one, and a ready condition that never comes true is reported
as a collection failure for that subject rather than captured early.

## Write the config

```bash
npm install --save-dev @variance-authority/cli
npx playwright install chromium
```

```json
{
  "project": "checkout-ui",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": { "kind": "list", "ids": ["checkout/empty"], "collector": "variance/collector.mjs" },
  "baselines": { "kind": "directory", "root": ".variance/baselines" },
  "fonts": [],
  "report": ".variance/report.json"
}
```

The filename is a default, not a rule: `--config` takes any path, and
`variance.config.json` is what it falls back to. Relative paths *inside* the file
resolve against the file's own directory, not the working directory, so the
config can live anywhere as long as it sits in a fixed place relative to the
collector, the baselines and the report. Unknown keys are refused by name.

| key | what it decides |
| --- | --- |
| `project` | the name rows are filed under in a shared history service. Required even with no `history` configured, because rows written under a name nobody chose cannot be re-attributed later. |
| `profile` | how much of the page is observed: `chromium` for a full render, or `jsdom` for structure only, with no layout engine and no animation clock. Not the same choice as `browser`, which names the engine that paints — `chromium` (the default), `firefox` or `webkit`. |
| `viewport` | `width` and `height`, plus optional `deviceScaleFactor` (default `1`) and `colorScheme` (default `light`). The scale factor is part of the identity a baseline is stored under, so a run at another scale names the scale as the cause of what it reports. Size and colour scheme are not: changing either compares against the same baseline and reports `changed` with no identity moved. |
| `timezoneId`, `locale` | The timezone the page's clock reads in and the language it formats dates and numbers for, as an IANA timezone and a BCP 47 tag. They default to `UTC` and `en-US`, never the machine's, so one build formats one date the same way on your laptop and in CI. Change either and every subject names the moved recipe as the cause of what it reports; review each affected id before accepting it ([run, review, accept, rerun](#run-review-accept-rerun)). |
| `retention` | `durable` compares against a baseline image saved by an earlier run, and requires `baselines`. `ephemeral` compares two images produced inside the same run and keeps neither, and refuses `baselines`. |
| `subjects` | where subjects come from. See the three kinds below. |
| `baselines` | where approved images are kept: `directory`, `lfs` or `remote`. |
| `fonts` | the fonts this machine is asserted to have. |
| `report` | where `run` writes, and where `report`, `accept` and `serve` read. |

`subjects.kind` is the most consequential line in the file, and it has three
values. All three need a `collector`; what differs is who names the subjects:

| `subjects.kind` | who names the subjects | other keys |
| --- | --- | --- |
| `list` | the config. `ids` is an explicit array, and an empty one is refused. | `ids`, `collector` |
| `storybook` | a built Storybook's `index.json`, read as a file and never as a running server. | `index`, `collector`, `excludeTags` |
| `collector` | the module itself, from a sitemap, a crawl, or an inventory the application already publishes. | `collector` |

`collector` buys you a subject list you never have to keep in sync by hand, and
costs you a suite whose contents can change with no commit to approve: a page
that stops being published stops being watched. A run names the approved subjects
its plan did not contain, so the removal is reported — but after the fact, not as
a diff.

`baselines.kind` has three values, and the choice is yours because the three fail
in different directions:

| `baselines.kind` | where images live | keys |
| --- | --- | --- |
| `directory` | a folder of files that you commit or your CI cache keeps. | `root`, `path`, `records`, `carry` |
| `lfs` | files you commit through the Git LFS filter. | `root`, `pattern`, `path`, `records` |
| `remote` | a service, not committed; a run that cannot connect to it stops. | `endpoint`, `token` |

If git ignores `root` and no CI cache keeps it, every CI run reports every
subject `new` and none of them fails with an error. `path` names each
image under `root`, `{title}/{name}-{engine}` unless you set it, so a reviewer
reads the story or test from the file name. `records` moves the
`.json` records away from the images, which is what keeps a class name or a build
id from producing a diff on every edit that moved no pixel.
[Baseline placement](placement.md) covers the trade in full.

`fonts` lists font identities as `family/weight/style/hash` — for example
`"Inter/400/normal/sha256-abc"`. The hash is of the font's bytes and is yours to
supply, because a page can ask whether a family resolves and can never read the
bytes behind it. An empty array is a complete configuration and the run proceeds:
what you lose is font identity in the baseline key, and every subject gets an
`unverified-fonts` warning. Warnings are recorded and do not block the run, so
an empty `fonts` never turns the build red — it only means two machines can
agree on the identity while painting two different cuts of the same family.

## Check the machine

```bash
npm exec -- variance doctor --config variance.config.json
```

Run it in the same machine or CI image that will do the comparing. Doctor reports
on what your config selected, before the first expensive run:

- **config** — the file it read, and each setting that has a default, with the
  value in force and whether a file set it;
- **profile** — which one is configured;
- **renderer** — it actually launches one, and prints `available`,
  `NOT AVAILABLE` with the launch error, or `not checked` for a remote endpoint.
  Doctor makes no network calls, so a remote renderer, a remote baseline store
  and a history service are reported as configured, never as working;
- **identity** — the renderer, engine, platform and scale factor a baseline would
  be keyed under, and the fonts asserted into that key;
- **fonts** — it renders a probe document and reads back which asserted families
  came out missing. This never fails the command: a metric-compatible substitute
  is indistinguishable from the real file from inside a page, so doctor prints a
  known limit instead of a verdict;
- **baselines** — the kind, the identities already in the store, and
  `PAINTED ELSEWHERE` when nothing in it was painted by a machine like this one;
- **renders** — the size of the render cache and where it is;
- **cache** — the size of the rest of [the cache](cache.md), which entries the
  next prune removes and under which rule, and which it keeps because git or
  the process table could not answer. `variance prune` runs that prune now;
- **history** — configured or none.

A file that names none of `project`, `profile`, `viewport`, `retention` and
`subjects` opens no renderer: doctor prints `renderer: not checked` and the
config, cache, skills and typescript findings, and exits `0`. With no file at
all, and no `--config`, it does the same.

Doctor exits `2` for one finding: no renderer could be opened here. Read the
launch error it prints — usually an uninstalled browser binary or a missing
system library. A store painted elsewhere is a warning, not a refusal: a run
compares every subject against another machine's image and names the machine as
the cause of whatever moved. To keep the machine out of the diff, point
`renderer` at a machine running the identity the baselines were written under,
or switch to `retention: "ephemeral"`, where both images are painted in the same
run. Doctor compares identity digests, and the digest covers the recipe as well
as the machine: the stabilization and rasterization digests, which an upgrade of
variance-authority or a changed renderer option moves. A run's reason names the
fields that changed. Review each affected id before acceptance. Missing
fonts are warnings.

## Run, review, accept, rerun

```bash
npm exec -- variance run --config variance.config.json
```

If your collector returns one subject and the durable store is empty,
expect `1 new` and exit `0` on a complete run. Until you approve the
candidate, the next run still reports `new`.

Render the report as a page and open it:

```bash
npm exec -- variance report --config variance.config.json --format html > .variance/report.html
```

The redirect writes the HTML wherever you point it, and image paths inside the
page are relative to the JSON report — so write it into the same directory as
`report.json` and keep the image directory beside it when you copy the pair into
a CI artifact. The page needs no server and no account.

Open the HTML report and find the candidate by subject id. A changed
region can include a component and source location when the collector
supplied that evidence. On a first capture, inspect the candidate itself.

Check that the state has finished loading and shows the right data. If it
does, use the id on its card (`checkout/empty` here). Keep the reviewed JSON
and its files in place. A fresh run can overwrite them.

```bash
npm exec -- variance accept --config variance.config.json checkout/empty
```

Check for `[accepted] checkout/empty`. On a refusal, use the reason it prints.
If the files are missing, restore that run's files or review a new capture.

`accept` copies the image the reviewed run produced, together with its
**sidecar** — the `.json` written beside it recording that image's width,
height, document digest, renderer identity, missing fonts and component
hashes — into the baseline store. An unchanged document can then avoid
repainting. `accept` opens no browser. Its
inputs are the report and the files it points at, and a candidate whose sidecar
cannot be read is refused by name rather than replaced.

Run the same comparison again with the state unchanged.

```bash
npm exec -- variance run --config variance.config.json
```

Expect `1 unchanged`. If it still says `new`, check the subject id and
the store your configuration names.

`accept --all` accepts every new subject, and refuses a run that also has changed
ones. Add `--include-changed` to accept those too, only after reviewing the
entire report. Check the accepted and refused ids separately.

For a run with an id and commit, [record why you accepted the change](changelog.md#in-a-repository-the-commit-message)
with `--message-file`.

## Read what came back

Read the [verdict for each observed subject](information.md#verdicts).
A subject the run could not observe has no verdict. Check `notObserved`
for its reason. The [build gate](gates.md#the-gate) covers exit codes and
what still fails with `--exit-zero-on-changes`.

## Go deeper

Read [baseline placement](placement.md) before moving baselines to Git LFS or a
remote store, and [composition](composition.md) before folding results into
policy. The [CLI reference](cli-reference.md) owns
the full config, command, exit, selection, reporting and CI contracts, including
`run --since` for selecting only the subjects a diff can reach, `run --flakes`
for finding subjects that disagree with themselves, and `variance ask` for
querying a finished run from a shell.
