# Nearest first moved the signal, not the finish

**Date:** 2026-12-17

A shard used to start its test files in whatever order the runner chose. Since
[#2645](https://github.com/Variance-Authority/variance-authority/pull/2645) it
starts the files one import from the change, then those two imports away, then
the rest, longest first in each group. A full run on `main` follows the same
order. The aim was an earlier failure without a longer tail. This entry records
what it did to this repository's own `main` builds.

**The tests near a change now finish sooner. The builds do not.** The slowest
unit and Chromium shards take as long as they did, within the spread between
builds. Integration got slower, for a reason not established. Each shard
also paid several seconds to learn the distances.

## What was compared

| Group | Builds of `main` | Order |
|---|---|---|
| Before | 14 green builds, 16 and 17 December | The runner's own |
| Between | `352cf6b19`, `5d619c89d` | Mostly longest first, because a build that read the record of its own commit saw no change to measure from; fixed in [#2665](https://github.com/Variance-Authority/variance-authority/pull/2665) |
| After | `394f461db`, `ee973af17`, `cf0de65e5` | Nearest first, then longest first |

`5c07c637f` falls between the last two groups and is left out: it failed in
`shared`, a job that does not order its files.

Three builds are few, and each carries a different change. Read the figures as
a direction, not as a rate.

## When the near tests were done

For each shard, the moment its last file within two imports of the change
finished, counted from the runner's start, so without the seconds spent
learning the order. Each cell is the median shard of one
build. Distances for every build were computed afterwards in the same way. The
logs of four earlier builds were read; one changed nothing within two
imports of a test.

| Slice | Before, three builds | After, three builds |
|---|---|---|
| Unit | 94, 112, 177 s | 66, 44, 77 s |
| Integration | 131, 116, 148 s | 114, 121, 65 s |
| Chromium | 82, 107, 63 s | 39, 41, 9 s |

As a share of the shard's run, unit went from 96–100% to 36–48%, integration
from 89–100% to 55–78%, and Chromium from 50–91% to 8–35%. The near files are
not the same files in each build, so part of the difference is the change and
not the order. Integration gains least: a slice of 160-odd long files has
few files per shard, and a near one is often long itself.

No build in either group failed in a slice, so this is when a near failure
would have been known at the latest. No real failure was caught earlier here.

## What a build cost

Seconds in the `test` step, median (range), at equal shard counts:

| Slice | Slowest shard, before | After | All shards, before | After |
|---|---|---|---|---|
| Unit, 4 shards | 183 (151–196), 13 builds | 172 (157–186), 3 builds | 579 (498–747) | 583 (574–611) |
| Integration, 8 shards | 181 (147–202), 5 builds | 206 (205–207), 2 builds | 1,108 (988–1,166) | 1,264 (1,244–1,284) |
| Integration, 9 shards | 172 (155–187), 6 builds | 173, 1 build | 1,136 (1,071–1,281) | 1,288, 1 build |
| Chromium, 5 shards | 149 (113–168), 10 builds | 160 (149–168), 3 builds | 610 (542–682) | 648 (600–663) |

Unit and Chromium stay inside their earlier ranges. Integration does not. Total
runner time per build had a median of 5,565 s before (4,599–6,549) and 5,369 s
after (5,214–5,469). The time from push to the end of the build is left out:
it ran from 14 to 70 minutes before the change, mostly waiting for runners.

**Integration takes longer, and the cause is not known.** Over the same files,
the time the runner printed for each, as a median of four builds before and
three after, adds up to 1,015 s before and 1,106 s after, about 9% more. 97 files were slower
and 66 faster, and the largest rises are in `proves-rstest`, `proves-kept` and
`proves`. The two builds between, which ran mostly longest first, were as slow.
Either order can put long files side by side, and other changes landed in the
same hours; nothing here separates the two.

## What learning the order cost

To know the distances, each shard built the source index before its tests.
Seconds from the start of the `test` step, median shard:

| How the shard learns the distances | Runner starts | Order known | Where it was measured |
|---|---|---|---|
| Builds the full index | 5.3 | 5.7 | 19 shards of one run |
| Builds the imports only, `--fast-index` | 2.8 | 4.4 | 16 shards of one run |
| Reads them beside the recorded times | 0.7 | 1.5 | 17 shards of one run |

The runner started after 1.2 s before any of this. `main` moved to the second row in
[#2676](https://github.com/Variance-Authority/variance-authority/pull/2676).
The third is
[#2686](https://github.com/Variance-Authority/variance-authority/pull/2686),
measured on its branch and open when this was written.

## What it taught

- **An order is judged by when its signal arrives.** The finish of a shard is
  set by how the work was split, and the order inside it barely moved it.
- **The first version recomputed what the run already knew.** One job reads the
  recorded times for every shard, and the distances could travel with them. Each
  shard built an index instead.
- **A build can read the record of its own commit.** Seven of 17 recent builds
  of `main` did, and then there is no change to be near to. The tests passed and
  only the shard logs of real builds showed it.
