# Protocol: every story of a suite read together

Written and committed before any corpus was run. Amendments go in
`RESULTS.md` under "Deviations", never here.

## Question

When every story of a suite is read together, do the functions behind known
bugs, and the inputs those bugs needed, rank high enough to act on, and at what
cost?

## Subjects

Ten fixes, the ones internal-research#8 used. Each is read at its parent commit,
source and tests, so the fix's own tests are held out by construction. The read
covers every function of the fix's package.

| # | Fix | Package | Fixed function | Input the fix's own test hands | Subject | Class |
|---|---|---|---|---|---|---|
| T1 | query `326aaf133` | query-core | `QueryClient/resetQueries` | a predicate that reads state `reset()` changes | `filters.predicate` | function, over a query whose state the reset changes: a relation in time |
| T2 | query `8330b2f2d` | query-core | `isPlainObject` | `{"constructor": null}` | `o.constructor` | `null` |
| T3 | query `cbf77bf8e` | query-core | `partialMatchKey` | `[1]`, `[1, undefined]` | `b.length` against `a.length` | longer: a relation |
| T4 | query `3212966a3` | query-core | the function `streamedQuery` returns | a reducer that returns `null` | the return of `getQueryData()` | `null` |
| T5 | query `4c7cdbb86` | query-persist-client-core | `retrieveQuery` | `getItem: () => 0` | the return of `await storage.getItem()` | `0` |
| I1 | immer `ced4563` | immer | `isDraftable` | `Object.create(Object.create(null))` | `value.constructor` | `undefined`, on a value that is not plain |
| I2 | immer `48204c9` | immer | `objectTraps.deleteProperty` | deleting an absent key of an unmodified draft | `state.copy_` at the `delete` | nullish |
| I3 | immer `e38ad71` | immer | `applyPatches_` | a path through `null` | the return of `get()` | `null` |
| I4 | immer `5721bb7` | immer | `objectTraps.set` | `1` over `1`, `NaN` over `NaN` | `value` against the held value | same number: a relation |
| I5 | immer `dc3f66c` | immer | `objectTraps.set` | `undefined` to an absent key | `value` against `prop in copy_` | `undefined` over absent: a relation |

The last three columns come from each fix's diff and its own test, not from
#2258's table. They differ from it on T1, which #2258 labels `filters =
undefined`: the code before the fix handles `undefined` correctly, so that class
does not expose the bug. A hit on the older label is reported, and not counted.

**Each label is checked by replay.** The fix's own test is run on the parent's
source, separately from the baseline. It has to fail there. Where the recording
notes the subject, the noted class replaces a label it contradicts.

## Running a parent

The parent's own runner, when `variance` supports that version. Immer's 2021-2023
parents use Jest 25 and 29, which it does not: those run the parent's source and
tests, unedited, under one supported runner with a configuration kept outside the
checkout. A test that fails or cannot load is counted and reported. A parent
whose baseline loses more than 10% of its tests is reported as unsound.

## What is measured

**Found.** A candidate is a class no case handed, on a subject, at a guard. The
needed class is *found* when a candidate names the same subject in the fixed
function and either the same class, or a class that takes the same outcome of the
same guard. A listed function whose candidates are all about something else is a
function hit and a class miss.

**Function rank.** The position of the fixed function among all listed functions
of its package, under three orders fixed here:

- **A, #2258's order, the one judged:** functions a test line entered directly
  first, then by count of first-tier classes, then second-tier, then address.
- **B:** A without the shell split.
- **C:** functions with a first-tier class, by how many cases reached them.

A function with no candidate is not listed and has no rank. The number of listed
functions `n` is always given, since a random order puts a function in the first
10 with probability `10/n`.

**Class rank.** Two figures: the needed class's position among its own
function's candidates, and its position in the whole list read top to bottom,
which is what an agent with no function in hand pays.

**The bar, from #2258.** A function rank outside the first 10 on most fixes (six
or more of the ten) is evidence against the ordering. A fix is *actionable* when
its function is in the first 10 under A and its class is found.

**Time.** Wall clock, one run at a time, with the load average beside it:
the suite plain; the suite with `VARIANCE_AUTHORITY_STORY=1`; the shipped
`grow --function` on the fixed function; the shipped reader over every function
(one Immer parent and one query-core parent only, since it is known to take
minutes); and the single pass over every function. Story size on disk, too.

**Miss reasons.** One per miss, the first that applies: *not recorded*, *not read
by a guard*, *a relation between values*, *already handed* (the class was handed
on a path that avoids the bug), *ranked too low*.

**What arbitraries would need.** Over every function of each package: how many
guards test a parameter, a path, a returned local, a relation between two
values, or something the reader cannot name; and what the notes keep of a
number, a string, an object and an array.

## Which figures come from where

The single pass uses the shipped recording, the shipped guard reader and the
shipped classes and tiers, and changes only how the stories are walked. Before
any rank from it is used, its answer for the fixed function has to equal the
shipped command's on every fix. Anything beyond the shipped semantics is
labelled *prototype* and never counted towards the bar.

## Order

T5 first, end to end: it has the smallest package. Recording and output are
checked by hand before the other nine run.
