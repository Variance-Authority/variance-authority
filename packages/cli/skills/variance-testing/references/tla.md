# Test behaviour with TLA+

TLA+ is a language for writing down what a system may do, one step at a time.
Its checker, TLC, tries every order of those steps up to a bound and prints the
shortest one that breaks a rule. Here it does one job: it writes the test cases
that a person would not think of. The tests then run those cases against the
real code. A model that no test replays says nothing about the code.

## Decide whether a model is worth it

Use one when all three are true:

- The code remembers something between calls.
- Several events can happen in more than one order: a retry, a late answer, a
  cancel, an eviction, a second caller.
- You can state what must be true without naming anything inside the code.

Otherwise write a table of inputs, or a property test. If the only difficulty is
order and there are three or four events, enumerate the orders in the test.

Model one behaviour, not the library. Choose it from the documentation and the
names of the existing tests: the one whose wrong answer costs a user most and
whose tests try the fewest orders. A model says nothing about the rest of the
library. When you are asked for defects anywhere in it, write ordinary tests
from the documentation as well: they cost less and cover more ground.

The record answers these questions about the code and its tests:

| Question | Command |
|---|---|
| Which tests run this function? | `variance covering --file <path> --function <name>` |
| What did one test run, in order? | `variance story --file <test file> --name <case>` |
| Would a test notice this code broken? | `variance proves --file <test file> -- <command>` |
| Which test files can this edit skip? | `variance select` |

## Know what the rule is for

TLC checks that a decision keeps a rule. It never asks whether anybody wanted
the rule, so a perfect model can guard a mistake. Before you write a model, read
this table from the bottom up. Each level exists for the level above it:

| Level | Says | Where to look |
|---|---|---|
| The purpose | why people use the product | the README's opening, a statement of principles |
| What people are told | what they can expect from it, and where it stops | the user documentation |
| A promise | one rule that keeps a part of that true | the files described below |
| A model | what happens to the rule in every order of events | the `.tla` file |
| The code and its tests | what really happens | the source |

An example. A tool skips the tests that a change does not concern, so that
people wait less. Some tests start another program, and the tool cannot see
which files that program reads. So an agent added a rule: such a test always
runs. The rule was modelled, its cases were replayed, and everything passed. A later
change to documentation ran 136 of 194 test files, and none of them had a reason
to run.

Every level agreed with the one beside it, and nobody had looked at the top. The
rule kept "never skip a test you are unsure about" and broke "people wait less",
which is why the tool exists. The project also had a place to name such files by
hand. The right repair was to remove the rule, not to improve it. That has a
price, and it was said aloud: when nobody names the file, a test that needed to
run can be skipped, and only the full run after the merge finds it.

These questions find that early:

- Which sentence in the user documentation does this rule keep true? If there is
  none, the rule may not be needed, and a model of it is wasted work.
- What does the rule cost somebody who does not have the problem? Try it on a
  change that has nothing to do with it, and count.
- Which other promise does it work against? Safety usually pulls against speed.
  The purpose decides between them. When it does not, ask the owner of the
  product, and give both costs.
- Is there already a way to do this that the user controls?

This is a way to think and not a list of steps. A small repair inside a rule that
everybody accepts needs none of it. A new rule, or one that makes the product do
more for everybody, does.

## Write the promises before you read the code

A model says how a rule is checked. It does not say why the rule exists, and a
person who does not read TLA+ cannot tell whether it is the right one. So write
the rule first, in plain words, in files of its own:

- **A promise** is one Markdown file with one rule. It has the sentence, then
  `Because:` with the reason, and the place that states it when there is one, and
  `Broken when:` with one failure that a user would see. If it needs another
  promise, `Rests on:` links to it. It names nothing from the code and nothing
  from the model.
- **A part** is one Markdown file for one piece of the product. It says what the
  piece decides, links under `Keeps:` to the promises it keeps, and says under
  `Here:` what their words mean in this piece. Several models can share a part,
  and several parts can share a promise.

The links go up only: a law names its promise in a comment, and a promise does
not list its laws. You can then add or replace a model without an edit to a
promise.

Take each promise from the README, the types' comments, the changelog or an
issue. The code shows what happens today, so a promise copied from it agrees
with every defect in it. It also narrows the search: once you have seen a
suspicious line, you model that line, and the check finds only what you already
knew. Write the promises and the five parts of the model below before you open
the source.

The promises belong to the person who owns the product, and a wrong one makes
every case wrong. Hand them over with the model, and do not edit a promise to
make a model or a test pass.

The model has five parts:

