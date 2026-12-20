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
builds, and so does the runner time of a whole build. Integration reads higher,
on too few builds to say how much or why. Each shard also pays a few seconds to
learn the distances.

## What was compared

| Group | Builds of `main` | Order |
|---|---|---|
| Before | The last 16 green builds, `440e1548b` to `74f85b141` | The runner's own |
| Between | `352cf6b19`, `5d619c89d` | Mostly longest first, as below |
| After | `394f461db`, `ee973af17`, `cf0de65e5` | Nearest first, then longest first |

The two builds between mostly found nothing to be near to. The first, and the Chromium
shards of the second, read the record of their own commit and so saw no change,
which [#2665](https://github.com/Variance-Authority/variance-authority/pull/2665)
fixed. Most other shards of the second held no test within two imports.

`5c07c637f` falls after them and is left out: it failed in
`shared`, a job that does not order its files.

Three builds are few, and each carries a different change. Read the figures as
a direction, not as a rate.

## When the near tests were done

For each shard, the moment its last file within two imports of the change
finished, counted from the runner's start, so without the seconds spent
learning the order. Each cell is the median shard of one
build. Distances for every build were computed afterwards with
`changeHops`, the function the shards use, from the commit of the record that
build read. The logs of `5aafb8845`, `74f85b141`, `c3f93e014` and `ea971b772`
were read for the earlier group; the last changed nothing within two imports of
a test. A shard with no near file is left out, and unit ran on five shards in
two of the earlier builds and on four in the rest.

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
| Integration, 8 shards | 183 (147–202), 6 builds | 206 (205–207), 2 builds | 1,121 (988–1,166) | 1,264 (1,244–1,284) |
| Integration, 9 shards | 171 (155–187), 7 builds | 173, 1 build | 1,152 (1,071–1,281) | 1,288, 1 build |
| Chromium, 5 shards | 145 (113–168), 12 builds | 160 (149–168), 3 builds | 610 (542–682) | 648 (600–663) |

Earlier builds that ran on a shard count no build in the later group used are left out of the
table: three of unit, three of integration and four of Chromium. The three of
integration, on seven shards, took 212 to 235 s in the slowest and 1,194 to
1,263 s in all.

Unit and Chromium stay inside their earlier ranges. Total runner time per build
had a median of 5,359 s before (4,599–6,549) and 5,369 s after (5,214–5,469).
The time from push to the end of the build is left out:
it ran from 14 to 70 minutes before the change, mostly waiting for runners.

**Integration reads higher, and the cause is not known.** On eight shards both
later builds are above every earlier one. On nine, the slowest shard is inside
the earlier range and the sum is 7 s above it. Learning the order is part of it,
at a few seconds a shard.

The time the runner printed for each file, as a median of four builds before and
three after, says the same of the files themselves:

| Slice | Before | After | Files slower | Files faster |
|---|---|---|---|---|
| Unit | 971 s | 878 s | 332 | 1,069 |
| Integration | 1,015 s | 1,106 s | 97 | 66 |
| Chromium | 501 s | 509 s | 40 | 56 |

Unit fell by as much as integration rose, so a change of this size may be the
spread between machines. In integration the largest rises are in
`proves-rstest`, `proves-kept` and `select-native`. The two builds between, which
ran mostly longest first, were as slow. Either order can put long files side by
side, and other changes landed in the same hours; nothing here separates them.

## What learning the order cost

To know the distances, each shard built the source index before its tests.
Seconds from the start of the `test` step, median shard:

| How the shard learns the distances | Runner starts | Order known | Where it was measured |
|---|---|---|---|
| Builds the full index | 5.3 | 5.7 | 19 shards of one run |
| Builds the imports only, `--fast-index` | 2.8 | 4.4 | 16 shards of one run |

Before any of this the runner started after 0.7 to 0.8 s. `main` moved to the
second row in
[#2676](https://github.com/Variance-Authority/variance-authority/pull/2676), so
`394f461db` built the full index and the two later builds did not.

## What it taught

- **An order is judged by when its signal arrives.** For
  unit and Chromium the finish did not move beyond its usual spread; for
  integration that is not known.
- **The first version recomputed what the run already knew.** One job reads the
  recorded times for every shard, and the distances could travel with them. Each
  shard built an index instead.
- **A build can read the record of its own commit.** Seven of 17 recent builds
  of `main` did, and then there is no change to be near to. The tests passed and
  only the shard logs of real builds showed it.
