# Row pairing in Rust

**Date:** 2027-01-02

Pairing the rows of two screenshots moved from TypeScript into the Rust module
that already judged their pixels ([journal 0083](0083-the-pixel-judge-in-rust.md)).
Every pairing is the same as before, and the TypeScript is deleted.

**Pairing takes 0.14 to 0.19 of the time it did on generated pages.** A whole
comparison with sharp, from two files to a count, takes 28 to 55% less on crops
the size of a section or a screen. Drawing the picture as well takes 12 to 26%
less, because encoding it is most of that time and did not change.

## What was measured

`packages/png/scripts/pairing-bench.mjs`, kept in git history only since the
module stopped exporting row pairing by itself, ran the last TypeScript pairing
beside the Rust one in one process. It compared the answers, then timed each, with copying into the
module's memory included. Median of 21, M4 Max, Node 26.13.1, load about 11,
milliseconds. Generated pages, 1280 wide:

| Pair | TypeScript | Rust | Rust / TypeScript |
|---|---|---|---|
| 400 tall | 4.23 | 0.58 | 0.14 |
| 400 tall, as six columns | 3.86 | 0.73 | 0.19 |
| 400 tall, against itself | 1.85 | 0.30 | 0.16 |
| 800 tall | 6.83 | 1.00 | 0.15 |
| 800 tall, as six columns | 7.03 | 1.28 | 0.18 |
| 800 tall, against itself | 3.78 | 0.61 | 0.16 |
| 8,000 tall | 76.99 | 13.07 | 0.17 |
| 16,000 tall | 156.31 | 27.15 | 0.17 |
| 30,000 tall | 282.52 | 46.69 | 0.17 |

Crops of real captures, and the ten full pages of journal 0083. Neither is in
this repository:

| Pair | TypeScript | Rust | Rust / TypeScript |
|---|---|---|---|
| component 320×120, react | 0.33 | 0.13 | 0.38 |
| component 320×120, mdn | 0.28 | 0.04 | 0.13 |
| card 480×360, react | 1.48 | 0.24 | 0.16 |
| section 1280×400, react | 4.06 | 0.65 | 0.16 |
| section 1280×400, tailwind | 6.98 | 1.62 | 0.23 |
| screen 1280×800, react | 8.50 | 1.44 | 0.17 |
| screen 1280×800, tailwind | 13.91 | 3.90 | 0.28 |
| screen 1280×800, mdn | 10.50 | 2.31 | 0.22 |
| ten full pages, 8,800 to 29,730 tall | 75 to 268 | 13 to 39 | 0.12 to 0.19 |

One pair is above a third: the react component, where 0.2 ms is saved.

**No pairing differs**, on any pair above or on 20,000 small random pairs whose
rows repeat, move, blend and change, translucent pixels included.

## Where the time went

On the generated 1280×800 page:

| Step | TypeScript | Rust |
|---|---|---|
| Read the pixels as words, with every fully transparent pixel made the same | 2.56 | 0.38 |
| Copy both images into the module | none | 0.11 to 0.13 |
| Pair the rows | about 4.3 | 0.44 to 0.45 |

- **The first step had to move too.** With only the pairing in Rust the ratio was
  0.42 to 0.47, and that loop, still TypeScript, was 80% of what was left.
- **Copying is cheap enough to do for each call.** Six narrow columns cost 0.15
  to 0.28 ms more than one whole pairing.

## What the shape cost

The module grew from 7,268 to 52,216 bytes, because the compiler inlines and
vectorises the loops. Built for size it is 32,667 bytes and pairing takes about
twice as long: 2.72 ms against 1.43 on the react screen. On the generated pages
that is 0.27 and 0.30 of the TypeScript time for the whole width, and 0.34 as
six columns, just above a third. `opt-level` 2 saves 4 KB and no time. It stays
built for speed.

There is no hand-written vector code.

## Beside pixelmatch, odiff and iris

`packages/png/scripts/rivals-bench.mjs`, over the same eight crops: `main` before
this change, then this change, one after the other. pixelmatch 8.0.0, odiff
4.5.1, iris 1.3.0, M4 Max, Node 26.13.1, load 8 and then 5, median of 51,
milliseconds. The other tools' figures are from the second run; the first gave
the same within 0.5 ms on a count and 0.4 on a picture. The crops may not be the
ones journal 0083 timed, so read each table within itself.

From two files to a count of changed pixels. odiff always writes its picture, so
it has no count:

