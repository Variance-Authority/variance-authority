<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/png

> Decode, compare and diff PNG captures and lossless WebP baselines without a browser: two buffers in, a mask out.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What this is for

You have two PNG files and you need to know what changed between them, in a form
you can act on. This package decodes both, compares them pixel by pixel, and
returns a **ChangeMask** — a per-pixel changed/unchanged bitmap, one byte per
pixel, set where that pixel differs — alongside a changed-pixel count.

A mask rather than a count, because *"5482 pixels changed"* cannot be assigned
to anyone. A mask rather than a rendered diff picture, because somebody then has
to open the picture and look. A count and a picture are both derivable from a
mask; neither can produce one. So this package stops at the mask — the last
artifact that still records pixel *positions* — and both of the other two are
available from it.

Turning those positions into named places (**region isolation**) and matching a
place to the component that produced it (**attribution**) are the next two steps,
and they are in `@variance-authority/core`. This package does not launch a
browser, store a baseline, or decide a pass/fail verdict.

Use `@variance-authority/raster` instead when a renderer already hands you
RGBA pixels, or when you want the comparison policy and storage contracts without
a codec.

## A small part of the time, and most of the answer

For a component, comparing is the quickest step of a visual test. On the 16 stories of an
example Storybook, on an M4 Max, opening a story and waiting for it to render
took 95 ms and a screenshot of its component 57 ms. Comparing that screenshot
with one in another text colour took 0.7 ms. For a 1280×800 screen the
screenshot took 20 ms and the comparison 27, still less than opening the story.

