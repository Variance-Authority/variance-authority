# Two runs of one test, compared call by call

2026-12-10, for #2304. The design below was written before any of our source was
opened, and is committed before the gap, the protocol and the figures that
follow it.

## The design

**The problem.** A test command runs twice: once on the checkout, once with
named files served at another text. Both can be green and behave differently,
or one can be red far from where the two runs parted. Somebody who reads the
answer needs, for each case, whether the two runs did the same, and if not, the
earliest call where they did not.

**The model.** A story is an ordered tree: the case is the root, and a node is
one call with its callee, its arguments at entry, its outcome (returned, threw,
or never settled) and its arguments again at exit, because a callee can answer
by changing what it was handed. A comparison takes two trees and gives one of
three answers: *same*, *parted at* a call, or *cannot tell* with the reason.

**Which calls are the same call.**

- A callee in a file both sides read at one text is the same callee at its
  address. Nothing is inferred.
- A callee in a served file is carried when no hunk of the diff between the two
  texts touched it: the diff moves its lines.
- A callee a hunk touched is the same callee when both texts declare that name
  once in the same enclosing declaration. Its callers reach it by that name.
- Anything else (renamed, added, removed, extracted, inlined, an edited
  anonymous function) has no counterpart. It is **transparent**: its calls are
  read as its caller's. It is never itself a difference, because having been
  renamed or extracted is not behaviour.
- A call's counterpart is looked for only under its caller's counterpart, among
  the calls of the same callee. Equal calls pair first, in order; what is left
  pairs in order. One extra call early in a loop then costs one difference, not
  every later iteration. This is execution indexing (Xin, Sumner and Zhang, PLDI
  2008) at the grain of calls.

**What "first" means.** A parted call is *first* when its own arguments or
outcome differ and every call beneath it is the same. Its callers are folded
under it. Several can qualify in one case. They are ordered by when the
checkout's run entered them, the earliest is named and the rest are counted.
The order in which different callees were entered is not compared, so two
interleavings of the same async work are the same. The price is that a change
which only reorders calls is not seen.

When the arguments differ, the callee is where it shows and its caller is where
it was decided, so both are named. A fold above the first call claims nesting,
not cause: a caller whose own text changed may differ for a reason of its own.

**Reached the test, or absorbed.** A parted call whose callers all returned the
same was absorbed: no assertion on a result could have seen it. One whose
difference reaches the outermost call was in front of the test. The two read
differently, and a story holds both facts.

**Noise.** Time, randomness, ids and order are told from a difference only by
running one side again. Two runs that agree need no third. When they part, the
checkout's side runs once more, and whatever also parts between its own two
runs is dropped at that call and that field. That is two runs for "same" and
three for "parted". One repeat is a sample: RealDiff's own figures found 2,122
noisy keys after two runs, 2,326 after three and 2,388 after four. How fast it
saturates here is measured, not assumed. A dropped call hides a real difference
in the same field, so what was dropped is counted.

**What a story cannot show.** A value cut short, or held as a reference, is
equal only as far as it was recorded. An effect outside the process has no node.
A function that records nothing is invisible except through its caller. State
left by module loading or by an earlier case arrives as an outcome nobody's
arguments explain. Each of these can make two different runs read the same, so
*same* means "same in everything recorded", and a case whose story is absent or
was cut is *cannot tell*, never *same*.

**Whether an assertion reacted.** Read from how the case ended on the two sides.

| checkout | served | reading |
|---|---|---|
| passed | passed | no assertion of this case reacted |
| one side stopped by a check on the test's side | | reacted |
| one side stopped by a throw from the product | | stopped, and no assertion judged it |
| stopped | stopped | cannot tell |

A side that stopped early has no calls after the stop. Their absence is not a
difference.

**Invariants.**

1. A side compared with itself parts nowhere, once its noise is dropped.
2. Swapping the sides swaps the report and changes no verdict.
3. A callee with no counterpart is never reported.
4. A case recorded on one side only is counted, never paired with another.
5. *Same* is never printed for a case whose story was missing or cut.

**The cost.** Hash every subtree from the leaves; equal hashes end the walk. Time
and space are linear in the calls of the two stories, and one case is held at a
time. The runs dominate: two, or three when something parted.

**Prior art.** Hoffman, Eugster and Jagannathan (PLDI 2009) compare traces of
two versions in linear time by views instead of one longest common subsequence,
and subtract the differences a passing run also shows. Their methods correlate
by full signature. RealDiff keys a call by test, method and entry ordinal, so
one inserted call shifts the rest. It reports the frontier and folds callers. On
20 merged pull requests all 20 had raw findings and none passed its own
confidence rule, 18 of them carrying noise: false differences are the risk
here, not missed ones. Diffy (2015) cancels noise the same way for services. BERT
(Jin, Orso and Xie, ICST 2010) compares versions over generated inputs.

## The gap

Read after the design was committed (82cb728bc).

| The design needs | Today | Reading |
|---|---|---|
| A run with named files at another text, in place | `servedRun` in `sense/janus/serve-base.ts`, and it proves the files were read | Reuse. Source files are served like test files. |
| Two readings of a case, told apart | A label on `VARIANCE_AUTHORITY_STORY`, up to 16 readings kept | Reuse. |
| Noise dropped by repeating a side | `compareReadings` keeps what holds on every reading of one side and none of the other, and counts the rest | Reuse the rule. It works on sets, not on calls. |
| A call, its caller, and its end | None. The tape is region entries in order. ADR 0076 refused a parent because nothing marks a return | The brief of #2304 is wrong here: the tap does not record calls and returns. |
| Arguments | `handed`, at entry, for functions with parameters and not generators: primitives, and an object as a ref and a kind | Partial. Two objects of one kind with different contents read the same. |
| Outcomes | `returned`, only for a local that a call fills and a guard tests | Mostly absent. `return a + b` against `return a - b` leaves the same story. |
| Arguments at exit | None | Absent. |
| A callee carried across two texts | Regions keyed by coordinate; a file whose second text the record cannot name is left out whole | Partial, and the file left out is the one that changed. Reuse `placeAcross` (`sense/test-selection/placed.ts`), which places a range of one text in another through git's line map; only pairing an edited function with its counterpart by name is new. The spike's `carried()` is its own copy, for the throwaway arm only. |
| First parting, callers folded | None. Every difference is listed by side | Absent. |
| Every call kept | 4,096 handed notes to a tape, the rest counted | Absent for a busy case. |
| How a case ended | `stopped`, true or false | Partial: it does not say who threw. |

So two answers are possible, and the prototype measures both. One composes what
exists: janus, two labels and `compareReadings`. The other records calls with
their outcomes, which changes the source transform and narrows ADR 0076. The
second is justified only by differences the first misses.
