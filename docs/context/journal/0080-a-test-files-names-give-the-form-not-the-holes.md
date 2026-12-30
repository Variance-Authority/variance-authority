# A test file's names give the form, not the holes

**Date:** 2026-12-10

Six test files of this repository were each modelled twice. The first model came
from the case names alone, written before any body or source was opened. The
second was corrected with the bodies, the source, the sibling tests and what
`covering`, `story`, `grow` and `proves` said. Both are below.
[Spec 0111](../../specs/0111-a-test-files-cases-are-read-as-one-plan.md) holds
the design this was a trial of.

Cases are numbered in file order. The placements, the corrected lock chart and
the broker's entry and staying edges were added after a review found that the
corrected models left cases out. The breaks had already run by then.

One agent wrote the design, drew the models and chose the breaks. All six files
are from one repository whose case names are long sentences. Read this as six
worked examples, not as a rate.
[Trials with fresh agents](../test-plan-trial/third/result.md) on other projects came
later: the first two did not pass their rule, and the third, with the ledger, did.

## What the trials showed

| File | Form the names gave | Form after correction | Open cells that held up |
|---|---|---|---|
| `specificity.test.ts`, 6 cases, pure function | Partition, one axis | Table, two axes | Wrong answers from the function |
| `share-lock-holder.test.ts`, 17 cases, stateful | State chart | State chart, three states merged into one | One surviving break |
| `accept.test.ts`, 21 cases, CLI command | Decision table | Decision table, one axis owned by another package | Four surviving breaks |
| `broker.spec.ts`, 24 cases, Playwright | State chart of the wrong subject | State chart of a handle | None confirmed, one question |
| `bin.test.ts`, 45 cases, muddled | No single form, five subjects | Same | Two surviving breaks |
| `settle.test.ts`, 13 cases, one decision | Decision table | Ordered rules | Three surviving breaks: two change only the reason given, and a Chromium test not run may hold the third |

- **Names gave the final form in three files of six.** Those are the lock,
  `accept` and `bin`, where the form is a list of subjects. In `specificity` and
  `settle` the correction changed the form: a partition became a table, and a
  table became ordered rules. In the Playwright file the names gave the wrong
  subject: they describe the shop the test drives, and the test is about the
  broker driving it.
- **Names were a poor guide to what is missing.** In the lock, `accept`, broker
  and `bin` files, cells that looked open were held by a sibling file or inside
  a case whose name does not say so.
- **The cells that held up were mostly combinations.** Two conditions each have
  a case, and no case has both. Of the ten surviving breaks, eight are on lines
  that run, so `grow`'s regions do not show them.
- **`proves` did not name those combinations.** It breaks one region for every
  case that enters it. A combination needs a break that applies only in that
  cell, so these were written by hand.

A survivor here says that no case in the named files tells the cell apart. It
does not say the code is wrong. The breaks were aimed at cells that no case
appeared to visit, so survival was the likely result. Each file below names the
tests that ran. Integration and Chromium tests did not run against any break.

## `packages/dom/src/specificity.test.ts`

**From names.** One axis, the kind of selector part:

| Part | Counts as | Case |
|---|---|---|
| Pseudo-element, one colon | type | yes |
| Pseudo-element, two colons | type | yes |
| Pseudo-class | class | yes |
| Parenthesis inside a quoted value | text | yes |
| Unclosed functional argument | closed at the end | yes |
| Selector list | its most specific branch | yes |

Listed as open from knowledge of CSS: id, class, attribute, `*`, `:where()`,
`:is()`, `:nth-child(… of S)`, combinators, escapes, the empty selector.

**Corrected.** The source had been read before this version was drawn. Pseudos
vary on two axes:

| | No argument | With an argument |
|---|---|---|
| One colon | held | `:is`, `:not`, `:has`, `:where` in code; any other **open** |
| Two colons | held | **open** |

Quoted text splits too: `)` inside quotes is held, `]` is open. Namespaces are
absent.

**Placed.** Pseudos without an argument: 1, 2, 3. Quoted text: 4. An unclosed
argument: 5. A list: 6.

**Record.** `grow` names the branch for other functional pseudos (lines 67–69)
as unwalked. Its Values section names no missing class: the argument is a
string in all six cases. `proves` reports a break on line 68 as not reached by
all six.

**Confirmed.** The built function was run on 17 selectors, and seven answers
differ from the expected ones:

