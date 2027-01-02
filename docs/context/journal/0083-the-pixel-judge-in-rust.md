# The pixel judge in Rust

**Date:** 2027-01-02

The scan that counts, grades and draws changed pixels moved from TypeScript to
Rust, compiled to a WebAssembly module of 7,565 bytes. Counts, masks and
pictures are byte-equal on every pair below. The colour distance that row
pairing and the shape check read comes from the same module.

**The scan is 3.5 to 6 times faster without a picture and 3.5 to 4.8 times with
one. A comparison is not**: pairing the rows comes first, is still TypeScript,
and on these pages takes longer than the old scan did.

## What was measured

Ten pairs of real documentation pages, 1280 pixels wide, each judged under the
default and the strict policy after its rows were aligned. Median of nine runs,
both versions in one process, on an M4 Max with a load average of 4.7.
Milliseconds. The captures are not in this repository;
`node packages/png/scripts/judge-bench.mjs <before.png>:<after.png> ...` times
any pair.

| Pair | Height | Mask, before | Mask, after | With picture, before | With picture, after |
|---|---|---|---|---|---|
| django, main | 29,682 | 155.5 | 34.4 | 247.8 | 66.4 |
| django, top | 29,730 | 125.5 | 36.2 | 247.3 | 66.1 |
| mdn, main | 21,934 | 74.5 | 13.4 | 164.3 | 36.0 |
| mdn, top | 21,982 | 72.2 | 13.0 | 163.9 | 35.8 |
| python, main | 14,336 | 57.8 | 14.4 | 116.2 | 33.0 |
| python, top | 14,384 | 57.9 | 14.2 | 117.1 | 30.8 |
| react, main | 14,212 | 47.0 | 9.3 | 104.8 | 23.1 |
| react, top | 14,260 | 46.0 | 7.4 | 104.6 | 21.7 |
| tailwind, main | 8,800 | 31.5 | 6.6 | 67.6 | 15.3 |
| tailwind, top | 8,848 | 33.0 | 7.5 | 68.7 | 16.1 |

Both read plain byte arrays here. On the `Buffer` that pngjs returns, the old
scan took up to half as long again and the new one the same, so this table
favours the old one.

On generated pages, which the same script makes when it is given no files, the
gain is smaller: 2.3 to 2.7 times, or 1.9 to 3.2 with a picture. The task asked
for three times there, and this misses it.

| Height | Mask, before | Mask, after | With picture, before | With picture, after |
|---|---|---|---|---|
| 120 | 1.0 | 0.4 | 2.3 | 0.7 |
| 400 | 4.1 | 1.7 | 5.9 | 2.7 |
| 800 | 5.8 | 2.4 | 9.3 | 4.7 |
| 8,000 | 59.9 | 26.3 | 93.1 | 46.5 |
| 16,000 | 117.5 | 52.0 | 184.0 | 94.8 |
| 30,000 | 220.4 | 95.2 | 345.7 | 177.2 |

**What costs is the differing pixel.** Judging a page against itself takes 0.35
to 0.5 ms a megapixel on either kind. Above that, each differing pixel costs
about 75 ns on a generated page and 40 to 60 on a real one. Between 2.7 and 2.9%
of a generated page's paired pixels differ, against 0 to 0.9% on the real pairs.
Most of that cost is the check for anti-aliasing: under the strict policy, which
does not make it, the differing pixels cost about a fifth as much.

The same script then judges 200 pairs, 400 to 16,000 px tall, in one process.
Peak memory was 2562 MB over the first hundred and 2523 MB over the second.

## Beside pixelmatch, odiff and iris

`packages/png/scripts/rivals-bench.mjs` runs pixelmatch 8.0.0, odiff 4.5.1 and
iris 1.3.0 over the same files, each with its own defaults, except that odiff is
asked to forgive anti-aliasing as the others do. M4 Max, Node 26.13.1,
milliseconds. "sharp" and "pngjs" are our two decoders; pngjs is the one
installed by default.

