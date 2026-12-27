<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/core

> The Variance Authority format, rules, comparison, attribution and verdicts. Pure data in, pure data out, no DOM and no I/O.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What this is for

You already have a reading of something — a DOM recorded by a collector, a
rendered document, a per-pixel diff mask, or a plain JSON value — and you need
to know what changed in it, which component and file the change lands on, and
whether anyone should mind. This package does that part and only that part. It
opens no DOM, reads no files, makes no network calls, and has no runtime
dependencies: what you hand it is everything it sees.

A **subject** is one named UI state you asked for and can ask for again — a
component in a given state, a page at a given route, or a plain value. A
**capture** is the raw material a collector records from a subject once, before
anything is compared. Collectors produce captures; this package normalizes and
adjudicates them, and captures nothing itself.

## Requirements

Node 22 or newer, and ESM. There is no CommonJS build, so `require()` will not
load it. No runtime dependencies — every input arrives from a package you
install separately, named at each example below.

## Install, and compare a value

The shortest complete path needs no browser and nothing else installed.

```bash
npm install --save-dev @variance-authority/core
```

```ts
import { shapeValue } from '@variance-authority/core/format';
import { compareValues } from '@variance-authority/core/compare';

const shaping = { arrayKey: { '/rows': 'id' } };

const baseline = shapeValue(
  { rows: [{ id: 'checkout', total: 10 }, { id: 'cart', total: 4 }] },
  shaping,
);
const candidate = shapeValue(
  { rows: [{ id: 'checkout', total: 12 }, { id: 'cart', total: 4 }, { id: 'search', total: 1 }] },
  shaping,
);

console.log(baseline);
console.log(compareValues(baseline, candidate));
```

### What you get

```
{
  dialect: 'json',
  text: '{"rows":{"cart":{"id":"cart","total":4},"checkout":{"id":"checkout","total":10}}}',
  digest: 'v1:e19dcb366e2321d0c7890dd69629ac39',
  recipe: 'value/1',
  keyed: [ '/rows' ]
}
[
  {
    change: 'value-changed',
    pointer: '/rows/checkout/total',
    fingerprint: 'v1:444e8245747e15412c5142a5a44fe321'
  },
  {
    change: 'added',
    pointer: '/rows/search',
    fingerprint: 'v1:a9bd40864996d0b80d37c034f3f62109'
  }
]
```

Three things in that output do work you will want later.

`text` is the canonical serialization, byte for byte what `digest` was taken
over — keys sorted, numbers written portably, `undefined` omitted. It is what a
baseline stores and what a person reads in a pull request.

`arrayKey` turned the `rows` array into an object keyed by `id` before
canonicalization, which is why inserting `search` at the end reports one
`added` delta. Compared by index instead, an insertion at the top of a
two-thousand-row list reports two thousand rows as changed.

`fingerprint` is the shape of the difference with the row identity and the
values removed. Change `cart.total` instead of `checkout.total` and you get the
same `v1:444e8245747e15412c5142a5a44fe321`, so one decision can settle the same
edit wherever it occurred. Deltas record no values at all: the two canonical
texts are the evidence, and a delta that quoted them would put payload into
every record that accumulates.

`compareValues` throws rather than guessing when the two sides disagree about
how they were made — different dialects, different shaping rules, or different
keyed arrays. `shapeValue` throws on anything that cannot be canonical text,
naming the JSON Pointer:

```
the value at /at is a Date, which is not a value. Its state is not in its own
enumerable keys, so it would serialize to `{}` and two different ones would
compare as unchanged.
```

Functions, `Date`, `bigint` and non-finite numbers all fail this way. The
alternative is `JSON.stringify`'s: drop the key silently, which the next run
reads as a key that was removed.

### Shaping options

| option | effect |
|---|---|
| `arrayKey` | `{ '/rows': 'id' }` — the member that identifies a row, so an array becomes an object and order stops being a fact about it |
| `drop` | records a pointer's value as the token `[dropped]` — present, never compared |
| `replace` | puts a stable token of your choosing at a pointer |
| `dialect` | a label saved with the text, `'json'` by default; two values with different dialects refuse to compare |
| `generator` | `{ name, version }` of whatever emitted the value |

Every key is a JSON Pointer (RFC 6901). A `-` token matches any array index, so
`/items/-/updatedAt` names that member of every item. Neither `dialect` nor
`generator` counts toward the digest, so labelling a value later does not orphan
its baseline.

## Use this package when

