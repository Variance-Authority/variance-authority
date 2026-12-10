# Results: every story of a suite read together

Measured 2026-12-10 at `8460f3d1c`, by [PROTOCOL.md](PROTOCOL.md).

## The issues and the words

- **#2258** lists, for every function at once, the inputs no case handed it.
- **#2273** names the values either side of a constant a guard compares with, as
  fast-check arbitraries.
- **#2274** folds the recorded values into states and the moves between them.

A *story* is the recorded tape of one test case: the branches it entered, with a note
of what each function was handed. A *class* is a kind of value, such as `null`, `''` or
a negative number. A listed class is one no case handed and some guard tells apart. It is
*first-tier* when the guard would send it where nothing handed went, and
*second-tier* when it would go where another falsy or nullish class already went.
A *shell* function is one a test calls directly. #2258 lists those first.

## Answer

**No, not as #2258 orders it.** Six of the ten fixed functions fall outside the
first 10, and #2258 set six as evidence against the order. Of the four inside, one
(T5) is in a list of nine, where any order would put it.

**The larger limit is what the read can name.** The needed input is listed for three
fixes of ten, and for one of those (I2) only because the protocol accepts a class that
takes the same branch. No order can act on the other seven.

**Reading is cheap. Recording is cheap on one library and not on the other.** One pass
reads every function of a package in 0.1 to 1.6 s. Recording the stories adds 9 to 26% to
the TanStack suites, and makes Immer's 3.7 to 12 times longer, though still under 8 s. No
suite here has more than 4,000 cases.

## Per fix

Rank is the fixed function's position among the functions listed for its package.
*Judged* is #2258's order, with the shell read from what a story holds today: the first
function entered after a line of the test. *Probed* is a check added after the
ranks were read. It takes the shell from #2258's comment, "a source function whose step
follows a test-file stop", which needs probes in the test files. The shipped recording
does not put them in files it knows as tests.

| # | Fixed function | Rank, judged | Rank, probed | Rank, no shell split | Needed class listed | Class rank: in the function, in the whole list (judged) | Why it was missed |
|---|---|---|---|---|---|---|---|
| T1 | `resetQueries` | not listed of 83 | not listed | not listed | no | | Not recorded: a note says `filters` is an object, not what its `predicate` does. Underneath, a relation in time |
| T2 | `isPlainObject` | 26 of 83 | 30 | 82 | **yes**, `o.constructor = null` | 1 of 1, 53 of 173 | Ranked too low |
| T3 | `partialMatchKey` | **5** of 83 | **7** | 39 | no | | Not read by a guard: the fix adds the guard. Underneath, a relation, `b` longer than `a` |
| T4 | the function `streamedQuery` returns | 31 of 83 | 35 | 5 | no | | Not recorded: `getQueryData() ?? initialValue` binds no local |
| T5 | `retrieveQuery` | **3** of 9 | **3** | 6 | **yes**, `storedData = ''`, which takes the same branch as the needed `0` | 2 of 3, 6 of 18 | |
| I1 | `isDraftable` | not listed of 34 | not listed | not listed | no | | Already handed: `value.constructor` was `undefined` in 72 cases, none of which crashed |
| I2 | `deleteProperty` | 12 of 27 | **3** | 6 | only as `state.copy_ = undefined`, which takes the same branch as the needed `null` | 3 of 3, 41 of 65 | Already handed: `state.copy_` was `null` in 43 cases. It is also ranked too low |
| I3 | `applyPatches_` | not listed of 43 | not listed | not listed | no | | Not recorded: `base = get(base, p)` writes a local more than once |
| I4 | `set` | **1** of 34 | **2** | 4 | no | | Not recorded: the held value, `state.copy_[prop]`. Underneath, a relation |
| I5 | `set` | **1** of 33 | **2** | 4 | no | | Not recorded: `prop in state.copy_`. Underneath, a relation. `undefined` itself was handed in 19 cases |

- In the first 10: four *judged*, five *probed*, five with no shell split.
- The shell split brings T3 in and pushes T4 and I2 out. It did not earn its place here.
- Actionable, the function in the first 10 and the class listed: **T5** alone. *Probed*
  adds I2, whose needed value had already been handed.
- T5 proves nothing about ordering. Nine functions are listed, so any order puts it
  in the first 10.
- Chance would put about 2.3 of the seven listed fixes in the first 10 (the sum of
  10/n, at most 1 each).
- Order C lists only functions with a first-tier class. It ranks T4 23 of 38, I2 7
  of 8, I4 and I5 6 of 11. It does not list the other six.
- #2258 labels T1 `filters = undefined`. That class was already handed, in one case,
  and does not expose the bug.
