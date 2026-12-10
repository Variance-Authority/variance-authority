# One pass over every story

Written before the current reader was opened. The comparison at the end was
added after.

## The problem

A suite of `S` stories holds `N` noted calls of `F` functions. For every
function: which values each guarded subject held, which of the guard's outcomes
nothing reached, and which calls it would take to reach them.

## What is kept

Per function, not per story:

- **Distinct calls.** The whole tuple of a call's noted values: parameters,
  guarded paths, returned locals. A relation such as `b.length > a.length` can
  only be read from a tuple; per-parameter sets have already lost it. Each
  distinct tuple holds its count, the number of cases, and one case and suite to
  open.
- **Real values**, interned: the number, the short string, the shape and length
  of an object or array. A class is computed from the value at the end, by the
  guards. A class computed at the start cannot answer about `n > 10`.
- **Extremes outside the cap.** Distinct tuples are capped per function. The
  minimum and maximum number, the shortest and longest length, and any value
  equal to or one step from a guard's constant are kept whatever the cap.
- **What the call then did.** The branches it entered after the note. A guard's
  outcome is a fact about the calls that reached the guard, so a class handed only
  on calls that returned earlier is not a class the guard has seen.
- **Moves.** For each case and function, the pair (previous guard state, this
  one), as a counted set. This is all a state machine needs, and needs only the
  last state held while reading one story.

## The algorithm

1. Parse each source file once; list each function's guards. `O(source)`.
2. Read each story once. For each note, look up the function by module and
   region, and add its tuple to that function's table. `O(N)`.
3. Merge tables. Every field is a count, a set, a minimum or a maximum, so the
   merge is commutative and stories are read in parallel.
4. For each function, evaluate its guards over its distinct tuples.
   `O(distinct tuples × guards)`.

The cost is `O(N + F)`. A reader that starts from a function and looks for its
stories costs `O(F × stories that reached it)`.

Memory is the distinct tuples, which the cap bounds by the source, not by the
suite.

## Where it runs

Rust, beside the story store. JavaScript receives the page of the list it will
print. The stories, the tables and the candidate list never cross as objects.

A further step, only if the pass itself is too slow: the worker that records a
test file folds its own table and writes that beside the stories, so a read
merges one small table per test file.

## Against the code

Read after the above, at `8460f3d1c`.

| The design | The code | Judgement |
|---|---|---|
| Each story is read once, and its notes go to the functions they name | `valuesRead` asks, for each function, for that function's notes on every route (`handedAt` walks `numbered(route)` again) | Corrected after a profile: this costs 0.6 to 0.9 s of a whole-package read. The defect that takes 41 to 49 s is `growCallers`, called for each function, which joins every suite's reading of the area again. `pass.mjs` does neither, and gives the same classes and tiers wherever the two were compared |
| Distinct calls are kept as tuples | `valuesOf` folds each subject on its own; `statesOf` keeps a tuple of guard outcomes, from the parameters' own guards only | Gap. A relation between two arguments is lost at the fold, though both values are on the tape |
| A class is computed at the end, from the value | The same: the note holds the value, and the class is computed on reading | Agrees |
| What the call did next is kept beside what it was handed | Not kept. The branches are on the tape, and the fold drops them | Gap, and the one that hides I2: see `RESULTS.md` |
| Moves between states, per case | None | Gap. No fix of the ten needed it from the arguments |
| The fold runs in Rust | The fold runs in JavaScript, over every route | Gap. The throwaway pass is JavaScript too |