1. **The world.** What is true whether or not the code notices: the text the
   user typed, the text the server has.
2. **The events.** Everything a caller, a timer or the network can do,
   failures included. Go through the documentation for what can happen in the
   middle: a callback that throws or calls back in, a stop, a restart, a second
   caller. List every public function and option that changes the same state,
   also when the documentation describes it as another feature. Leave one out
   only on purpose, and say so in the report. Split an event wherever a caller
   can look in between.
3. **The answer.** What the code reports or does that a caller can see.
4. **The laws.** What the answer must be, computed from the world. Put a
   `Keeps:` comment with the path of a promise above each. A law with no promise
   is either not needed or shows a promise that nobody wrote down. Write two
   directions: one law that a careless policy breaks, and one that a policy
   which always gives the safe answer breaks. For a cache the first is "the
   answer is what a fresh call returns" and the second is "the work does not
   run again when nothing changed".
5. **The policies.** The decision you believe is right, and two or more wrong
   ones that a competent person could write. For each promise, one of them does
   what its `Broken when:` describes, and it must break a law that links to that
   promise. This is the test of the model: a model that lets the described
   failure through does not keep the promise.

A law never uses the policy or an operator the policy uses. If they share one,
the law compares the policy with itself and is always true.

## An example

A draft editor shows "unsaved". Its documentation says: *the mark disappears
when the server has the text on the screen, and only then.* The user can type
while a save is on its way. That sentence holds two promises.
`promises/nothing-typed-is-lost.md`:

```md
# Nothing typed is lost

While the server does not have the text on the screen, the draft is marked.

Because: a user who sees no mark closes the page ("Saving" in the README).

Broken when: the user types while a save is on its way, and the end of that
save removes the mark.
```

`promises/no-false-alarm.md`:

```md
# No false alarm

When the server has the text on the screen, the draft is not marked.

Because: users stop reading a mark that is often wrong ("Saving" in the README).

Broken when: a save ends well, nobody typed, and the mark stays.
```

`draft.md` is the part:

```md
# Draft

Decides when a draft is marked as unsaved.

Keeps:

- [nothing typed is lost](promises/nothing-typed-is-lost.md)
- [no false alarm](promises/no-false-alarm.md)

Here:

- "marked" is what `unsaved` returns
```

`Draft.tla`:

```tla
---- MODULE Draft ----
\* Promises: draft.md
EXTENDS Naturals, Sequences, TLC, Json
CONSTANTS Policy, Steps
VARIABLES text, server, sending, unsaved, history

Idle == 99
Init == text = 0 /\ server = 0 /\ sending = Idle /\ unsaved = FALSE /\ history = <<>>

\* The decision on trial: is the draft still unsaved when a save ends?
AfterSave(ok) ==
  CASE Policy = "right"      -> IF ok THEN sending # text ELSE unsaved
    [] Policy = "any-finish" -> IF ok THEN FALSE ELSE unsaved
    [] Policy = "any-end"    -> sending # text
    [] Policy = "never"      -> TRUE

Log(event) == history' = Append(history, [event |-> event, unsaved |-> unsaved'])

Type == text' = text + 1 /\ unsaved' = TRUE /\ UNCHANGED <<server, sending>> /\ Log("type")
Save == sending = Idle /\ unsaved /\ sending' = text /\ UNCHANGED <<text, server, unsaved>> /\ Log("save")
Ok   == sending # Idle /\ server' = sending /\ sending' = Idle /\ unsaved' = AfterSave(TRUE)
        /\ UNCHANGED text /\ Log("ok")
Fail == sending # Idle /\ sending' = Idle /\ unsaved' = AfterSave(FALSE)
        /\ UNCHANGED <<text, server>> /\ Log("fail")

Next == Len(history) < Steps /\ (Type \/ Save \/ Ok \/ Fail)

\* The laws. They read the text and the server, never the policy.
\* Keeps: promises/nothing-typed-is-lost.md
NothingLost  == ~unsaved => server = text
\* Keeps: promises/no-false-alarm.md
NoFalseAlarm == unsaved => server # text

\* The export: every history that cannot go on, at the bound or before it.
\* It needs one worker: two lose cases without a message.
ASSUME TLCGet("config").worker = 1 /\ TLCSet(1, {})
Collect == ~ENABLED Next => TLCSet(1, TLCGet(1) \cup {history})
Write   == JsonSerialize("draft.cases.json", [cases |-> TLCGet("all")[1][1]])
====
```

`right.cfg` checks the policy you believe in and writes the cases:

