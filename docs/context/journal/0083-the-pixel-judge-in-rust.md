# The pixel judge in Rust

**Date:** 2027-01-02

The scan that counts, grades and draws changed pixels moved from TypeScript to
Rust, compiled to a WebAssembly module of 6,870 bytes. Counts, masks and
pictures are byte-equal on every pair below.

**The scan is 3.5 to 6 times faster without a picture and 3.7 to 4.7 times with
one. A comparison is not**: pairing the rows comes first, is still TypeScript, and on these
pages takes longer than the old scan did.

## What was measured

Ten pairs of real documentation pages, 1280 pixels wide, each judged under the
default and the strict policy after its rows were aligned. Median of nine runs,
both versions in one process, on an M4 Max with a load average of 4.4. Milliseconds.

| Pair | Height | Mask, before | Mask, after | With picture, before | With picture, after |
|---|---|---|---|---|---|
| django, main | 29,682 | 122.8 | 34.2 | 244.4 | 64.9 |
| django, top | 29,730 | 123.0 | 35.1 | 244.3 | 66.4 |
| mdn, main | 21,934 | 73.1 | 13.5 | 163.3 | 35.2 |
| mdn, top | 21,982 | 73.2 | 13.4 | 163.6 | 35.8 |
| python, main | 14,336 | 58.3 | 14.7 | 117.5 | 30.5 |
| python, top | 14,384 | 58.7 | 14.7 | 117.9 | 29.5 |
| react, main | 14,212 | 45.8 | 9.6 | 105.8 | 22.8 |
| react, top | 14,260 | 46.0 | 7.6 | 104.8 | 22.4 |
| tailwind, main | 8,800 | 31.8 | 6.7 | 68.4 | 15.1 |
| tailwind, top | 8,848 | 33.2 | 7.4 | 69.0 | 16.4 |

On generated pages, which anyone can rebuild with
`node packages/png/scripts/judge-bench.mjs`, the gain is smaller: 3.9 times at
800 rows and 2.2 times from 8,000 to 30,000, or 2.5 and 1.9 with a picture.
Their rows are random noise, so far more pixels reach the slow path than on a
page of text. The task asked for three times there, and this misses it.

| Height | Mask, before | Mask, after | With picture, before | With picture, after |
|---|---|---|---|---|
| 800 | 10.7 | 2.8 | 12.5 | 4.9 |
| 8,000 | 59.3 | 26.7 | 88.9 | 47.9 |
| 16,000 | 116.0 | 52.4 | 177.4 | 94.7 |
| 30,000 | 216.8 | 96.9 | 330.5 | 177.6 |

## Beside pixelmatch, odiff and iris

`packages/png/scripts/rivals-bench.mjs` runs pixelmatch 8.0.0, odiff 4.5.1 and
iris 1.3.0 over the same files. Same machine, load about 5, Node 26.13.1, median
of nine, milliseconds. Each has its own defaults, except that odiff is asked to
forgive anti-aliasing as the others do. "sharp" and "pngjs" are our two decoders;
pngjs is the one installed by default.

**iris is the fastest on every pair.** With sharp we take 1.6 to 2.7 times as
long to a count and 6.7 to 11 times as long to a picture. With the default
decoder we are between 5% faster and 28% slower than pixelmatch.

From two files to a count of changed pixels. odiff's server always writes its
picture, so it is only in the next table.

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

## Where our time goes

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

## Where it runs

The module is compiled synchronously on a browser's main thread. Chromium 156
and WebKit 27.2 both accept it. Under a Content Security Policy without
`'wasm-unsafe-eval'`, both refuse it. Firefox was not tried.
