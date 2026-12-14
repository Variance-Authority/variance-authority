# Results

Scored by `report.mjs` from the runs `run.mjs` kept. Arms are named as in
`PROTOCOL.md`: A is today's record and `compareReadings`, B a call tree with
shallow values, C the same with a digest of contents. B is scored from its own
shallow recordings (`STORY_SHALLOW=1 node report.mjs`), C from the deep ones, and
a repeat is counted only where it could be compared.

**The rule says yes.** Excalidraw fails it, so its replacement, Actual, was
measured as the protocol says, and passes: B parts planted cases A misses in
Hono and in Actual, and under 1% of same-side cases part after one repeat in
both. C finds no more than B, so B is the answer. Not measured: Hono's four
further refactors, every refactor in Excalidraw and Actual (below), and any
runner but Vitest.

## Hono

| | B | C |
|---|---|---|
| Same side twice, cases compared | 11996 | 11996 |
| parted with no repeat | 146 | 192 |
| head-side cases with a repeat | 5958 | 5958 |
| parted after one repeat | 8 | 7 |
| cannot tell: two cases share the name | 80 | 80 |
| Planted cases green on both sides | 660 | 660 |
| parted | 618 | 618 |
| first call is the planted function | 406 | 390 |
| Cases with no plant of their own | 8170 | 8170 |
| parted | 9 | 19 |
| Cases red on the base under the commit's tests | 29 | 29 |
| parted | 25 | 29 |

- **The eight that stay after a repeat** (0.13%) were not classified again
  after the recount; under the earlier count the two that stayed were a logged
  duration (`0ms`, `1ms`) and a branch a test takes at random.
- **The 42 missed** are one plant: an anonymous callback inside
  `PatternRouter.add`. The edit touches it, so it has no counterpart and is
  read as its caller, and its string ends in a `RegExp`, whose source neither
  arm reads. The answer given is *same*, which is wrong.
- **The cases parted with no plant of their own** are all under two plants in
  the RegExpRouter's `node.ts`. The examples read part in the matcher, which
  fits a matcher built outside the case; that cause is not checked.
- **B misses four red cases** in `397574c1a` and `79bd2775d`.

Real changes, with the tests at the parent's text. Every case stayed green.

| Change | Cases parted (B, C) | First call | Class |
|---|---|---|---|
| `408dd6b24` | 11, 11 | `add` of LinearRouter and PatternRouter throws with the path, not `undefined` | caused by the change; reached the test, no assertion reacted |
| `528c479b6` | 2, 2 | the two unsteady cases above | noise |
| the other six | 0, 0 | | |

The case pairs behind that table, 4,386 in all, under B:

| Change | Same | Cannot tell | Parted |
|---|---|---|---|
| `ee0897943` | 19 | 0 | 0 |
| `528c479b6` | 804 | 7 | 2 |
| `3df015d5a` | 977 | 3 | 0 |
| `408dd6b24` | 574 | 0 | 11 |
| `e04b4f2fd` | 264 | 0 | 0 |
| `397574c1a` | 260 | 0 | 0 |
| `79bd2775d` | 258 | 0 | 0 |
| `1821a1c16` | 1,196 | 11 | 0 |
| all | 4,352 | 21 | 13 |

Refactors: `dac5d5794` parts 58 cases at `addRoute`, handed `"GET"` for `"get"`;
this is *internal*, and no first parting reached the test. The other three part
none.

In `3df015d5a` janus said no process read `pattern-router/router.ts` at the
base's text under the chosen tests, so its base runs are not shown to be the
base's. They are in the counts above.

Under the rule B passes in Hono: it parts 38 planted cases A misses, 8 of
the 5,958 same-side cases that had a repeat (0.13%) part after it, and C finds no more.

Size of C's story, compressed: 121 bytes a case at the median, 807 at the 90th
percentile, 240,925 at most; 19, 183 and 44,068 calls.

## Excalidraw

Run on 2026-12-10 and 11 at load averages 1.7 to 20, beside each time in the
kept runs. Today's arm (A) first failed to load in this Vitest, which bundles
the config; `harness/vitest.config.mjs` now imports the plugin by URL, and the
48 runs were made again.

A is scored on the planted runs' same-side pair, B and C on the real changes'
repeats, so their first rows count different cases. A's figures are with
references corrected (as it is: 956 and 2,828).

| | A | B | C |
|---|---|---|---|
| Same side twice, cases compared | 1790 | 3842 | 3842 |
| parted with no repeat | 935 | 2457 | 2716 |
| head-side cases with a repeat | | 1921 | 1921 |
| parted after one repeat | | 591 | 109 |
| Planted cases green on both sides | 57 | 57 | 57 |
| parted | 57 | 57 | 57 |
| first call is the planted function | | 27 | 23 |
| Cases with no plant of their own | 5306 | 5306 | 5306 |
| parted | 2746 | 766 | 1142 |