- I4 and I5 are two fixes to one function, so the ten fixes cover nine functions.

T2 is the clearest miss of the order. Its list has one entry and it is the
bug, yet it ranks 26th because functions with more entries come first. Across the
ten parents, 89 to 94% of the listed classes are `null` or `undefined`. In
query-core 62 of 173 are a first-tier `undefined` or `null` under a member access
such as `query.state`. The count of first-tier classes therefore mostly counts
member accesses.

## Cost

Seconds, the median of three runs, one at a time. The load average was 4 to 14.
The machine has an M4 Max and was shared with other sessions.

| # | Cases | Suite, plain | Suite, stories | Stories on disk | Shipped `grow`, one function | One pass, every function (prototype) |
|---|---|---|---|---|---|---|
| T1 | 567 | 1.25 | 1.44 | 7.0 MB | 0.34 | 0.26 |
| T2 | 613 | 1.26 | 1.46 | 7.1 MB | 0.78 | 0.25 |
| T3 | 611 | 1.31 | 1.60 | 7.1 MB | 0.40 | 0.28 |
| T4 | 612 | 1.36 | 1.48 | 7.1 MB | 0.33 | 0.26 |
| T5 | 55 | 0.61 | 0.77 | 0.3 MB | 0.27 | 0.10 |
| I1 | 2386 | 0.97 | 4.74 | 26.0 MB | 1.94 | 0.85 |
| I2 | 2133 | 1.03 | 3.83 | 20.5 MB | 0.61 | 0.58 |
| I3 | 3679 | 0.62 | 7.47 | 71.1 MB | 0.77 | 1.62 |
| I4 | 2387 | 0.75 | 4.20 | 26.0 MB | 2.02 | 0.66 |
| I5 | 2351 | 0.74 | 4.26 | 25.7 MB | 1.94 | 0.67 |

The median hides one outlier: I2's first plain run took 52.6 s, against 1.03 and 0.75.

The shipped reader over every function, one run each: 44.3 s on query-core (T2, load
13) and 59.0 s on Immer (I1, load 10), where the pass took 0.25 s and 0.85 s. The
shipped command also draws its whole answer, not the values alone.
A profile taken later shows where that time goes. About 80% is `growCallers`, which
joins every suite's reading of the area again for each function. Going through the
stories again costs 0.6 s and 0.9 s.

The pass's answer equals the shipped command's on all ten fixed functions, and on all
282 functions the command gave values for in T2. In I1 it gave 134. Of those, 129 are
equal. Two differ only in which handed falsy class a candidate is said to be conflated
with (`0` or `false`), so their classes, tiers and ranks are the same. Three no story
entered, so the pass leaves them out, and none has a candidate.

## What the tape holds and the fold drops

*Prototype, not counted above, and looked at with the bug known.* `deleteProperty` (I2)
has one `if`: `then` when the key exists, which creates the copy, and `else` when it does
not, after which `delete state.copy_[prop]` throws on `null`. In the baseline every call
handed `state.copy_ = null` took the `then`. The fix's own test is the first to hand
`null` and take the `else`. Both facts are on today's tape. The reader collects the values
and drops which branch each call took. The same read does not help I5: `undefined` had already taken the branch its bug takes. In I1
the deciding condition is a call inside `||`, which leaves no branch on the tape. How
many such pairs a whole package would list was not measured.

## What fast-check arbitraries would need

| An arbitrary needs | What a note keeps | Missing |
|---|---|---|
| A numeric range | The number itself | Which numbers are valid. Observed extremes are what was tried, not a range |
| A string | Its first 39 characters | The rest, its length and its format |
| An array | Its length | Its elements |
| An object's shape | Its kind, such as `Object` or `Query`, and the paths one level down that a guard tests | Its keys, the types of its values, and anything deeper |
| A relation between arguments | Both values, in one note | The relation: the fold reads each subject alone, and the guard reader names only comparisons with a literal |
| A callee's return | A local assigned once from a call or `await` | A return used in place, and a local written twice |

What conditions test. An atom is one operand of a condition. The reader also names
member accesses, which are not conditions, so its count is not a share of the atoms.

| | query-core (T2) | persist (T5) | Immer (I1) | Immer (I3) |
|---|---|---|---|---|
| Atoms | 487 | 50 | 292 | 325 |
| A relation between two values | 55 | 2 | 57 | 57 |
| A call as the condition | 70 | 11 | 65 | 109 |
| Ordered against a constant | 10 | 1 | 8 | 11 |
| Equal to a number | 11 | 0 | 2 | 2 |
| Guards the reader names | 200 | 27 | 91 | 128 |
| of them on a parameter | 63 | 12 | 44 | 45 |
| of them on a path below one | 99 | 11 | 37 | 68 |
| of them on a returned local | 38 | 4 | 10 | 15 |
| of them comparing with a number | 7 | 0 | 2 | 6 |
| Entered functions with no named guard | 324 of 425 | 15 of 25 | 115 of 156 | 113 of 171 |