Install `@variance-authority/core` when the input is already produced: a
capture, a **semantic snapshot** (a normalized tree of nodes, digests and
boxes), a **render document** (serialized subject markup, ready to be
rasterized elsewhere), a **change mask** (`ChangeMask`: a per-pixel
changed/unchanged bitmap, not an image), or a plain value.

To produce those inputs, install a collector beside it:

```bash
npm install --save-dev @variance-authority/dom    # collect() a live DOM into a capture
npm install --save-dev @variance-authority/react  # React component ownership per node
npm install --save-dev @variance-authority/png    # comparePngs() two PNGs into a ChangeMask
```

## Entrypoints

Every name lives in exactly one group, and the bare `@variance-authority/core`
specifier exports only the capture artifact.

| entrypoint | exports |
|---|---|
| `core/format` | what a subject *is*: capture, snapshot, document, identity, hashing, and the frames of a captured stack |
| `core/rules` | the versioned opinions: allowlist, applicability, cascade, canonicalization |
| `core/compare` | two snapshots become deltas — and **no verdict** |
| `core/attribute` | a position becomes a component becomes a file |
| `core/judge` | policy: verdicts, intent claims, ignores, the docket a reader is handed |
| `core/plan` | the whole configuration of a run — profile, ruleset version, viewport, policy, interventions — as one value, plus the identity digest derived from it |
| `core/relate` | what rests on what: a file graph in adjacency form, the components a change reaches, and a closure digest over each one |
| `core/segment` | columnar bytes: named columns, interned strings, and the validation a decode performs before it believes a file |
| `core/share` | leaving those bytes where another machine finds them, as the latest of a mainline or a branch |
| `core/append` | `append` and `include`: items added to their group in a map of lists or of sets, in place, so building the map takes time in proportion to what it holds |
| `core/nearest` | `didYouMean` and `nearest`: the one name close enough to what was typed, for a refusal that suggests it |
| `core/span` | `spanOf`: a count and a unit as typed, such as `2h`, `14d`, `2w` or `1m`, read once for every command that takes a window; `spanWindow`: that span in milliseconds, in the units a caller takes |
| `core/words` | `wordsOf`: one typed command, split into words as a shell splits it. `lineWordsOf`, `commandsOf`: a shell line, which may hold several. `isIdentifier`: whether a word is one JavaScript identifier |
| `core/shard` | which shard runs which group of a suite, by recorded time, and how many shards it is worth: `shardCount` weighs each shard's `setup` against the time it saves, within a `budget` or up to a `max`, with `workers` running a shard's groups at once |

Five of those are the order an answer travels through: `format`, `rules`,
`compare`, `attribute`, `judge`. `plan` and `relate` run before anything
is captured — one decides which baselines a run can use, the other which
subjects are worth reading. `segment` and `share` are how a derived answer
is written down and handed to another machine. `shard` splits one run across
several.

## The four words the output uses

A **profile** records what a collector was capable of observing. `jsdom` sees
structure and declared style; `chromium` adds layout and pixels. A profile that
cannot measure a box cannot decide pixels either.

An **identity** is the content hash that addresses a result, derived from the
whole plan — ruleset version, viewport, policy, interventions. Two runs share
a result only when their identities match, so changing any part of the plan
changes the address its result is stored under.

A **band** is the kind of change a delta is, and which band a delta lands in
decides how loudly it is reported. Change frequency and change importance run
opposite each other: an accessible name almost never changes and is a defect
when it does, while anti-aliasing changes constantly and never matters. There
are five, loudest first:

| band | what changed | example delta kinds |
|---|---|---|
| `a11y` | a role, accessible name, description or ARIA state | `role-changed`, `name-changed`, `state-changed` |
| `geometry` | boxes appeared, vanished, moved, resized or were replaced | `node-added`, `node-moved`, `tag-changed`, `rect-changed`, `attribute-changed` |
| `token` | style values changed while structure stayed the same | `style-changed`, `token-changed`, except on a pair across two tags, where they are `geometry` |
| `content` | text changed and nothing else did | `text-changed` |
| `texture` | sub-semantic rendering variance | `raster-residue` |

`bandOf(kind, { retagged })` performs that assignment and is the default
rather than the answer — policy may promote or demote per project, subject, region or
component. `loudestBand(bands)` collapses a set to the loudest one present, and
returns `null` for an empty set so that *nothing changed* and *something changed
at the quietest band* stay apart.

A **verdict** is the one word a result reports, and the whole pipeline exists to
produce one with a reason attached. There are six, by severity:

| verdict | means |
|---|---|
| `unchanged` | hash hit, or never reachable from the change |
| `inherited` | fully explained by an adjudication that already happened upstream |
| `authorized` | matches declared intent, or policy auto-approves this band |
| `needs-review` | band and policy require a human to sign off |
| `violation` | policy forbids it |
| `unexplained` | raster residue with no semantic cause — the highest severity here, because a change the pipeline cannot explain means attribution failed |