- **The rule's first test fails here.** Of the 1,921 head-side cases that
  had a repeat, 31% of B's and 5.7% of C's still part after it, over the 1% the protocol
  allows. 542 of B's 591 part first at `getDateTime`, a clock read to the minute:
  whether it parts depends on the minute turning between two readings, not on the
  arm: 48 of C's 109 part there too. Without that function B leaves 49 (2.6%)
  and C 61 (3.2%), still over 1%.
- **A finds every planted case too**, so B and C find nothing A misses. The
  rule's second test fails here as well. A is no sound answer either: it
  parts 52% of its same-side cases and 2,746 of 5,306 untouched ones.
- All 28 cases the commits' own tests turned red on the base are parted by
  both B and C.
- The cases parted with no plant of their own are not classified: a plant in
  an element file is reached by most of the app's tests, so many of them may
  be real.
- One case of `actionClipboard` failed once on the unchanged head, at load
  12.8: the suite is not steady under load.

Real changes, with the tests at the parent's text: B parts 4 to 164 cases a
change, with 1 to 10 distinct first calls. They are not classified. In
`597a2c8fc` janus did not show the base runs were the base's; they are in
those counts.

Refactors: 1,500 commits held seven, not the eight the protocol asks for.
janus refused all seven (`Not the base's run`): the test files
picked import none of the served files, so nothing read them at the base.
That refusal is right, and it leaves the refactors unmeasured.

Time, on the real changes' runs of about 13 s: a served run (janus, no story)
costs 1.6% over a plain run at the median (from -22% to +3.7%, the -22% a
plain run at load 6.7); on the refactors' runs of about 1.7 s it costs 17 to
33%, about 0.2 to 0.6 s that looks fixed. A recorded run costs 2.6 times a
plain one at the median (34 s against 13 s). `02fbf77de` ran at loads 16.7 to
20, above the 16 cores; without it the figures are 1.5% and 2.62 times.
Size of C's story: 10,047 calls a case at the median, 18,323 at the 90th
percentile, 148,366 at most; 46 KB, 90 KB and 1.3 MB.

## Actual (the application's replacement)

actualbudget/actual at `10a8b3486`, measured because Excalidraw fails the
rule. Its source is `packages/loot-core/src/`, the one package whose tests run
under Node; the web and desktop packages are not measured. Run on 2026-12-11,
04:45 to 08:01 UTC, at load averages 1.9 to 43, beside each time in the kept
runs. Vitest 5 keeps transforms on disk by a key that misses the recorder's
mode, so a first pass read recorded code in its plain runs; it was discarded,
and the harness turns that cache off for Actual.

| | A | B | C |
|---|---|---|---|
| Same side twice, cases compared | 2424 | 4504 | 4504 |
| parted with no repeat | 96 | 134 | 131 |
| head-side cases with a repeat | | 2223 | 2221 |
| parted after one repeat | | 4 | 4 |
| cannot tell: the story was cut | | 56 | 59 |
| Planted cases green on both sides | 9 | 9 | 9 |
| parted | 3 | 9 | 9 |
| first call is the planted function | | 8 | 8 |
| Cases with no plant of their own | 7146 | 7146 | 7146 |
| parted | 206 | 2 | 2 |

- **Both tests pass.** 4 of 2,223 cases (0.18%) part on the same side after
  one repeat, and B parts the 6 planted cases A misses; in each, A's answer
  left a file out. C parts nothing B does not.
- Nine planted cases is a small sample: a plant in most `loot-core` files is
  reached by few of the tests picked for it.
- 22 of the 23 cases the commits' own tests turned red on the base are parted
  by B and C. The one left is in `c58dd37c5`, whose base run janus refused.
- Real changes, with the tests at the parent's text: B parts 0 or 1 case a
  change. janus refused the base runs of `a89df960f`, `c58dd37c5` and
  `9e80790d6` (`Not the base's run`); their counts are of the head alone.
- No refactor: 1,500 commits held none that touch only `loot-core` source.

Time, on runs of about 7.5 s: a served run costs 2% over a plain run at the
median (−15% to +231%, the +231% one run of 25 s at load 8.2). Recording B
costs 1.8 times a plain run (1.5 to 2.6); recording C costs 14 times (13 to
21), because one test file, `aql/schema/executors.test.ts`, records on one
worker for about 100 s, and 3 or 4 of its cases fail only when
recorded. Size of C's story: 106 calls a case at the median, 14,388 at the
90th percentile, 1,804,121 at most; 1 KB, 57 KB and 4.9 MB.

## Deviations

1. **Refactors are picked from 1500 commits, not 400.** 400 held four in Hono
   and none in Excalidraw. The real changes picked are the same. The further
   ones have not run.
2. **The comparator was corrected after Hono was scored.** A repeat noted an
   unsteady argument but not the same argument at exit, so it came back as a
   difference. C's false partings went from 30 to 2 and its partings with no
   plant from 57 to 19; B's figures did not change. Excalidraw had not been
   scored.