| Crop | pixelmatch | iris | ours, pngjs, before | after | ours, sharp, before | after |
|---|---|---|---|---|---|---|
| component, react | 1.6 | 0.7 | 1.9 | 1.6 | 2.5 | 2.0 |
| component, mdn | 1.5 | 0.6 | 0.8 | 0.6 | 1.4 | 1.1 |
| card, react | 5.4 | 2.7 | 7.3 | 6.0 | 6.7 | 5.3 |
| section, react | 15.2 | 7.4 | 12.0 | 7.5 | 7.0 | 3.9 |
| section, tailwind | 9.5 | 3.7 | 20.5 | 12.1 | 17.1 | 8.6 |
| screen, react | 26.3 | 13.4 | 22.7 | 13.7 | 13.2 | 5.9 |
| screen, tailwind | 19.7 | 8.1 | 35.2 | 21.7 | 27.6 | 13.0 |
| screen, mdn | 30.3 | 15.0 | 44.7 | 34.4 | 36.8 | 26.5 |

From two files to a picture on disk:

| Crop | pixelmatch | odiff | iris | ours, pngjs, before | after | ours, sharp, before | after |
|---|---|---|---|---|---|---|---|
| component, react | 2.9 | 1.1 | 0.8 | 3.2 | 2.8 | 3.8 | 3.4 |
| component, mdn | 2.6 | 0.8 | 0.7 | 2.0 | 1.8 | 2.7 | 2.4 |
| card, react | 11.0 | 3.6 | 2.7 | 12.7 | 11.4 | 12.3 | 10.6 |
| section, react | 32.2 | 9.6 | 7.1 | 28.3 | 23.4 | 25.2 | 20.4 |
| section, tailwind | 26.3 | 6.8 | 3.5 | 36.3 | 27.7 | 33.4 | 24.8 |
| screen, react | 61.1 | 17.2 | 13.2 | 54.9 | 50.3 | 48.3 | 42.5 |
| screen, tailwind | 55.9 | 15.0 | 8.3 | 69.5 | 55.5 | 61.4 | 48.0 |
| screen, mdn | 68.2 | 21.0 | 15.2 | 76.8 | 68.6 | 70.4 | 61.4 |

The same runs, on decoded pixels: pairing, with everything `alignRows` does
around it, and the scan under both policies with no row paired, so it finds more
to judge than a real comparison does:

| Crop | Pair rows, before | after | Scan in place, after |
|---|---|---|---|
| component, react | 0.3 | 0.1 | 0.9 |
| component, mdn | 0.3 | 0.0 | 1.0 |
| card, react | 1.2 | 0.2 | 3.5 |
| section, react | 3.8 | 0.6 | 9.6 |
| section, tailwind | 9.1 | 2.7 | 2.8 |
| screen, react | 8.9 | 1.4 | 15.9 |
| screen, tailwind | 18.4 | 6.3 | 8.7 |
| screen, mdn | 10.1 | 2.2 | 20.2 |

- **To a count, ours with sharp is now faster than iris on two crops**, the react
  section and the react screen, and slower on the other six.
- **To a picture, iris is the fastest on every crop**, 3 to 7 times as fast as
  ours with sharp. What is left there is writing the picture.
- **On the tailwind screen pairing is still about half**: 6.3 of 13.0 ms to a
  count with sharp, a third of the 18.4 it took.

The five tall pages of journal 0083, and one more pair of the react page, the
same way, median of 5, load 7 before the change and 17 after it. The other tools'
figures are from the run after it.

From two files to a count:

| Page | Height | pixelmatch | iris | ours, pngjs, before | after | ours, sharp, before | after |
|---|---|---|---|---|---|---|---|
| django | 29,730 | 1,179 | 262 | 963 | 798 | 377 | 190 |
| mdn | 21,982 | 752 | 173 | 722 | 582 | 292 | 132 |
| python | 14,384 | 580 | 130 | 509 | 414 | 214 | 104 |
| react | 14,260 | 461 | 108 | 474 | 357 | 204 | 79 |
| react, second pair | 14,212 | 451 | 107 | 526 | 378 | 251 | 101 |
| tailwind | 8,848 | 310 | 73 | 369 | 262 | 193 | 79 |

From two files to a picture on disk:

| Page | pixelmatch | odiff | iris | ours, pngjs, before | after | ours, sharp, before | after |
|---|---|---|---|---|---|---|---|
| django | 2,422 | 699 | 263 | 2,196 | 2,048 | 1,608 | 1,402 |
| mdn | 1,671 | 416 | 170 | 1,610 | 1,462 | 1,198 | 1,007 |
| python | 1,217 | 368 | 127 | 1,627 | 1,015 | 1,416 | 707 |
| react | 1,053 | 255 | 106 | 1,136 | 941 | 819 | 642 |
| react, second pair | 1,058 | 246 | 104 | 1,103 | 948 | 844 | 644 |
| tailwind | 680 | 166 | 72 | 737 | 610 | 566 | 428 |

- **To a count, ours with sharp is faster than iris on five of the six**, and
  slower by 6 ms on tailwind. Before this change iris was faster on all six.
- **To a picture, iris is 5 to 6 times as fast** as ours with sharp.
- The python picture before the change is likely too slow by a few hundred
  milliseconds: pairing saves about 110 ms there, as the count shows.