## What this means for the issues

1. **Make the shipped read of many functions do its shared work once.** Any read across
   functions needs it. The answer stays the same, and neither a new reader nor Rust is
   needed: a throwaway patch that joins the record once and indexes each story once took
   the two whole-package reads to 1.3 s and 3.5 s, byte for byte equal.
2. **#2258: change before building.** The order fails its own bar, and it buries T2,
   whose list is exactly the bug. A new order should not count member accesses, and
   should either drop the shell split or show that it helps. Judge it on fixes that were
   not used to design it. Widening what the read names matters more than the order.
3. **#2274: change, after a measurement.** No state fold was run here. By reading the
   ten fixes, none turns on a state its arguments carry: the one that turns on time (T1)
   keeps its state in the query. A smaller read, a handed class beside the branch the call
   took, would separate I2. Count how many of those a package lists before building it.
4. **#2273: not supported by this sample; do not build as written.** Ten fixes from two
   small libraries, with 0 to 7 named comparisons with a number per package, give no
   evidence for numeric boundaries. They do not show that the direction is wrong. For
   recorded arguments to define the boundaries of a property, it would need relations
   between arguments, object shapes, and a corpus with ordered or numeric domains to
   measure it on. The shipped section already offers the empty, the nullish and the
   number across an ordered constant.

Relations are the largest gap no issue holds: T3, I4 and I5 turn on one, and 2 to 57
conditions per package test one. For T3 both lengths are already in the note. For I4
and I5 one side is not recorded.

## Limits

- The ten fixes were picked because a missing input class explained them, and the
  path and returned-value reads were built with them in view. They favour the
  read. They say nothing about how often a listed class is a real bug.
- Two libraries, both small. No application, no browser and no suite above 4,000 cases.
- Notes were lost. A story keeps 4,096 `handed` notes and counts the rest. I3 lost
  1,358,701 notes and kept 849,310. I1, I4 and I5 lost 1,348 each. Up to 4,176 more per
  parent were cut at 240 characters. A class listed as never handed may stand in a lost
  note. The shipped command marks such an answer incomplete, and the pass does not.
- No listed class was tried as a test, so the false-positive rate is not measured.
- Times come from a shared machine. Only the order of magnitude is meant.

## Deviations

- **The shell.** The protocol says "functions a test line entered directly". The pass
  first read that from line cuts alone. Before any rank but T5's was read, it was
  widened to count an entry that follows a test file's own region, since I3's
  recording holds those. The *probed* column was added after the ranks were read,
  because `deleteProperty` was shell in I3 and not in I2. It records copies of the
  checkouts with probes in the test files, also counts as shell the functions
  this shows a test entering, and ranks the same candidates. I3 needs no second recording.
- **Runners.** I1, I2, I4 and I5 ran under Jest 30.5.2, and I3 under Vitest 4.1.2.
  Under Jest the parents needed a `toThrowError` alias, Jest 25's snapshot format
  (not I2), snapshot copies with the new header link, and one import mapped to the
  file's new place. Every baseline test passed, so no parent is unsound. Jest still
  exits 1 there, because it counts the original snapshot files as obsolete.
- **I3 was recorded twice.** The first recording kept no regions, because a setup
  file stood outside the checkout. It was discarded, and the setup file removed.
- **Load** is given as one range, not beside each time. `figures.json` has it per run.
- **query** ran with type tests off.
- **I1's own test** has a syntax error, a missing parenthesis. The replay ran a
  corrected copy.
- **Replay.** All ten of the fixes' own tests fail on their parent's source. The noted
  classes agree with the labels where the subject is noted: `null` for T2, `0` for
  T5, `undefined` for I1, `null` for I2.

## Seen in passing, not fixed

Under Vitest some `handed` notes stand on another function than the one they
describe: in query-core 4,630 of 77,304, on 20 functions, and in I3 10,785 of
753,536, on 23. One example is `hashKey`'s note standing on its callback. Every story
that entered a fixed function holds at least one note for it. Ranks may still shift. The cause is not established.

## Reproduce

`pass.mjs` is the single pass, `branches.mjs` the class-beside-branch read of one function, `census.mjs` the condition counts, `harness/` the
runner configurations and `figures.json` the raw figures, with each order in full.
The harness expects each parent in its own checkout, with Immer's beside a shared
`node_modules`.