```text
INIT Init
NEXT Next
CHECK_DEADLOCK FALSE
CONSTANTS Policy = "right" Steps = 5
INVARIANTS NothingLost NoFalseAlarm Collect
POSTCONDITION Write
```

Each wrong policy has a file of its own, here `any-finish.cfg`, without
`Collect` and `POSTCONDITION`, so it cannot overwrite the cases:

```text
INIT Init
NEXT Next
CHECK_DEADLOCK FALSE
CONSTANTS Policy = "any-finish" Steps = 5
INVARIANTS NothingLost NoFalseAlarm
```

Run the checker from the model's directory, with the path of the jar from
[Install it](#install-it):

```bash
java -XX:+UseParallelGC -cp tla2tools.jar tlc2.TLC -workers 1 -noGenerateSpecTE -config right.cfg Draft.tla
```

| Policy | Exit code | TLC prints |
|---|---|---|
| `right` | 0 | `No error has been found`, and it writes 25 cases |
| `any-finish` | 12 | `NothingLost is violated`: type, save, type, ok |
| `any-end` | 12 | `NothingLost is violated`: type, save, fail |
| `never` | 12 | `NoFalseAlarm is violated`: type, save, ok |

`any-finish` does what the first promise calls broken, and `never` what the
second does. Each breaks the law that links to that promise.

Exit code 12 is a broken law and is what a wrong policy must give. Any other
non-zero code is a mistake in the model. Read each printed order as a sentence
about the world, "the user typed while the save was on its way", and check that
it is the reason you expected. A wrong policy that passes means that a law is
missing, or that the bound is too small to reach the case.

`draft.replay.test.mjs` runs each case against the real editor:

```js
/// <depends path="./draft.cases.json" />
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraft } from './draft.mjs';

const { cases } = JSON.parse(readFileSync(new URL('./draft.cases.json', import.meta.url), 'utf8'));

test('the model exported cases', () => assert.ok(cases.length > 0));

for (const history of cases) {
  test(history.map((step) => step.event).join(', '), async () => {
    let answer;
    const draft = createDraft(() => new Promise((resolve, reject) => { answer = { resolve, reject }; }));
    let saving;
    const act = {
      type: () => draft.type(),
      save: () => { saving = draft.save(); },
      ok: () => { answer.resolve(); return saving; },
      fail: () => { answer.reject(new Error('offline')); return saving; },
    };
    const seen = [];
    for (const { event } of history) {
      await act[event]();
      seen.push({ event, unsaved: draft.unsaved });
    }
    assert.deepEqual(seen, history);
  });
}
```

It passes on this editor, and four cases fail when `saved = sent` is changed to
`saved = text`:

```js
export function createDraft(send) {
  let text = 0;
  let saved = 0;
  let sending = false;
  return {
    type() { text += 1; },
    async save() {
      if (sending || text === saved) return;
      const sent = text;
      sending = true;
      try { await send(sent); saved = sent; } catch {} finally { sending = false; }
    },
    get unsaved() { return text !== saved; },
  };
}
```

## Read TLA+

| Written | Means |
|---|---|
| `x' = x + 1` | after this step, `x` is one more |
| `UNCHANGED <<x, y>>` | this step leaves both alone. A step says what happens to every variable |
| `/\`, `\/`, `~`, `#` | and, or, not, not equal |
| `A => B` | if A then B |
| `\E k \in Keys : Get(k)` | the step happens for some key, and TLC tries each |
| `[f EXCEPT ![k] = v]` | `f` with one entry changed |
| `[k \in Keys \|-> 0]` | an entry for each key |
| `<<1, 2>>`, `Append(s, x)`, `s[Len(s)]` | a sequence, one more at its end, its last. Sequences start at 1 |
| `{x \in S : P(x)}`, `Cardinality(S)` | a filter, and a count, which needs `EXTENDS FiniteSets` |

A condition with no prime is a guard: the step cannot happen while it is false.
You need no temporal operators for this work.

## Replay the cases

- Put the cases in a committed JSON file and the test in the project's own
  runner. Nobody then needs Java to run the tests.
- Each case is a list of events and what a caller sees after each. Compare every
  observation, not only the last.
- Call the published entry point. Control time and the network from outside,
  with the runner's fake clock or a promise you resolve. Do not write the
  library's logic again in the test.
- Assert that the file is not empty, so a failed export cannot pass.
- Write the cases again in the change that edits the model or a `.cfg`. The
  tests need no Java, so they stay green on cases from an old model. To catch
  that, run `right.cfg` in a CI job that has Java, and after it the `.cfg` that
  writes the cases when that is another one, then
  `git diff --exit-code draft.cases.json`: the same model writes the same bytes.
- `variance` selects the replay when the code it runs changes. For the cases,
  the test imports the JSON file, or names it in a comment at its top,
  `/// <depends path="./draft.cases.json" />`, when it reads it with `fs`.
- Keep the cases few enough to read, some tens to a few hundred. When there are
  more, lower `Steps`, or export one case for each transition: define
  `States` as the tuple of every variable but `history`, define
  `Edge == TLCSet(1, TLCGet(1) \cup {history'})`, and in the `.cfg` replace
  `Collect` with the lines `VIEW States` and `ACTION_CONSTRAINT Edge`. A variable
  that keeps every past answer makes every state different, so leave it out of
  `States` too. TLC then skips states that a law could still tell apart: check
  the laws in `right.cfg` without the view, `Collect` and `POSTCONDITION`, and
  write the cases from a separate `cases.cfg`.

Then break the code by hand in the decision you modelled and run the test. It
must fail, and the failing case must be about that decision. Restore the code,
and run the recorded command again if that is what you ran:
[a broken run changes the record](../SKILL.md#see-which-regions-a-test-would-not-notice-broken).
If it stays green, check first that the tests ran: a break can loop forever or
crash the runner, and a script then reads the result of the run before. After
that, the test observes the wrong thing or the cases never reach the decision.

## When the code and the model disagree

Follow the link from the law to its promise, and decide by the promise:

- The promise agrees with the model: it is a defect in the code. Keep the
  shortest failing case as an ordinary test and report it with the promise.
- The promise agrees with the code: the model is wrong. Correct it, and run the
  wrong policies again.
- The promise does not say, or it looks wrong: ask its owner, and name both
  readings. The answer goes into the promise first and into the model after it.

Never change the model only because the code disagrees with it.

A defect nobody has fixed yet makes many cases fail. Keep all of them in the
file. Mark the ones it explains as expected failures, with the marker your
runner has for that, such as `it.failing` in Jest or `it.fails` in Vitest. Choose
them by a condition on the events, never by a list of the tests that fail today:
the fix then turns exactly those red. The marker accepts any failure, so a second
defect can hide in a marked case. For those cases add an ordinary test that
compares every observation before the step where the known defect shows.

## Install it

TLC needs Java 11 or newer and one file, `tla2tools.jar`. Ask before you
download it:

```bash
curl -fL -o tla2tools.jar https://raw.githubusercontent.com/Variance-Authority/variance-authority/9d307c853d34fb74daacc77961a3752e3cc0ac11/tools/tla2tools.jar
echo "146093074e502bcb04763af8c32bb70d29f7ce7bc1a0f1107b139725385dcf89  tla2tools.jar" | shasum -a 256 -c
```

This is the build that Variance Authority checks its own models with, at a fixed
commit, so the file and its sum do not change. If the check fails, delete the
file and do not run it. The TLA+ project replaces the file
in its own `v1.8.0` release with newer builds, so a sum of that one stops
matching.

When only you run the models, keep the jar out of git. When a CI job runs them,
offer to commit it, about 4.5 MB, so that the job downloads nothing. To take
another build, ask the user, run every policy again, and keep it if each one ends
as before and the cases file does not change.

The JSON module used above is inside the jar. The older 1.7.4 has neither it nor
the option `-noGenerateSpecTE`.

**Without Java**, keep the method and lose the checker. Write the world, the
events and the laws as plain functions in the test file, generate every order up
to the bound with a loop, and after each event compare the real code with the
law. Try the wrong policies there too. Say in your report that TLC did not run.

## What to hand over

A model is finished when all of these are true. "No error has been found" alone
is not one of them.

- Every law links to a promise that its part keeps. Nothing checks these links
  for you: read them. A promise with no law is not modelled, and the report names
  it.
- For each promise that a law links to, a wrong policy does what `Broken when:`
  describes, and it breaks a law that links to that promise. Whether that policy
  is the described failure is for a person to judge, so name the pairs in the
  report.
- The promises, the part, the model, its `.cfg` files, the cases and the test
  are committed together, with the command that writes the cases. TLC also
  leaves a `states` directory, which stays out of git.
- The right policy passes, and each wrong one breaks the law you named.
- Every case runs against the real code, and a break you made by hand failed.
- The report gives the bound, "every order of up to 5 events, one save at a
  time", and what the model leaves out. Nothing is proved beyond that.
- For each defect, the report says how it was found: by a replayed case, or by
  reading or trying the code before the model existed.

Stop a check that runs longer than a minute, and lower the bound or the number
of keys. A defect that needs more than two of something is rare.