3. **Arm A's first two scorings on Hono are discarded.** In the first, planted
   runs were refused because the setup file was outside the repository. In the
   second, the setup file was recorded as source, so A reported the helper that
   plants the difference: 660 of 660 planted and 1137 of 8170 others. Neither
   figure says anything about A. It runs again with the file in `node_modules`.
4. **Test files that import a change are found by a walk of import
   statements**, since `vitest related` lists no files.
5. **Hono's times are not clean.** Other sessions ran on the machine, with a
   load average of 8 to 23. Hono's plain and recorded runs will be timed again.

## Found on the way

`acrossRuns` in `packages/sense/src/story/compare.ts` takes the number off
`app=ref12` and leaves it on `app.routes=ref1700`, so two runs that did the
same can be told apart by the order objects were met. Not fixed here.

## Does removing noise remove real differences?

On Hono's 660 planted cases, B and C each part 618 with no repeat and the same
618 after one. The first call named moved in 2. Noise was found in only 8 of the
660, so this says little about a project with more of it.

## What today's comparison finds

Arm A, scored on all 660 planted cases from stories whose harness was not
recorded as source (`today.mjs` refuses one that was). Two readings of the
checkout against one of the other side. `overlap.mjs` prints it by plant.

| | A as it is | A, refs corrected | Call tree (B) |
|---|---|---|---|
| planted, parted | 585 of 660 | 580 of 660 | 618 of 660 |
| no plant hit, parted | 231 of 8,170 | 17 of 8,170 | 9 of 8,170 |
| same side, parted | 4 of 3,637 | 4 of 3,637 | 8 of 5,958, after one repeat |

- B parts every planted case the corrected A parts, and 38 more.
- **The 38** all first part at a returned number or string in the planted file:
  `compareKey` 34, `replaceUrlParam` 3, `signalToText` 1. Today's record notes
  neither.
- **The 42 nobody finds** are the one callback named above.
- The correction costs 5 partings and removes 214 of 231 false ones. All five
  were read: each parted only by an object's number, such as `app.routes=ref1580`.
- A leaves a file out of all 80 planted cases it does not part.

**A smaller record, modelled** (`lines.mjs`). One line for each primitive a
named function returns and for each throw, with no nesting, compared as a story's
lines already are. It was thought of after the score, so it is not in the
protocol, and it is read off B's kept trees, not recorded.

| | These lines alone | With A, refs corrected |
|---|---|---|
| planted, parted | 618 of 660 | 618 of 660 |
| no plant hit, parted | 39 of 8,170 | 55 of 8,170 |
| the 11 cases of `408dd6b24` | 11 | 11 |

- 38 of the 39 are a random form boundary, with one reading on the planted side.
  With two readings of each side, no real change but `408dd6b24` parts a case.
- With anonymous functions noted as well, it parts all 660.
- **It is many lines:** 3.2 million of the 5.7 million calls read return a
  primitive or throw. What that costs a story is not measured.
- **The plants favour it.** A plant changes what a function returns, which is
  what these lines hold. `408dd6b24` is the only real change that shows it.

### Earlier checks, kept for what they show

Two checks that start no test came before the score. The table below is
replaced by the one above: on the same file the valid score is 482 as it is and
481 corrected, so the correction costs 1 parting there, not 18.

**The two texts of a change, through today's recorder** (`texts.mjs`).
`408dd6b24`, whose 11 cases part in the call tree, has the same regions and the
same noted values at both texts, so today's record cannot hold the difference.
`dac5d5794`, whose 58 cases part, notes `addRoute`'s `method` at both texts, so
the record should hold `'get'` against `'GET'`. No story of either was taken.

**The stories kept from arm A's second, discarded run** (`kept.mjs`). They cover
one planted file, `reg-exp-router/node.ts`, 3 plants, 990 cases, two readings of
the checkout against one. The setup file's own places, orders and noted value
are filtered out afterwards, so this is provisional. Cases green on both sides:

| | As it is | Every ref's number taken off | Call tree (B) |
|---|---|---|---|
| planted, parted | 499 of 515 | 481 of 515 | 515 of 515 |
| no plant hit, parted | 225 of 2,378 | 11 of 2,378 | 9 of 2,369 |
| same side, parted | 2 of 990 | 2 of 990 | not scored here |

- The ref defect above causes most of the false partings: 214 of 225.
- The 18 planted cases that stop parting, 499 to 481, parted only by an
  object's number. All are under one plant. 25 of its 60 parted cases have no
  place or line apart from such a number, on `task.suite`, `app.routes` or
  `request.raw`, and 7 of the 25 still part by an order. The number says that
  another count of objects was made before, not what the plant did, so no
  finding about the plant is lost.
- The planted file was left out of all 515 planted cases, so today's comparison
  finds them only by what the difference did to other files.
- The 34 planted cases it misses all had that file left out.
- 474 planted cases part by a place or a line: 26 entries when grouped by the
  first difference listed, 202 when grouped by all of them.
- 3 names are shared by two cases of one run, which the store keeps as two
  readings of one case.
