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

Aligning the same pairs took 117 to 246 ms in an earlier run.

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
`'wasm-unsafe-eval'`, both refuse it. Firefox was not tried. No other
comparison tool was run beside it, so nothing here says how it compares with one.