### At the size people compare

Visual regression mostly compares a component, a section or one screen. These
are crops of real captures, cut at the same place on both sides around the first
difference; the crops are not in this repository. Load about 4, median of 51
(`ROUNDS=51`). odiff's server always writes its picture, so it has no count.

From two files to a count of changed pixels:

| Crop | pixelmatch | iris | variance, pngjs | variance, sharp |
|---|---|---|---|---|
| component 320×120, react | 1.4 | 0.6 | 1.8 | 2.3 |
| card 480×360, react | 4.5 | 2.0 | 3.5 | 3.0 |
| section 1280×400, react | 9.7 | 3.7 | 12.5 | 9.7 |
| section 1280×400, tailwind | 8.0 | 2.4 | 12.0 | 9.2 |
| screen 1280×800, react | 19.4 | 7.5 | 24.1 | 17.0 |
| screen 1280×800, tailwind | 15.6 | 4.7 | 22.3 | 15.1 |
| screen 1280×800, mdn | 29.5 | 14.7 | 40.4 | 33.0 |

From two files to a picture on disk:

| Crop | pixelmatch | odiff | iris | variance, pngjs | variance, sharp |
|---|---|---|---|---|---|
| component, react | 2.8 | 1.3 | 0.7 | 3.2 | 3.7 |
| component, mdn | 2.8 | 0.8 | 0.7 | 8.3 | 8.6 |
| card, react | 11.2 | 3.5 | 2.2 | 19.0 | 18.2 |
| section, react | 29.0 | 6.9 | 3.8 | 67.3 | 62.2 |
| section, tailwind | 27.1 | 5.8 | 2.5 | 31.1 | 25.5 |
| screen, react | 58.6 | 13.5 | 7.6 | 86.8 | 74.1 |
| screen, tailwind | 55.1 | 11.5 | 4.9 | 91.7 | 79.5 |
| screen, mdn | 72.4 | 21.3 | 15.7 | 80.7 | 68.8 |

**iris is the fastest at every size, and the picture is where we lose most**: 4
to 16 times as long with sharp, and up to 19 with pngjs. Where that picture's time goes, with sharp:

| Crop | Whole | Decode | Pair rows | Judge and draw | Encode the picture | Left over |
|---|---|---|---|---|---|---|
| component, mdn | 8.9 | 0.9 | 0.3 | 0.1 | 1.0 | 6.6 |
| card, react | 18.4 | 1.3 | 1.3 | 0.3 | 5.0 | 10.5 |
| section, react | 63.8 | 1.5 | 6.0 | 0.7 | 14.9 | 40.6 |
| section, tailwind | 26.2 | 1.5 | 5.2 | 2.2 | 15.4 | 1.9 |
| screen, react | 76.9 | 2.3 | 11.8 | 1.4 | 29.8 | 31.7 |

- **What is left over is a second picture.** `diffImage` also draws and encodes
  the change sheet, then returns only the difference. Every picture figure for
  us on this page includes that sheet where one was drawn.
- **pngjs writes slowly.** Nearly all of its encoding is choosing a filter for
  each row. sharp encodes the same section in 2 ms, in a file 31 to 45% smaller.

### On whole tall pages

Median of nine, load about 5.

**iris is the fastest on every pair.** With sharp we take 1.6 to 2.7 times as
long to a count and 6.7 to 11 times as long to a picture. With the default
decoder we are between 5% faster and 28% slower than pixelmatch.

From two files to a count of changed pixels. odiff is only in
the next table.

| Pair | Height | pixelmatch | iris | variance, pngjs | variance, sharp |
|---|---|---|---|---|---|
| django, top | 29,730 | 1087 | 256 | 1028 | 417 |
| mdn, top | 21,982 | 722 | 167 | 730 | 291 |
| python, top | 14,384 | 553 | 125 | 524 | 227 |
| react, top | 14,260 | 471 | 111 | 493 | 212 |
| tailwind, top | 8,848 | 303 | 70 | 365 | 190 |
| react, unchanged | 14,164 | 344 | 61 | 391 | 121 |