| Selector | Answer | Expected | Where the expectation comes from |
|---|---|---|---|
| `::slotted(.a)` | 0,1,0 | 0,1,1 | CSS Scoping: the pseudo-element plus its argument |
| `::part(x)` | 0,1,0 | 0,0,1 | Inferred: a pseudo-element counts as a type |
| `::highlight(x)` | 0,1,0 | 0,0,1 | Inferred, the same way |
| `:nth-child(2 of #x)` | 0,1,0 | 1,1,0 | Chromium: `:nth-child(1 of #x)` beats `.x.y.z` |
| `*\|a` | 0,0,2 | 0,0,1 | Chromium: beats `*`, does not beat `a` |
| `svg\|a` | 0,0,3 | 0,0,1 | Inferred, not run in a browser |
| `[t="] .x"]` | 0,2,0 | 0,1,0 | Chromium: beats `a`, does not beat `.x` |

The design expected a plan to add nothing for a small pure function. The second
axis accounts for the first three rows. `:nth-child(… of S)` was on the first
list already, and the last three rows come from namespaces and quoted text. The
expected values came from CSS, not from the plan.

**Structure.** One describe and one table-driven case. No split.

## `packages/store/src/share-lock-holder.test.ts`

**From names.**

```mermaid
stateDiagram-v2
  free --> held: take
  held --> held: stamp
  held --> lost: another writer took it
  held --> unvouched: stamp late or refused
  held --> gone: lock missing at the next stamp
  stale --> claimed: one writer claims
  claimed --> held: breaks and takes
  staleClaim --> stale: claim broken
  stale --> refused: the file system refuses
  held --> free: release
```

Listed as open: a plain take, a plain release, a lock that changes between the
look and the break, a release after the lock was lost.

**Corrected.** *Lost*, *unvouched* and *gone* are one state: the holder can no
longer vouch for its lock. It gets there when three quarters of the stale limit
pass with no stamp landing, or when the lock is missing at a stamp. A refused
stamp does not move it; it only changes the later answer from `conflict` to
`refused`.

```mermaid
stateDiagram-v2
  free --> held: take
  held --> held: a stamp lands
  held --> held: a stamp is refused, the next one lands (open)
  held --> unvouched: no stamp lands in time
  held --> unvouched: lock missing at a stamp
  stale --> claimed: one writer claims
  staleClaim --> stale: the dead claim is broken
  claimed --> held: breaks and takes
  stale --> refused: the file system refuses
  staleClaim --> refused: the file system refuses
  held --> free: release
```

**Placed.** Kept fresh: 1. No stamp in time: 2–6, and 6 also had a stamp refused.
Lock missing: 7. Claim and break: 8, 9, 13. Dead claim: 10. Refused: 11, 12, 14,
15. Release: 16, 17.

None of the four open cells held up. The release after a loss is inside cases
2–4. The lock that changes is inside the
two-writer case. The plain take and release are exercised throughout: breaking
the plain release fails the run. The wait running out is in
`share-lock.test.ts`.

The corrected chart opens one transition the first did not: a stamp is refused,
the next one lands, and the holder keeps its lock.

**Record.** `grow` names seven unwalked regions in `share.ts`, none of them in
the lock. `proves` took 2 min 19 s. Many breaks hung, because a broken lock
waits, and its canary had not finished, so it vouched for no survivor.

**Confirmed.** Treating one refused stamp as a lost lock survives
`share-lock-holder.test.ts`, `share-lock.test.ts` and `share-line.test.ts`, 31
tests. Three control breaks were caught.

**Structure.** All 17 cases sit in one describe. The chart gives three: keeping
a lock, breaking a dead writer's lock, letting go. *The file system refuses* is
a second axis over seven operations (6, 11–15, 17), which reads better as a table.

## `packages/cli/src/commands/accept.test.ts`

**From names.**

| Subject's status | Named | `--all` | `--shape` |
|---|---|---|---|
| Changed, with an image | promote | ? | covers all |
| Settled without a render | refuse | ? | |
| Vanished in a clean world | refuse | ? | ? |
| Reproduced alone | accept | ? | ? |
| Unchanged, identity moved | ? | re-stamp | |
| Unchanged, no snapshot | ? | re-stamp | |
| Unchanged | refuse | count | |
| Unstable, unchanged | ? | not counted | |
| Not observed | refuse | ? | ? |
| Candidate unreadable | refuse | ? | ? |

