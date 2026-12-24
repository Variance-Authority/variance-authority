# The corner says Saved

You are writing a long answer in a form, and the page saves it for you as you type. In the corner it says "Saved", so you close the tab. When you come back, the last sentence is missing.

The code behind that corner can be fifteen lines long, with tests that pass, run every line of it, and notice every line that a tool breaks on purpose. The sentence still gets lost. In this post we write those lines, ask the tests, the coverage, the mutants and a written specification what each of them knows about the problem, and then describe the form in [TLA+](https://lamport.azurewebsites.net/tla/tla.html), a language in which you say what can happen, so that a computer can try it in every order.

## A form that saves itself

```js
export function createDraft(server) {
  const draft = {
    text: '',
    saved: true,
    type(text) {
      draft.text = text
      draft.saved = false
    },
    async save() {
      await server.put(draft.text)
      draft.saved = true
    },
  }
  return draft
}
```

When you type, the draft isn't saved any more. As long as it isn't, the page calls `save` every now and then, which sends the text to the server, waits for the answer, and then says that it is saved. The corner shows whatever `saved` says.

You may already see the problem, and if you don't, nothing is wrong with you, because the code reads well. That is about as much as code can say for itself: it tells you what will happen, and not whether anybody wanted that.

## Four tests, every line, eight mutants

So we have tests, and there are four of them. A new draft has nothing to save, typing makes it unsaved, a save that failed doesn't count, and this one:

```js
test('saving sends the text and says so', async () => {
  const { server, draft } = start()
  draft.type('Dear Anna')
  await draft.save()
  assert.equal(server.text, 'Dear Anna')
  assert.equal(draft.saved, true)
})
```

All four pass, and each of them proves something: in this situation, the answer was right.

Then there is **coverage**, which says which code was run by the tests. Here it says 100% of the lines, branches and functions, and it says nothing else. A test that calls `save` and never looks at the result would give the same number.

**Mutation testing** asks whether anybody is looking. A tool breaks the code in one small place, runs the tests and expects them to complain, and [another post](the-missing-line.md) follows it step by step. [Stryker](https://stryker-mutator.io) broke our draft in eight ways, for example by turning `draft.saved = true` into `draft.saved = false`, and the tests complained about all eight. That is a perfect score, and it is worth having, because if somebody damages one of these lines tomorrow, we will hear about it.

But nobody has damaged them. The code does exactly what we meant, and the mistake is in what we meant.

## A specification in words

Then perhaps we should write down what we mean before there is any code. This is the idea of spec-driven development, in which a coding agent works from a written specification. [Spec Kit](https://github.com/github/spec-kit) is one of the tools for it, and in the form of [its template](https://github.com/github/spec-kit/blob/main/templates/spec-template.md) ours could be this:

```markdown
- **FR-001**: System MUST save the text while the user is typing.
- **FR-002**: System MUST show "Saved" when the text has been saved.
```

It says what the form is *for*, which neither the code nor the tests could, and somebody who has never seen JavaScript can argue with it. It is also right. The trouble is that our code looks right beside it. "The text has been saved", but which text? The one you see now, or the one that was there when the save began?

A careful reader may ask that, and another may not, because a specification like this is text, and nothing happens when you save it. We would like one that a computer can try out.

## What can happen to a form

That is what TLA+ is for. It looks more like mathematics than like JavaScript, but the questions it asks are down to earth, and you can answer them for our form without knowing any TLA+.

*What is there to remember?* The text you see, the text the server has, whether the corner says "Saved", and the texts that are on their way to the server.

*What can happen?* You type. The page starts to save. A text arrives at the server.

*What must always be true?* If the corner says "Saved", the server has the text you see.

Notice that in this list, a save is two things. It starts, and some time later the text arrives. In JavaScript they stand on two neighbouring lines, with a small `await` in front of the first, and it is easy to read them as one.

In TLA+, "a text arrives" looks like this:

```text
Arrive == \E sent \in sending:
        /\ server' = sent
        /\ sending' = sending \ {sent}
        /\ saved' = TRUE
        /\ UNCHANGED text
```

Read `/\` as "and", and `server'`, with the little mark, as "`server` after this step". So: take one of the texts that are on their way. Now the server has it, it isn't on its way any more, the corner says "Saved", and the text in the form stays as it was.

The other two are written in the same way, and this is the whole form:

```text
---- MODULE Draft ----
VARIABLES
  text,      \* what the form shows
  server,    \* what the server has
  saved,     \* does the page say "Saved"?
  sending    \* the texts that are on their way

Texts == {"Dear", "Dear Anna"}

Init == text = "" /\ server = "" /\ saved = TRUE /\ sending = {}

Type == /\ text' \in Texts \ {text}
        /\ saved' = FALSE
        /\ UNCHANGED <<server, sending>>

Save == /\ ~saved
        /\ sending' = sending \union {text}
        /\ UNCHANGED <<text, server, saved>>

Arrive == \E sent \in sending:
        /\ server' = sent
        /\ sending' = sending \ {sent}
        /\ saved' = TRUE
        /\ UNCHANGED text

Next == Type \/ Save \/ Arrive

SavedMeansSaved == saved => server = text
====
```

`Next` says that at any moment one of the three can happen, and it doesn't say in which order, because we don't know what you will do or how fast the network is. The last line is our promise.

## Four steps

A program called [TLC](https://github.com/tlaplus/tlaplus) reads this, starts at the beginning, tries everything that can happen there, then everything that can happen after that, and checks the promise each time. It needs less than a second to come back with a broken one, and it shows how it got there:

| What happens | In the form | On the server | The corner |
| --- | --- | --- | --- |
| you type | Dear | | |
| the page starts to save | Dear | | |
| you go on typing | Dear Anna | | |
| the first text arrives | **Dear Anna** | **Dear** | **Saved** |

There is your missing sentence. The answer from the server was about the old text, and we took it as an answer about the new one. If you close the tab now, "Anna" is gone.

None of our tests has these four steps, because all of them wait politely until the save is over. Now that we know the order, though, it is an ordinary test, with a server that answers when we tell it to:

```js
test('typing while a save is on its way is not saved', async () => {
  let arrive
  const server = { put: () => new Promise((resolve) => { arrive = resolve }) }
  const draft = createDraft(server)

  draft.type('Dear')
  const saving = draft.save()
  draft.type('Dear Anna')
  arrive()
  await saving

  assert.equal(draft.saved, false)
})
```

It fails, as it should.

## The repair, and two more steps

The repair seems clear. We remember what we sent, and say "Saved" only if it is still what the form shows:

```diff
-      await server.put(draft.text)
-      draft.saved = true
+      const sent = draft.text
+      await server.put(sent)
+      if (draft.text === sent) draft.saved = true
```

All five tests pass now, and every line is covered again. This is where most of us would stop, and we could have stopped here too, but the description is still lying there, so we change the same line in it and ask again:

```diff
-        /\ saved' = TRUE
+        /\ saved' = (saved \/ text = sent)
```

TLC finds another way, two steps longer:

| What happens | In the form | On the server | The corner |
| --- | --- | --- | --- |
| you type | Dear | | |
| the page starts to save | Dear | | |
| you go on typing | Dear Anna | | |
| the page starts to save again | Dear Anna | | |
| the *second* text arrives | Dear Anna | Dear Anna | Saved |
| the *first* text arrives | **Dear Anna** | **Dear** | **Saved** |

Two requests travel separately, and nobody has promised that they arrive in the order in which they left. The late one writes the old text over the new one, and the corner goes on saying "Saved".

So we also let only one save travel at a time. If one is on its way, `save` does nothing, the draft stays unsaved, and the next save takes care of it. With `let saving = false` above the draft, `save` becomes:

```js
async save() {
  if (saving) return
  saving = true
  try {
    const sent = draft.text
    await server.put(sent)
    if (draft.text === sent) draft.saved = true
  } finally {
    saving = false
  }
}
```

In the description, `Save` gets one more condition, `sending = {}`, and this time TLC has nothing to show us:

```text
Model checking completed. No error has been found.
41 states generated, 21 distinct states found, 0 states left on queue.
```

The zero at the end is the interesting part. With two texts to type, there are 21 different situations this form can be in, and whatever happens in any of them leads to another of the 21. So it doesn't matter whether you type for a minute or for a week, because there is no further situation left to look at.

## The same form as a state machine

Some libraries ask you about the order while you are still writing the code. In a *state machine* every situation has a name, and for each of them you list what can happen there. Our form has three situations: `saved`, `unsaved` and `saving`. This is the form in [XState](https://stately.ai/docs/xstate):

```js
import { assign, fromPromise, setup } from 'xstate'

export const createDraftMachine = (server) =>
  setup({
    actors: {
      put: fromPromise(async ({ input: sent }) => {
        await server.put(sent)
        return sent
      }),
    },
    actions: { write: assign({ text: ({ event }) => event.text }) },
    guards: { stillTheSame: ({ context, event }) => context.text === event.output },
  }).createMachine({
    context: { text: '' },
    initial: 'saved',
    states: {
      saved: { on: { TYPE: { target: 'unsaved', actions: 'write' } } },
      unsaved: { on: { TYPE: { actions: 'write' }, SAVE: 'saving' } },
      saving: {
        on: { TYPE: { actions: 'write' } },
        invoke: {
          src: 'put',
          input: ({ context }) => context.text,
          onDone: [{ guard: 'stillTheSame', target: 'saved' }, { target: 'unsaved' }],
          onError: 'unsaved',
        },
      },
    },
  })
```

And this is the same form in [faste](https://github.com/theKashey/faste), a smaller library by Anton Korzunov, where the situations are called phases:

```js
import { faste } from 'faste'

export const createDraftMachine = (server) =>
  faste()
    .withPhases(['saved', 'unsaved', 'saving'])
    .withMessages(['type', 'save', 'arrived', 'failed'])
    .withState({ text: '' })
    .on('type', ({ setState }, text) => setState({ text }))
    .on('type', ['saved'], ({ transitTo }) => transitTo('unsaved'))
    .on('save', ['unsaved'], ({ state, transitTo, trigger }) => {
      const sent = state.text
      transitTo('saving')
      server.put(sent).then(
        () => trigger('arrived', sent),
        () => trigger('failed'),
      )
    })
    .on('arrived', ['saving'], ({ state, transitTo }, sent) => {
      transitTo(state.text === sent ? 'saved' : 'unsaved')
    })
    .on('failed', ['saving'], ({ transitTo }) => transitTo('unsaved'))
    .create()
```

In both of them the corner says "Saved" when the machine is in `saved`, and the arrival of a text is something that happens by itself, as it was in TLA+. It is `onDone` in the first and `arrived` in the second.

We didn't have to write the second repair at all. Nothing under `saving` says what another save should do, so the machine ignores it, and two texts are never on their way together.

The first repair we still had to know about. If a text arrives and the machine simply goes to `saved`, which is `onDone: 'saved'` in one and `transitTo('saved')` in the other, it reads just as well, and both forms lose "Anna" in the same four steps. The machine made us say what happens when a text arrives, but it couldn't tell us that we had said the wrong thing. For that we still need the promise, and something that tries the orders.

## What each one says

| | It says | It can't see |
| --- | --- | --- |
| The code | What will happen | Whether anybody wanted that |
| Tests | In these situations, the answer was right | The situation nobody wrote |
| Coverage | The tests ran these lines | Whether anybody looked at the answer |
| Mutants | If this line is damaged, a test complains | An idea that is wrong with every line in order |
| A state machine | What can happen in each situation | Whether the answer you gave there is right |
| A written specification | What we want | Whether the code does it |
| A description in TLA+ | The promise holds, in whatever order these things happen | The code, and whatever you left out |

It isn't a ladder on which the last one makes the first unnecessary. TLC never saw our JavaScript, so it is still the tests that will tell us if somebody breaks it, and the best thing we got from TLC is a test that we wouldn't have thought of.

We use it in the same way for [Variance Authority](../README.md), which skips the tests that your edit doesn't touch. If it skips the wrong one, you see green and the bug goes out, so we described [what may happen between two runs](../selection-safety.md#some-of-the-safeguards-are-model-checked), let TLC write out the orders, and played them on the real code. In a few of them it did skip a test that had to run, and no test of ours had tried that order.

## Where it stops working

- **It knows only what you wrote down.** Our list doesn't say that the page may give up on a slow request, which can still arrive later. When we added that, the promise broke again, after seven steps. The page can't repair this alone: the server has to know which text is newer, for example by a number that is sent with it. Two open tabs aren't in the list either.
- **It doesn't read your code.** If the description says one thing and the code does another, TLC is happy with the description. Playing its steps on the code, as we did with the test above, is how you find out. For something small you can also skip the description and [let a computer walk around in the code itself](one-more-step.md).
- **The world has to be small.** Two texts are enough for this form. Every thing you add multiplies the situations, and a description of the whole application would never finish.
- **Most code doesn't need it.** If the answer depends only on what you pass in, there is no order to get wrong, and a few tests, or [a rule and random inputs](the-missing-line.md), will serve you better.

## Try it

Take something in your application that waits and remembers: a form, a "like" button that changes before the server answers, a search box that asks on every letter, a payment with a "try again". On a piece of paper, answer the three questions: what it remembers, what can happen, and what must always be true. Write the start and the end of every request as two separate things. Then put your finger on each of them and ask what happens if *that* comes next. For something small, this may be all you need, and what you find goes straight into a test.

To let a computer do it, save the description above as `Draft.tla`, and next to it these lines as `Draft.cfg`:

```text
INIT Init
NEXT Next
INVARIANT SavedMeansSaved
CHECK_DEADLOCK FALSE
```

Take `tla2tools.jar` from the [TLA+ releases](https://github.com/tlaplus/tlaplus/releases), and with Java installed run:

```bash
java -cp tla2tools.jar tlc2.TLC -config Draft.cfg Draft.tla
```

You will see the four steps. Make the two repairs, watch them go away, and then put your own three answers in place of ours. [Learn TLA+](https://learntla.com) by Hillel Wayne is free and goes on from there.

## How this was run

Run on 24 December 2026, on an Apple M4 Max with macOS 27.0.1 and Node 26.13.1. The form was written for this post, and its server is an object in memory. The tests and the coverage are Node's own test runner, and the mutants are StrykerJS 10.2.0. TLC is the one in TLA+ [1.8.0](https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0), on OpenJDK 25.0.2. We played both failing orders on all three versions of the JavaScript: the first version loses the text in both, the second only in the longer one, and the third in neither. The state machines are XState 5.33.5 and faste 2.0.0. We played every order of up to seven steps on both, more than nine thousand for each, with saves that arrive late or fail, and neither says "Saved" over an old text. We didn't run Spec Kit; the two requirements are ours, written after its template.