From two files to a picture on disk:

| Pair | pixelmatch | odiff | iris | variance, pngjs | variance, sharp |
|---|---|---|---|---|---|
| django, top | 2514 | 681 | 256 | 2473 | 1723 |
| mdn, top | 1745 | 428 | 167 | 1820 | 1242 |
| python, top | 1253 | 359 | 125 | 1261 | 901 |
| react, top | 1133 | 264 | 112 | 1121 | 771 |
| tailwind, top | 715 | 163 | 71 | 912 | 682 |
| react, unchanged | 974 | 100 | 60 | 1035 | 662 |

The tools do not give the same answer. Each changed pair has content inserted
near the top, and we call far fewer pixels changed because we pair the rows that
moved:

| Pair | pixelmatch | odiff | iris | variance |
|---|---|---|---|---|
| django, top | 2,298,913 | 2,305,276 | 9,291,694 | 1,200,829 |
| mdn, top | 1,344,201 | 1,487,463 | 4,065,245 | 310,949 |
| python, top | 1,194,894 | 1,320,379 | 3,162,231 | 263,085 |
| react, top | 573,759 | 692,407 | 2,785,327 | 145,822 |
| tailwind, top | 1,571,644 | 1,645,860 | 1,734,424 | 528,002 |

iris reports content that moved as a separate `shift`, which this count leaves
out, and turning that off saves it at most 53 ms. Thresholds differ too, so the
counts show what each tool hands a reader, not which one is right.

The pixel loops compare directly in one case: pixelmatch 7, whose formula ours
is. At its settings, on decoded pixels compared in place, both count the same
and ours takes 1.2 to 1.4 times less time on changed pairs.

### Where our time goes on tall pages

"Encode the picture" is the difference alone, without the sheet.

| Pair | Decode, sharp | Decode, pngjs | Pair rows | Judge | Encode the picture |
|---|---|---|---|---|---|
| django, top | 99 | 677 | 277 | 37 | 1105 |
| mdn, top | 72 | 621 | 171 | 17 | 799 |
| python, top | 54 | 422 | 139 | 15 | 553 |
| react, top | 46 | 397 | 150 | 10 | 516 |
| tailwind, top | 29 | 242 | 142 | 8 | 316 |

Judging is now under a tenth of a comparison with sharp. Pairing rows alone
takes longer than the whole of iris on every pair, and with pngjs so does
decoding. With sharp, writing the picture costs more than everything before it. Those three
are what stands between this and iris; a faster judge is not.

## What the shape cost

- **Fresh memory was half the time.** A new instance for each call gave 63 ms on
  the tallest pair where a reused one gives 35. The instance is kept, weakly,
  because its memory never shrinks.
- **The grey background was the rest of the picture's time.** Dimming each
  pixel took 71 ms on that pair, and dimming each run of one colour about 30.
- The process's peak memory was within 7% of the old version's over the ten
  pairs, apart from the first, where it was 13% higher.
- **The colour distance is asked for in batches.** Row pairing sends a row's
  differing pixels at once, and takes the time it did or up to 17% less over
  twelve pairs. The shape check first sent every neighbour and took 22 to 27%
  longer; sending only neighbours in different colours put it within 3%.
- **Raster keeps its own colour distance**, for the severity metric. It lays a
  translucent pixel over white where the judge, as pixelmatch does, lays it over
  a checkerboard: half-transparent black beside mid-grey is 0 to one and 0.15 to
  the other. One function would change one of the two answers.
- A comparison has to fit WebAssembly's 4 GiB. By the sizes it allocates, that
  is about 330 million pixels with a mask and a picture; no run tried it.

## Where it runs

The module is compiled synchronously on a browser's main thread. Chromium 156
and WebKit 27.2 both accept it. Under a Content Security Policy without
`'wasm-unsafe-eval'`, both refuse it. Firefox was not tried.