**Corrected.** The status axis belongs to `promotionOf` in the report package
and has its own cases there. `accept` applies that answer, so most `?` cells
are not this file's to fill. What it owns is where the two axes meet:

| `promotionOf` says | Named | `--all` | `--shape` |
|---|---|---|---|
| Promotable, changed | promoted: 1, 4 | promoted: 9 | promoted: 14, 19 |
| Promotable, unchanged | **open**: re-stamped | re-stamped: 5, 6 | |
| Already the baseline | refused, with the reason: 7 | counted: 9 | |
| Refused | refused: 2, 3, 8 | **open**: refused, with the reason | **open** |

**Placed outside the table.** Asking: for nothing, 11; for a subject the run did
not observe, 10; for one it does not have, **open**, an error; for a shape that
is nowhere, 18. A shape that covers only part of a subject: 15, 16, 17. An
unreadable image: 12. The printed summary: 13. The key handed to the store: 20,
21.

The unstable case is a named request, and the first table put it under `--all`.
The no-snapshot case does use `--all`, but its name does not say so: that cell
was a guess.

**Record.** `grow` names the unknown-subject error (lines 413–416) as unwalked.
It names none of the other three cells, whose lines run.

`proves` shows why a region is too coarse here. Removing the line that reports a
refusal is proven by three cases, so that line reads as held. All three name
their subject, and losing the same report under `--all` goes unnoticed.

**Confirmed.** Each of these survives. The tests were `accept.test.ts`,
`accept-approval.test.ts`, `accept-candidate.test.ts`, `accept-by-name.test.ts`,
`accept-without-a-run.test.ts`, `promotion.test.ts` and `bin.test.ts`:

- `--all` drops a refused subject without a word.
- A shape promotes a change that vanished in a clean world.
- A named subject the run does not have takes the first one it does have.
- A named, unchanged subject whose identity moved is refused, not re-stamped.

The control, counting a named unchanged subject instead of refusing it, was
caught.

**Structure.** Describes by how the subject was asked for. The status rows stay
with `promotionOf`.

## The page-broker spike's `broker.spec.ts`

Deleted with the spike when the package replaced it; read it at `git show 0433b98d6:cases/page-broker-case/src/spec/broker.spec.ts`.

**From names.** Two charts and a remainder. The first is the shop: form, sign-in,
paid, search. The second is a page handle: live, covered, departed. Four
journal cases and one failure case were left unplaced. Listed as open: a
refused sign-in, a failed payment, a successful *back*, a departed handle used
again.

**Corrected.** The shop is the stimulus. "A member pays" also asserts that the
form's handle is revoked, so it is a handle case. The successful *back* is
checked inside the guest sign-in case, whose name does not say so. A refused
sign-in and a failed payment are the shop's behaviour, not this suite's subject.
A departed handle used again is checked in cases 1 and 5. Sibling specs hold
re-entry and arrival.

```mermaid
stateDiagram-v2
  [*] --> live: entered
  [*] --> covered: first entered under a cover
  live --> live: an action stays, or the document stays
  live --> covered: something opens over it
  covered --> covered: entered again, or going back fails
  covered --> live: the cover closes
  live --> departed: navigate, replace
  covered --> departed: navigate, or the cover's action leaves the page
```

**Placed.** Entered as a part, one handle: 7, 8, 12. First entered covered: 10.
Stays live: 3, 13, 15, 23, 24. Covered: 2, 7, 8, 12. Stays covered: 6, 14.
Uncovered: 2, 10, 12. Live to departed: 1, 4, 9, 11, 16, 21, 22, 24. Covered to
departed: 5. Journal and walks, outside the chart: 4, 17–20. No case is unplaced.

**Record.** None was made, because this case's Playwright config is not wrapped in
`withTestSelection`. `story` and `covering` had nothing to read, and the
correction came from the bodies and the source. This says nothing about what the
record shows for a browser test.

**Left open.** `app.raw(handle)` on a covered or departed handle. The code
checks no state there, and nothing read says what should happen. That is a
question for a person, not a defect.

**Structure.** Handle lifecycle, and journal with walks. The file has no
describe today.

## `packages/cli/src/bin.test.ts`

**From names.** No single form. Five subjects: the flag grammar, each command's
arguments, help and version, laws over the whole command registry, and opening
a renderer. Listed as open: every command the names do not mention,
`--flag=` with an empty value, a boolean flag given twice.