Beside those sits `UNOBSERVED`, which is what a band reports when the acting
profile could not see it. It is not a verdict and the types will not let you
spell it as one.

## Compare a rendered subject

Excerpt. `capture` and `recapture` are what `collect(root, options)` from
`@variance-authority/dom` returns for the same subject at two revisions; `mask`
is the `mask` field of `comparePngs(before, after)` from
`@variance-authority/png`. Core never opens an image.

```ts
import { normalize } from '@variance-authority/core/rules';
import { diffSnapshots } from '@variance-authority/core/compare';
import { attributeRegions, isolateRegions } from '@variance-authority/core/attribute';

const before = normalize(capture);
const after = normalize(recapture);
const diff = diffSnapshots(before, after);           // deltas and roots, no verdict

const places = isolateRegions(mask, { cell: 8 });    // pixels → regions
const named = attributeRegions(places.regions, after, {
  scale: 2,
  before,                                            // where the pixels it replaced were
});
```

`diffSnapshots` returns `identical`, the flat `deltas`, the `roots` a docket
renders and approves, and the `components` implicated, separated into causes and
collateral — so "`Button` changed, and ten components render it" replaces
"eleven components changed". `attributeRegions` turns regions into components
and files. Choosing a verdict is a separate step, in `core/judge` or in your own
runner.

`scale` is device pixels per CSS pixel and it is required. Attribute a 2x
screenshot at 1x and every region lands in the top-left quadrant with the wrong
component named — a full, plausible, entirely wrong report.

`before` is required too: the snapshot of the revision the pixels are compared
against, or `undefined` when nobody kept it. A change that replaces an element
paints over the old box and the new one, so each node is joined against its own
box and the box of the node the differ's matcher pairs it with. A stored baseline
carries that snapshot packed, as its `snapshot`; `unpackSnapshot` in
`@variance-authority/observe` reads it back.

Each box that left is placed by where it was in its own image. A screenshot
clipped to the subject starts at the subject's root, and `beforeOrigin` is the
before image's top-left corner in page CSS pixels. It defaults to the before
snapshot's root, as `origin` defaults to this render's. When you pass `origin`
and a `before` snapshot, pass `beforeOrigin` too, or the call throws: the page
can move what you clipped to between the two shots.

Rendered comparisons throw when the two subjects differ, or when their
observation profiles differ.

### Options that change scope

| call | useful controls |
|---|---|
| `normalize` | `collapseWrappers` removes layout-only wrapper boundaries, `digestText` includes text content, and `sourceRoot` relativizes source locations |
| `isolateRegions` / `attributeRegions` | `cell` and `limit` bound mask work; `origin` and `containment` describe the coordinate origin and how much a node must contain a region; `inserted` names the rows the after image added, and a region inside them goes to the tightest box whose rows span it |
| `fingerprintOfMask` | `grid` controls the shape sample and `coverage` the minimum occupied share |
| `compareLocales` / ignore validation | `slack` permits a declared locale distance; `sites` supplies resolved ignore locations and `now` evaluates expiry |
| `buildDocket` / dependency reach | `sampleSize` limits review examples; `through` selects graph edge kinds, `avoid` names nodes a walk never covers, and `shadows` lists per file the modules its run never loads, so `affectedBy` leaves out a file every trail to which crosses one of its own shadows; `depends` adds the install — which package rests on which — so a dependency bump is a seed like any other and affects only the files that import it; `uses` names what each import binds and each re-export republishes, and `moved` lists per seed the exports its change changed, so `affectedBy` covers only the files that import one of them |
| `carried` | the walk under every reach question, with your own step per importer: `through` and `avoid` as above; `mask` and `via` take arrays you already hold, so a caller that walks again writes into the same marks and trail; `seedsHold` set to `false` lets a seed take back what a cycle carries to it, for a file that reads its own names through an importer |
| `beforeReach` | `sensed` names the directories the scan already answers for, and the descent from a declared entry point stops at the first file under one of them rather than dragging the repository's own source in behind the harness |
| `sharedClosures` | `floor` drops a shared subtree below a node count |
| `lexiconOf` | `examples`, `declaredIn` and `regions` supply what the instances cannot: which components a subject is the example of, the files declaring each component, and the regions its journey covered |
| report summaries | `source` maps component names to files when `summarizeAdjudication` or `summarizeFindings` needs an actionable path |
| screenshot stabilization | `animations` and `caret` are explicit intervention settings; omitted means the caller did not assert either intervention |