It is also the step that decides what a reviewer sees. When a notice is added at
the top of a page, a comparison by position marks almost everything under it.
This one [pairs the rows that moved](#content-that-moved-is-aligned) first, so it
marks the notice and whatever else really changed.

That makes it a careful comparison and not the fastest one available: pairing
rows takes time, and drawing the difference image takes more.

## Requirements

Node 22 or newer. ESM only — these packages are `"type": "module"` and ship no
CommonJS build.

`pngjs` decodes PNG, and `@jsquash/webp` reads WebP through libwebp's decoder
compiled to WebAssembly. Both are ordinary dependencies. Rows are paired, and
pixels compared by `pixelmatch`'s algorithm, in Rust, compiled to a 72 KB
WebAssembly module inside this package, so a browser and every platform Node
runs on load the same bytes, and there is no addon to choose or build. A page
that compares images under a Content Security Policy needs
`'wasm-unsafe-eval'` in its `script-src`. Nothing here encodes a WebP: an
accepted baseline is encoded natively, by `keepImage` in
`@variance-authority/png-sharp`. The WebP decoder is a 135 KB module compiled
on the first WebP a process reads, so a run that reads only PNGs never loads
it. The PNG decoder accepts:

- every standard PNG colour type — greyscale, truecolour and palette, each with
  or without alpha
- bit depths 1 through 16; 16-bit channels are rescaled to 8 bits on decode
- interlaced (Adam7) images

Everything decodes to 8-bit RGBA, row-major, which is the one shape every
function here takes and returns. Alpha is a fourth channel like any other: two
images identical in RGB but differing in alpha are compared as changed.

A baseline is read through a decoder — `decodePortable`, `pngjsDecoder` or
`sharpDecoder` — and each reads the format from the bytes' own header, so a
kept baseline that is a WebP and a capture that is a PNG compare the same way.
Bytes whose header declares neither are refused by name, before any decoder
sees them. `comparePngs`, `decodeImage` and `foreignRaster` read captures,
which are always PNG.

Bytes that start as a PNG but are not a valid one make `pngjs` throw a plain
`Error` —
`unrecognised content at end of stream` for trailing garbage,
`There are some read requests waitng on finished stream` for a truncated file
(the typo is upstream). Nothing here catches it, so wrap the call if a corrupt
file should be a result rather than a crash.

`@variance-authority/raster` is a direct dependency of this package rather than a
peer, so it arrives either way — but the examples below import from it, so
declare it in your own manifest.

## Install

```bash
npm install --save-dev @variance-authority/png @variance-authority/raster
```

## Compare two PNGs

A **policy** is the pair of settings that decides whether a pixel counts as
changed: a colour-distance threshold, and whether antialiased pixels count. Two
are shipped and both are measured unless you say otherwise, so the first
comparison needs no configuration.

```ts
import { readFileSync } from 'node:fs';
import { comparePngs } from '@variance-authority/png';

const before = readFileSync('artifacts/before.png');
const after = readFileSync('artifacts/after.png');

const comparison = comparePngs(before, after);

console.log(comparison.changed.default, comparison.changed.strict);
console.log(comparison.mask.changed, 'of', comparison.total, 'pixels');
```

### What you get

A `RasterComparison`. This is the real value for a 20×20 white image compared
against the same image with a 5×5 black square painted into it:

```js
{
  width: 20,
  height: 20,
  dimensionsChanged: false,
  before: { width: 20, height: 20 },
  after: { width: 20, height: 20 },
  changed: { default: 25, strict: 25 },
  total: 400,
  mask: { width: 20, height: 20, changed: 25, data: Uint8Array(400) },
  alignment: { inserted: [], removed: [], shifted: [] }
}
```

`changed` is an object keyed by policy `id`, one entry per policy compared —
neither a scalar nor an array. `total` is the pixel count of the canvas the two
were compared on. `mask.data` is `width * height` bytes, `0` where the pixel
is the same and otherwise its grade, 1 to 4, by how far its colour moved (a row
with no partner is 4), and `mask.changed` counts them under the single policy you isolated on.

That mask is what `isolateRegions` in `@variance-authority/core/attribute` takes
to group the changed pixels into rectangles.

## The two policies

| constant | `id` | `threshold` | `includeAA` | counts |
| --- | --- | --- | --- | --- |
| `DEFAULT_POLICY` | `default` | `0.01` | `false` | pixels past 1% YIQ colour distance, with antialiasing detected and forgiven |
| `STRICT_POLICY` | `strict` | `0` | `true` | any channel difference at all, antialiasing included |

`DEFAULT_POLICY` is the forgiving one. `pixelmatch` runs at `threshold: 0.1` out
of the box, and Playwright 1.62's `toHaveScreenshot` at `0.2`. At `0.1`, a border
colour changed from `#2f3437` to `#3a4043` counts as no change, so the default
here is `0.01`. That still forgives the one-level difference per channel that a
browser can paint when it renders the same story twice. To compare a number with
one from another tool, count a policy at that tool's threshold beside these two.
Both policies are measured by default so that "zero pixels changed" can be told
apart from "zero pixels changed after forgiveness".

A `DiffPolicy` is a plain object with those three fields, so define your own.
This is an excerpt — `before` and `after` are the buffers from the sample above:

```ts
import type { DiffPolicy } from '@variance-authority/raster';

const NEAR_EXACT: DiffPolicy = { id: 'near-exact', threshold: 0.005, includeAA: false };

const comparison = comparePngs(before, after, {
  policies: [NEAR_EXACT],
  isolateWith: NEAR_EXACT,
});
```

`policies` lists every policy counted into `changed`, and defaults to both
shipped constants. `isolateWith` picks which one of them the returned
`comparison.mask` belongs to, since exactly one mask comes back; it defaults to
`DEFAULT_POLICY`. Asking to isolate on a policy that is not in `policies` throws,
rather than returning a mask describing a different comparison from the counts
beside it.

## Content that moved is aligned

`pixelmatch` requires equal dimensions, and Playwright's `toHaveScreenshot` fails
outright when they differ. A full-page capture changes height whenever content
is inserted, and compared position by position every row under the insertion
sits against the row that used to be there, so a paragraph added near the top
marks the whole rest of the page as changed.

Two images of the same width are aligned row by row first, the way a text diff
aligns lines. Each after row is compared with the before row it shows: content
that moved is compared where it moved to, rows with no partner in the before
image are marked in full as inserted, and before rows with no partner are
reported as removed. The comparison is drawn on the after image's canvas,
`dimensionsChanged` is set, and `before` / `after` report the original sizes.

A 20×20 white image against a 20×21 copy with one black row added at the bottom:

```js
{
  width: 20,
  height: 21,
  dimensionsChanged: true,
  before: { width: 20, height: 20 },
  after: { width: 20, height: 21 },
  changed: { default: 20, strict: 20 },
  total: 420,
  mask: { width: 20, height: 21, changed: 20 },
  alignment: { inserted: [{ from: 20, to: 21 }], removed: [], shifted: [] }
}
```

Twenty pixels — the added row — rather than the whole image. `alignment` names
the after rows that were inserted, the before rows that were removed with `at`,
the after row they would have sat above, and the after rows that moved with `by`,
how far. Content that moved without changing still counts as a change: the
pixels match, and the rows say where they went.

The alignment proposes pairs and the pixel comparison judges each one, and a
row that moved, came or went is a change in itself, so no pairing makes a page
read as unchanged. The shortest edit counts runs of rows, not pixels, so a
pairing is kept only when it leaves fewer pixels differing than position does:
where a mark beside a line of text changed in place, a matching row at another
height would otherwise shift the lines around it. The count charges what each
side leaves: the pixels that differ between paired rows, and a row the pairing
leaves unpaired, inserted or removed, in full. A tie goes to whichever moved
nothing. The rows a
run of identical rows grew by, such as a white gap one row taller, are
inserted, as the rows it lost are removed, so the place it grew is a region. Rows rewritten between two
kept runs are paired from the band's top or its bottom, whichever leaves fewer
pixels differing, so a block drawn into the middle of a gap marks the block and
not the gap under it. Where two paired runs meet, the before rows on either
side were not neighbours, so a before pixel's anti-aliasing is read from the
rows around the one it came from, not from the rows the pairing set beside it.

Parts of a page that move by different amounts, such as a fixed sidebar beside
content a banner pushed down, share no whole row. When the whole page under one
pairing still has marked pixels, it is cut into at most nine strips, at the
gutters between its columns and at its margins, each 8 pixels wide or more.
Each strip takes whichever leaves the fewest of its pixels differing,
anti-aliased ones too: the whole page's rows, each row at its own height, or a
pairing of its own. Each boundary then moves to where its two strips leave the
fewest, counted the same way, and a strip left with no columns is dropped. The
cut is kept only when it marks fewer pixels than the whole page does.
Neighbouring strips with the same span report it once, and a span that does not
cross the whole width carries `columns`, the half-open run of columns it covers:

```js
alignment: {
  inserted: [{ from: 2, to: 5, columns: { from: 20, to: 40 } }],
  removed: [],
  shifted: [{ from: 5, to: 13, by: 3, columns: { from: 20, to: 40 } }]
}
```

When the widths differ there is no row of one image in the other. Both are then
copied onto the union box, top-left aligned, and compared position by position,
and `alignment` is absent.

The shortest edit is searched for up to 2,000 runs of rows, and it counts every
change on the page, so a rewritten section and a few lines reflowed under it can
pass that on a long page. Past it the rows are split where both images hold a
run of rows exactly once, as patience diff does, and each stretch between two
such runs is aligned on its own: the rows an edit only moved still pair with the
rows they moved from. A run is a block of identical rows, counted as one. A
stretch the two images share no such run in is paired by position within it, as
is every stretch left once the split has spent as much work as the search may,
and the pairing is still kept only when it leaves fewer pixels differing than
position does.

That padding is opaque **white**, and that is a position rather than a derived
value: white is taken as the page's assumed canvas. Transparent padding would
invent a difference wherever the shorter image's own background is opaque, which
is most captures. The cost lands on dark-themed UIs, where the padded strip reads
as changed against the darker image's own background and inflates the count by
the area of the strip. It is not configurable.

## The rest of the API

Three functions run the same comparison and differ only in what they accept.
`comparePngs` and `compareRasters` both end in `comparePixels`, so swapping how
the bytes arrive cannot change a verdict.

| export | signature |
| --- | --- |
| `comparePngs` | `(before: Buffer, after: Buffer, options?: CompareOptions) => RasterComparison` |
| `comparePixels` | `(left: DecodedImage, right: DecodedImage, options?: CompareOptions) => RasterComparison` |
| `compareRasters` | `(before: Raster, after: Raster, options?: CompareOptions & { decoder?: PngDecoder }) => Promise<RasterComparison>` |
| `diffImage` | `(before: Buffer, after: Buffer, policy?: DiffPolicy, decoder?: PngDecoder) => Promise<Buffer>` |
| `changeImages` | `(before: DecodedImage, after: DecodedImage, regions: readonly DiffRegion[], policy?: DiffPolicy, labels?: ChangeLabels, aligned?: AlignedRows \| null, encoder?: Pick<PngDecoder, 'encode'>) => Promise<{ diff: Buffer; change?: Buffer }>` |
| `regionChange` | `(pixels: ComparedPixels, canvas: { width, height }, region: Rect, excluded: readonly Rect[]) => 'shape' \| 'colour' \| undefined`, whether the drawing in a region changed or only its colour, from the pixels `compareRasters`'s `keep` hands over on the comparison's canvas, and `undefined` when neither side has an edge and a pixel is too faint to call flat; the pixels an `excluded` box covers are not read |
| `decodePortable` | `(bytes: Buffer) => Promise<DecodedImage>` |
| `refuseUnkept` | `(bytes: Uint8Array) => void` |
| `isLosslessWebp` | `(bytes: Uint8Array) => boolean` |
| `refuseOversize` | `(bytes: Uint8Array) => void` |
| `KEEP_LIMIT` | `16_383`, the widest and tallest image a WebP holds |
| `imageFormat` | `(bytes: Uint8Array) => 'png' \| 'webp' \| null` |
| `imageSize` | `(bytes: Uint8Array) => { width, height } \| null` |
| `decode` | `(base64: string) => Buffer` |

`comparePixels` takes RGBA somebody else already decoded and does no decoding of
its own. A `DecodedImage` is `{ width, height, data }` where `data` is a `Buffer`
or `Uint8Array` of RGBA bytes — `pngjs`'s own `PNG` object satisfies it directly:

```ts
import { comparePixels } from '@variance-authority/png';

const comparison = comparePixels(
  { width: 1, height: 1, data: Buffer.from([255, 255, 255, 255]) },
  { width: 1, height: 1, data: Buffer.from([0, 0, 0, 255]) },
);

console.log(comparison.changed.default); // 1
```

`compareRasters` takes stored `Raster` records — base64 bytes plus render
identity, defined in `@variance-authority/core/format` — rather than loose
buffers, and decodes both concurrently through a swappable `PngDecoder`. That
seam is why it is the async one: decoding is about 90% of a comparison, and a
threadpool decoder makes a pair of images cost roughly what one costs. The
default decoder is `pngjs` for a PNG and WebAssembly libwebp for a WebP, so
this package still requires nothing native.

`diffImage` resolves to an encoded PNG — the after image dimmed with changed pixels
in red, pale red where a pixel is faint, short of `STRONG_GRADE` — for the person
who does want to look. It is derived from the same bytes
and is not the comparison result. The `decoder` you pass writes it too, and
`changeImages` takes one as `encoder`. `sharpDecoder` and the default, `pngjs`,
write different bytes for the same pixels, so compare pixels, not files.

`changeImages` resolves to that same diff and, beside it, `change`: the change at
its own size, for a page too tall to read whole once it is scaled to a column.
Pass it the regions the comparison isolated (`isolateRegions` from
`@variance-authority/core/attribute`). Each of the three heaviest, merged where
they meet, is cut with 32 rows above and below and at least 320 pixels wide, and
shown as its before beside its after. A window stops at 400 rows, and its top
and bottom move out of any line of text they would cut. Every window is cut as
wide as the widest, so the panels line up down the sheet; each is framed, on a
neutral canvas, with a margin between one window and the next. The before
panel is read through the row alignment, so each row sits level with the row it
became: opposite an insertion the before panel shows striped filler, and at a
removal the after panel does. A section redrawn at another height is shown
from its top instead: old beside new, with filler under the shorter side. It
counts as redrawn when at least half the pixels of the rows the alignment
paired from its bottom differ by more than the policy's threshold. What
changed is washed in red on the before and green on the after, with an edge
of the same colour just outside it, widened to the space either side of the
words it starts and ends in. Rows that only
moved are not marked on the panels; a blue arrow in the gutter runs beside
them, its head the way they went. A run of identical rows — a blank gap, or
the plain inside of a box — that grew or shrank by more than a row is spacing
that changed: it gets a window while the changes leave one free,
and a blue line across the gutter rather than a mark, at both edges of a
gap that grew and at the one place a gap that shrank closed. A gap one row
taller or shorter is rounding from content that moved, and gets neither. With
no regions, `change` is absent.

Each column is labelled `Before` or `After`, beside a red or a green dot. `labels` adds
what the sheet is of and where each side came from: `{ subject: 'story:button',
before: 'baseline', after: 'this run' }` sets the subject over both columns and
each source beside its label. The text is Inter, drawn from glyphs shipped in
`glyphs/` with no browser and no font on the machine; Inter is under the SIL
Open Font License 1.1, in `glyphs/inter-LICENSE.txt`.

`refuseUnkept` is the check a baseline store makes before it writes: it throws
unless the bytes are a lossless WebP, naming what they are instead — a PNG, a
lossy WebP, or neither — and refuses one over 16,383 pixels on a side
(`KEEP_LIMIT`). `isLosslessWebp` is the same test as a boolean, read from the
RIFF chunks without decoding, and `refuseOversize` the size half alone, read
from the header before any pixel is.

`imageFormat` reads which of the two formats the bytes declare. `imageSize`
reads the width and height out of a PNG's or a lossless WebP's header without
decoding, and returns `null` for bytes in neither format or too short for a
header. That is the cheap way to check whether two images are even the same
shape. Both are also exported from `@variance-authority/png/header`, which
imports no codec: a server that labels stored images by their format takes it
without loading `pngjs` or WebAssembly.

## PNG bytes this project did not paint

`foreignRaster(bytes, { painter, scale })` wraps an image from anywhere — another
tool, a design export, a device capture — as a `Raster` that can be compared.
`painter` is free text you choose and keep, such as `ios-simulator-17.4`: its
only job is to be the same string for images that are comparable and a different
string for images that are not. It is required rather than defaulted, because
nothing here can inspect the machine that produced the bytes, and a wrong
declaration makes two operators compare each other's screenshots.

The image's own bytes become its digest (`foreignDigest`), dimensions are read
from the image, and no component list is attached — `undefined` reads as
*unknown* downstream, where an empty array would read as *renders nothing*.

## `png/mask` — the same mask, without a codec

`@variance-authority/png/mask` exports the functions that do the per-pixel
work, over raw RGBA. Take it when the pixels are already in hand: a canvas, a
framebuffer, `createImageBitmap` in a review page. A bundler following this
subpath never reaches `pngjs`.

```ts
import { differencePixels, padTo } from '@variance-authority/png/mask';
import { STRICT_POLICY } from '@variance-authority/raster';

// Two 2×2 RGBA images: white, and white with the first pixel painted black.
const left = { width: 2, height: 2, data: new Uint8Array(16).fill(0xff) };
const right = { width: 2, height: 2, data: Uint8Array.from(left.data) };
right.data.set([0, 0, 0, 255], 0);

const difference = differencePixels(left, right, STRICT_POLICY);
console.log(difference.changed); // 1
console.log(difference.width, difference.height); // 2 2

// `padTo` is the padding rule above, applied on its own.
const padded = padTo(left, 4, 4);
console.log(padded.width, padded.height); // 4 4
```

`differencePixels` returns `{ width, height, data, changed }`, where `data` is
RGBA, and `alignment` when it aligned the rows. It aligns or pads on its own, so
`padTo` is only worth calling directly when you need the padded pixels for
something else. Pass
`{ diffMask: true }` as a fourth argument and it writes only the differing pixels
and leaves the rest transparent, which is how `comparePngs` gets a mask without
recovering one from a red-on-grey picture. Either way a changed pixel is red, and
pale red where it is faint.

These are the same functions `comparePngs` runs, not a second implementation of
them, so a mask built here and a mask built from PNG bytes are the same mask.

## `png/difference` — how far apart two images are

Comparison asks whether a **subject** — one named UI state you asked for and can
ask for again — changed since its baseline. This entry point asks a different
question: by how much do two images differ, and how is that spread across the
image. Use it when the two images are *expected* to differ — two browser engines
rendering the same page — and what you are tracking is whether the gap is
growing.

```ts
import { readFileSync } from 'node:fs';
import { observePngDifference } from '@variance-authority/png/difference';
import { YIQ_DISTANCE } from '@variance-authority/raster/difference';

const observation = await observePngDifference({
  firstImage: readFileSync('artifacts/chromium.png'),
  secondImage: readFileSync('artifacts/webkit.png'),
  metric: YIQ_DISTANCE,
  severityLevels: [0, 0.01, 0.04, 0.16, 0.64],
});

console.log(observation.curve);
```

You get a **difference field** — one magnitude per pixel, 0 to 1 under
`YIQ_DISTANCE` — and a **severity curve**: for each threshold in
`severityLevels`, how many pixels differ by at least that much, and what fraction
of the image that is.

### What you get

The real observation for the same 20×20 pair as above — white, against white with
a 5×5 black square:

```js
{
  formatVersion: 'variance-difference/1',
  metric: {
    name: 'yiq-distance',
    version: '1',
    parameters: { alphaBackground: 'white' },
    unit: 'yiq-normalized',
    range: { minimum: 0, maximum: 1 }
  },
  image: { width: 20, height: 20, colorSpace: 'srgb', alphaMode: 'opaque' },
  normalization: { version: '1', parameters: { flattenOnto: 'none' } },
  field: { width: 20, height: 20, values: Float32Array(400) },
  curve: [
    { severity: 0,    pixelCount: 400, imageRatio: 1 },
    { severity: 0.01, pixelCount: 25,  imageRatio: 0.0625 },
    { severity: 0.04, pixelCount: 25,  imageRatio: 0.0625 },
    { severity: 0.16, pixelCount: 25,  imageRatio: 0.0625 },
    { severity: 0.64, pixelCount: 25,  imageRatio: 0.0625 }
  ],
  sourceHashes: {
    firstImage: 'v1:8809443ab6a902672b3334aa48002838',
    secondImage: 'v1:8548cfff610f464d591e659caa0c68a6'
  }
}
```

`severity: 0` counts every pixel, since every measured pixel differs by at least
zero. `alphaMode` is reported as `opaque` when no pixel has a non-opaque
alpha and `straight` otherwise, because that distinction changes what the metric
does. `colorSpace` is declared and defaults to `'srgb'`; nothing is resampled or
colour-managed, since a conversion performed here would be a difference this
package invented. Source hashes are taken over the **encoded** bytes rather than
the decoded pixels, because that is what you have and can look up again.

`observePngDifference` is async because a `DifferenceMetric` may be a native
module, a worker or a remote service. `YIQ_DISTANCE` is arithmetic over two
arrays, and `measureYiqDistance` in `@variance-authority/raster/difference` is
its synchronous form. `comparePngs` has no such seam, which is why it is sync.

### Different sizes throw here

Where comparison pads, this refuses, with a `DifferenceFieldError`:

```
images are 20×20 and 20×21. This library does not resize, pad or align: a size
change is a measurement, not a nuisance. Composite them upstream if that is
what you meant.
```

A baseline field measured on one grid has no per-pixel correspondence with a
current field measured on another, so padding would invent a difference across
the whole added region and then report it as drift. Composite the images to a
common size yourself if that is what you meant.

Neither entry point can recover component ownership from PNG bytes. A mask that
needs an owner gets one from `@variance-authority/core`, which takes the mask and
the component information captured at render time.

---

**[@variance-authority/png](https://variance-authority.dev/reference/packages/png)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/png) · MIT