**Corrected.** "Every command not mentioned" was wrong: eleven sibling
`*-args.test.ts` files hold commands of their own. `--flag=` is held by
siblings, and breaking it fails six tests. Most cases call `parseArgs`, not the
`bin.ts` the file is named for, and `openRenderer` lives in `renderer.ts`.

**Placed.** Flag grammar: 1–3, 5–12, 29, 30, 38. Each command's arguments: 4,
13–28, 39. Help, version and usage: 31–37, 43. Registry laws: 40–42. Renderer:
44, 45.

**Record.** `grow` names one unwalked region in `args.ts`, line 210: the refusal of
a boolean flag given twice. Names and record agree on that cell. It also names
many in `bin.ts`, which the file barely tests.

**Confirmed.** Two breaks survive. Taking a boolean flag given twice survives
`bin.test.ts`, the `*-args` files and the `run` tests that reach the flag
reader. Taking `--all` together with `--shape` survives `bin.test.ts`, the
`*-args` files and the `accept` tests. The built CLI refuses both today.

**Structure.** Here the split is the finding, and the folder already has the
convention for it. The renderer cases leave, each command's arguments go to
its `*-args` file, and the grammar and the registry laws stay. A drawing adds
nothing to a list of five subjects.

## `packages/raster/src/settle.test.ts`

**From names.** A decision table with two outcomes, settle or render. Its
conditions are: a baseline exists, same document, same recipe, recipe known,
snapshot kept, has pixels, old layout. Listed as open: which reason is given
when the document and the recipe both moved.

**Corrected.** It is an ordered list of rules, and the first match answers: no
baseline, another identity, old layout, no snapshot kept, document and
accessibility tree equal, otherwise render. The accessibility condition is in no
name in the file, so names could not have shown it.

**Placed.** No baseline: 8. Another identity: 2–5. Old layout: 13. No snapshot
kept: 9. Equal, so settled: 1, 6, 10, 11, 12. Otherwise render: 7. The `todo` is
a measurement, not a case.

**Record.** `grow` names no unwalked region in `settle.ts`.

**Confirmed.** Three breaks survive this file and the nine CLI test files that
`covering` names. Two change only which reason is given. The third settles a
subject whose accessibility tree differs. `covering` also names four Chromium
test files, one of which asserts an accessibility verdict and may hold that
cell. They were not run.

**Structure.** Order the cases as the rules are ordered. No split.

## What the design got wrong

| Expectation, written first | Result |
|---|---|
| Names recover the form for most files | Held in three of six; two forms changed on correction, and the browser file had the wrong subject |
| Names do not recover the missing cells | Mostly held; the double boolean flag and the two-reason case came from names alone |
| A plan adds nothing for a small pure function | Failed: the second axis gave three of the seven wrong answers |
| The muddled file gains most | Failed: it gained a list of subjects and two small cells |

## How to run it again

At `8460f3d1c`, after `yarn install && yarn build`, for each of the five Vitest
files and its source:

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run <test>
yarn variance covering --file <source> --function <name>
yarn variance story --file <test> --name '<case>'
yarn variance grow --file <source> --suite unit
yarn variance proves --file <test> --source <source> -- yarn vitest run <test>
```

The Playwright file runs without a record:

```bash
npx playwright test -c "$PWD/cases/page-broker-case/src/playwright.config.mjs" broker.spec.ts
```

Run `proves` before any break made by hand. A run on broken source rewrites the
record, and `proves` then refuses the regions that changed.

Each surviving break is one edit, followed by `yarn vitest run` on the files named
above:

| Source | Edit |
|---|---|
| `packages/store/src/share.ts`, `refresh` | In the `catch`, `else { failed = error; stamped = -Infinity; }` |
| `packages/cli/src/commands/accept.ts` | Push a refused promotion only `if (!options.all)` |
| the same | Ask `promotionOf` about `{ ...observation, alone: undefined }` when shapes were given |
| the same, `find` | Return `report.observations[0]` before the last `throw` |
| the same | Refuse a promotable, unchanged observation when `!options.all` |
| `packages/cli/src/args.ts` | Delete the `twice && BOOLEAN.has(name)` line |
| `packages/cli/src/parse.ts` | Drop `\|\| shapes.length > 0` from the `--all` check |
| `packages/raster/src/settle.ts` | Give the document as the reason when the document and the identity both moved |
| the same | Read the old layout only when the document is equal |
| the same | Replace the accessibility digest comparison with `true` |