## Which input changed

`compare` finds what changed. `judge` decides whether anyone should mind.
Between them, `partingOf` finds which input changed.

Given two snapshots with holdings — the inputs a collector recorded at each
component boundary — it walks the boundaries for the shallowest one whose inputs
agreed and whose output did not, and reports that as the origin: a changed prop,
a context, an external store, or a hook cell by call position. `explainParting`
turns the result into lines a person reads.

It leads with a slice, so you know whether to open the rest:

| slice | means |
|---|---|
| `settled` | nothing changed: not the tree, not an input, not the output |
| `variation` | an input changed and the output followed — the ordinary case, and the only one where the detail below is worth reading |
| `absorbed` | an input changed and the output did not; the component ignored it |
| `refactor` | the component tree changed and the output did not |
| `reshaped` | the tree is a different tree, no input changed, and the output followed |
| `flake` | every input agreed, the tree matched, and the output changed anyway |
| `placed` | the same, but between two readings taken in different places |
| `unread` | the output changed and what would explain it was not read |

`flake` is an accusation against a page, so it is never returned on silence. A
run that recorded no component provenance gets `unread` instead.

## Hand an answer to another machine

What a suite is made of is a fact about a commit rather than about a run.
`core/segment` writes such a thing as columns — equal facts encode to equal
bytes, which is what lets a transport skip an upload — and `core/share` keeps
the latest of those bytes on a line. A checkout looks up *what is mainline now*,
and a line answers that: one mainline or one branch, holding the latest entry
of each kind — the run report, one record per suite — and the images those
entries name, by digest.

Excerpt: `token` is your store's credential, `report` is the entry's bytes, and
`digests` are the images it names. `core/share` stores an entry's bytes and
never reads them, so their format is yours. The CLI's `report-v1` entry is
two parts: the run report's JSON, and a JSON table from each image path the
report names to that image's digest.

```ts
import { findEntry, httpLineCell, publishLine, readLine } from '@variance-authority/core/share';

const cell = httpLineCell({
  endpoint: 'https://objects.example.com/variance',
  headers: { authorization: `Bearer ${token}` },
  method: 'PUT',
});
const main = { kind: 'mainline', name: 'main' } as const;

await publishLine(cell, main, [
  { name: 'report-v1', commit, bytes: report, images: digests },
], { descends, image: (digest) => readImage(digest) });

const held = await readLine(cell, main);
const entry = 'manifest' in held ? findEntry(held.manifest, 'report-v1') : held;
```

`cell` is the backend: a manifest it replaces only against the version you
read, and the blobs the manifest names. `httpLineCell` writes the manifest with
`If-Match`, which S3, GCS and R2 honour. `endpoint` is a base URL every path is
appended to. `headers` is sent on every request, which is where a bucket's
`Authorization` or a deployment's token goes. `method` is the verb a write uses
— `PUT` for a bucket, `POST` for a deployment that routes on it. `timeoutMs`
is how long one request may take, reading its body included, before the store
is `unreachable` with a message naming the timeout; it is 60 000 when you
leave it out. A presigned base needs only the endpoint. `memoryLineCell()`
holds a line in this process, for tests and for a run that shares with itself.

`descends` is git's answer to whether one commit strictly descends from
another, and `undefined` when the history is not at hand. `image` supplies the
bytes of an image the line does not hold yet, so an unchanged image is sent
once. `attempts` bounds how many times a publish re-reads a line other writers
keep moving.

A publish replaces only the entries it carries, so suites from different jobs
land on one line. On a mainline, a held entry whose commit descends from yours
stays: that is an older run finishing last. A held entry in a newer format stays
on any line. A line reports why it missed — `absent`, `newer`, `refused`,
`unreachable` or `unreadable` — because each needs a different action from you.
Everything a line holds can be derived again, so a miss costs you the
derivation. [Sharing an evaluation](https://variance-authority.dev/docs/sharing)
is the operator's side of it.

## What it refuses

**Absent is not empty.** Not measured, measured as zero, and unobservable stay
three distinct states through every type in this package. A band the profile
could not see reports `UNOBSERVED`, and a geometry digest is absent rather than
empty under a profile without layout.

**Check the comparison you are using.** A [variation](https://variance-authority.dev/docs/variations)
can compare subjects across profiles. Look at the bands each side could
observe. For a [visual comparison](https://variance-authority.dev/docs/information#verdicts),
a different renderer identity can explain a difference against an
existing baseline.

---

**[@variance-authority/core](https://variance-authority.dev/reference/packages/core)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/core) · MIT
