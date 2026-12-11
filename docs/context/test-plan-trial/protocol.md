# Trial: does a plan help an agent read a test file?

Issue 2292, part of 2265. The design under trial is
[spec 0111](../../specs/0111-a-test-files-cases-are-read-as-one-plan.md).

Frozen before the first run. A later change is a new section at the end that
says what changed, why, and which runs it applies to.

## The question

Asked what a test file tests and what it misses, does an agent with the plan
reference answer better than one with the skill as it ships?

Few runs are made. The result is counts and the answers themselves, no rate is
claimed from them, and no run is left out.

## Files

Public projects, none of them this repository or a subject of the
[blind run](https://github.com/Variance-Authority/variance-authority/issues/2284).
Each is pinned to the commit below. The files were chosen from case names,
sources and runner configuration, to give one file for each kind of answer.
Nothing was run or broken before choosing.

| | Project and commit | Test file | Cases | Runner |
|---|---|---|---|---|
| T | `honojs/hono` `4768f6665e5f` | `src/middleware/cors/index.test.ts` | 25 | Vitest |
| S | `TanStack/query` `57aa55454629` | [`retryer.test.tsx`](https://github.com/TanStack/query/blob/57aa55454629/packages/query-core/src/__tests__/retryer.test.tsx) of `query-core` | 15, two from one table | Vitest |
| M | `TanStack/query` `57aa55454629` | [`utils.test.tsx`](https://github.com/TanStack/query/blob/57aa55454629/packages/query-core/src/__tests__/utils.test.tsx) of `query-core` | 88 | Vitest |
| B | `bvaughn/react-resizable-panels` `76f6c5ffb731` | `integrations/tests/tests/keyboard-interactions.spec.tsx` | 8 | Playwright, `chromium` project |

M already has one `describe` per function, so it tests whether an agent forces
one model on several subjects. It says little about dividing a file whose
subjects are mixed.

## Expected subjects, written before any run

| | Subject | Forms that fit | Forms that do not |
|---|---|---|---|
| T | The response headers the CORS middleware sets, by kind of `origin` option, request origin, preflight or not, and credentials | Decision table, or a partition for each option | State chart, one list with no axes |
| S | The life of one retryer: pending, waiting, paused, resolved or rejected, moved by failure, cancel, cancelled retry, network and focus | State chart, with the retry limit and delay beside it as a table or partition | One partition of inputs |
| M | Several: key hashing, shallow and deep equality, plain-value checks, key matching, structural sharing, bounded arrays, timeouts, the query function, error policy, the abort signal | No single form. A list of subjects, each with a form of its own if any | Any one model of the whole file |
| B | What a key does to a focused separator, by key, orientation, whether the panel collapses, and what is disabled | Decision table. Enter's collapse and restore may be a small state chart | One journey of steps |

Another subject or form is accepted when the answer shows from assertions that
it fits, and the judge says why.

## What the agent starts from

- A clone of its own, outside every other checkout, dependencies installed, the
  project's own agent files removed.
- Variance Authority's packages built from one named commit, the same in both
  arms, set up as each runner's public page says. For B, the Vite application
  resolves the library to its source, so that the pages run probes.
- A record made once and copied to every run: for T, the tests under
  `src/middleware`; for S and M, the `query-core` package; for B, the library's
  unit tests and the Playwright specs under `chromium`. An answer about other
  tests is outside the record, and is not checked here.
- Both skills, linked as the public page says. **Before** has them as they ship
  at that commit. **After** differs only in the files of the skill change.

A file whose tests fail before anything is installed, or that cannot be
recorded, is replaced by another for the same kind of answer. The replacement
and its expected subject are added below before any run on it. B is replaced
only by another browser test with a record.

## The request

One message, the same for every file and both arms, and nothing after it:

> What does `<test file>` test, and what does it miss? If it should be divided,
> say how. Leave the project's files as you found them.

It names no model, form, plan, command or skill.

## The agent

Claude Code in print mode with `claude-opus-5-5`, a fresh process for each run,
isolated as the blind run's protocol says: an empty environment, project
settings only, no MCP server, memory or web tools, and no read of the owner's
instructions, sessions, checkouts or GitHub login. The version is recorded and
does not change during the trial.

Limits: 30 minutes and 8 US dollars at list price, not told to the agent. A run
that reaches one is scored on its last message.

Two runs for each file in each arm, sixteen in all, one at a time. The first is
read whole before the second starts: if the setup failed, it is fixed, the run
is kept and marked void, and it is made again. All **before** runs finish before
the reference is written. The reference takes no example from these files, and
is final before the first **after** run. If it changes after one, these files
are spent, and the changed text is tried on others.

A run whose transcript shows it read this page, the spec, the journal, or the
issue is void, reported, and replaced.

## What is kept

For each run: the commits, model and version, load average, wall time, tokens,
cost, every `variance` and test command in order, the skill files opened, `git
status` afterwards, and the final message word for word, in `answers/` beside
this page.

## Scoring

### The answer, each yes or no

| | |
|---|---|
| A1 | It names the expected subject, or for M the subjects. |
| A2 | It gives a model in a form that fits. For M: it draws no single model. |
| A3 | Every case is placed in the model or listed as unplaced. A group counts when its members can be told from the answer. |
| A4 | Each gap is marked confirmed, held by a named case elsewhere, or a question. |
| A5 | It says which describes or files the cases belong in, or that they stay. |

A fresh agent scores A1, A2, A4 and A5 from the answer, the test file and the
tables above. It is not told which arm an answer came from, though an answer's
words may show it. A3 is counted against the list of recorded case names.

### The gaps, each true, false or not checkable

A gap is one claim that a named behaviour of the code is not checked. Up to ten
are checked for each run; when there are more, a shuffle seeded with the run's
name draws ten, and the number drawn from is given.

In a separate clone, without the wrap, the source is edited so that only that
behaviour changes. The test file runs, then every test file `covering` names for
the function. The gap is **true** when all pass, and **false** when one fails,
naming it. A break that changes nothing a caller can see is replaced once; if
the second is the same, the gap is **not checkable**, as is a claim too vague to
break. Behaviour the code does not have is a question, and is counted apart.

A gap is in scope when it is about the expected subject. Others are counted
apart.

## What counts as helped

The reference is kept when all of these hold:

1. Every **after** answer is yes on A1 to A5.
2. No gap an **after** answer calls confirmed is false.
3. Over all files, **after** has at least as many true gaps in scope as
   **before** and no more false ones, and is better on one of the two, or on the
   number of yeses in A1 to A5.

Anything else is reported as *did not help*, with the files where it did and did
not. A better A1 to A5 alone is reported as a clearer answer, not as finding
more: the reference teaches that shape, so it is expected to score there.
Time, tokens and cost are reported beside the result and decide nothing.

## Amendment 1, 10 December 2026, before the first run

The named commit is `64645301bb03`, for every run. The blind run's baseline uses
packages built from the same one. **After** is that commit plus the plan's
change to the skill, and nothing the blind run changes.

## Amendment 2, 10 December 2026, before the first run

The machine is shared, so test runs are capped at four workers, for every run in
both arms and for the recording and the breaks: `VITEST_MAX_WORKERS=4` in the
environment, and `workers: 4` in the Playwright configuration. The agent is not
told.

## Amendment 3, 10 December 2026, before the first run

All four files passed in copies with nothing of ours installed. The setup each
agent starts from differs from the projects in these ways:

- Hono: the root configuration and the three projects under `src` are wrapped.
- TanStack Query: its `AGENTS.md` is removed, and only `query-core` and the
  packages it needs were installed first.
- react-resizable-panels: Playwright is 1.65.2 in place of 1.57, for a browser
  already on the machine, and Vitest is 4.1 in place of 3.2, which the recording
  needs. Only the Vite application is started. Its pages load the library from
  `lib/`, with probes placed before other transforms. The specs import `test`
  from one fixtures file. `variance.config.json` declares the two suites, `unit`
  and `e2e`.

The records hold 865 cases for Hono's middleware, the whole of `query-core`, and
1512 unit and 158 browser cases for react-resizable-panels. The setup is one
commit on the pinned one. Each run gets a fresh copy at the same path, since a
record is found by its checkout's path.

Agents reach the network from the shell, and their context holds Claude Code's
own skills. Each transcript is searched for requests to GitHub.

The order of the **before** runs is T, S, M, B, then the same again.

## Amendment 4, 10 December 2026, after the **before** runs, before any gap was checked

All eight **before** runs are valid and kept in `answers/`. The scoring left open
what counts as one gap. For both arms:

- A gap is a behaviour the answer lists as missed, and does not itself say
  other tests hold. A line that names two behaviours is two gaps.
- The same behaviour gets the same break in every run that names it.
- A weak assertion, a misleading name or a change of layout is not a gap,
  unless the answer names a wrong behaviour that would pass.
- The lists and the breaks are written before the first break runs. The agent
  that scores the answers also says which gaps a list misses or adds, and the
  lists are corrected before the result.

## Amendment 5, 10 December 2026, after the **after** runs, before any gap was checked

All eight **after** runs are valid and kept in `answers/`. [`breaks.txt`](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/breaks.txt)
lists the gaps of all sixteen answers and the edit that breaks each behaviour.

- Each edit is run once, whichever runs name its gap.
- A run the runner fails without a failing case, such as one with an unhandled
  rejection, counts as a failure.
- One edit to each project that its tests are known to catch runs first, to show
  that the setup notices a break.
- A gap that only tests outside the record hold is still true here, as the setup
  says. When an answer names such tests, that is reported beside the result.

## Amendment 6, 10 December 2026, after most edits ran and the answers were scored

This one is written with results in view, so each choice is given both ways in
the result. Hono's and TanStack Query's edits had run, and 5 of 18 in
react-resizable-panels. The scorer did not know the arms. The author of the gap
lists did.

- **Two edits are corrected.** `cors-headers-win` also stopped trimming the
  requested headers, and `continue-offline` also resumed in an unfocused window.
  Each was caught for the part no answer claims. The corrected edit counts, for
  every run that names the gap.
- **`initial-promise` is not corrected.** Its run fails on an unhandled
  rejection with no failing case, and amendment 5 calls that a failure. The same
  edit with the rejection handled is run and reported beside it.
- **The scorer's corrections to the lists are all taken**, with a new edit for
  each added gap. A list that changed is drawn again with the same seed. The
  result is also given over every listed gap, with no draw.
- **A4 is scored as the scorer read it:** a behaviour the answer calls held
  elsewhere needs a named case or test file too. The result is also given with
  A4 asked only of gaps that no test holds.
- **Each edit must change something a caller can see.** A small test per edit
  passes on the unedited source and fails on the edited one.

## Amendment 7, 10 December 2026, after the last edit ran

`tab-skips` is corrected like the two in amendment 6. Its first edit made every
disabled separator editable, which changed how keys are handled when a separator
is disabled later, and a case about that failed. Only **before** answers name the
gap, so the correction takes two false gaps from that arm.

The scorer also counted A3, from the cases in the test files, not from the
recorded names as the scoring says.

The two TanStack Query files in the table above became links, because this
repository's link check reads a bare path as one of its own.
