# The corner says Saved

You are writing a long answer in a form, and the page saves it for you as you type. In the corner it says "Saved", so you close the tab. When you come back, the last sentence is missing.

The code behind that corner can be fifteen lines long and look right, and it can work every time you try it, because on your machine the server answers at once. In this post we write the form in plain code, and then twice more as a state machine, with a slow server beside each of them. At the end we describe all three in [TLA+](https://lamport.azurewebsites.net/tla/tla.html), a language in which you say what can happen, so that a computer can try it in every order.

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

When you type, the draft isn't saved any more. `save` sends the text to the server, waits for the answer, and then says that it is saved, and the corner shows whatever `saved` says. But the draft never calls `save` by itself. That is up to the page around it:

```js
let timer
function saveSoon() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (draft.saved) return
    draft.save()
    saveSoon()
  }, 500)
}

input.addEventListener('input', () => {
  draft.type(input.value)
  saveSoon()
})
```

Every letter starts the wait again, and once you have stopped typing for half a second, the page asks whether the draft is saved. **If it isn't, the page calls `save`, and the text goes to the server. If it is, the page sends nothing.** So `saved` does more than fill the corner, because it also decides whether your text is sent at all.

You may already see the problem, and if you don't, nothing is wrong with you, because the code reads well. So let us run it.

## Forty milliseconds, and nine hundred

Somebody writes "Dear", stops to think, and goes on with "Anna". The pause is a little longer than half a second, so the page has just begun to save "Dear" when the next letter comes. Everything else depends on the *latency*, which is the time between sending the text and hearing that it has arrived. This is the form from above, and you can type in it yourself or let it type for you. Leave it on "as first written" for now; "repaired" holds the form without the mistake, which we get to further down.

<!-- figure: saved-code -->

In a test the latency is zero, because the server there is an object in memory. The answer is back before anybody can touch the keyboard, and the corner is right. On your own machine it may be 40 milliseconds. The next letter comes 100 milliseconds after the save has started, so there is still time, and the corner is right again. Now give it 900 milliseconds, as a phone on a train might:

| Time | What happens | In the form | On the server | The corner |
| --- | --- | --- | --- | --- |
| 0.36 s | you have typed the first word | Dear | | Not saved |
| 0.86 s | the page starts to save | Dear | | Not saved |
| 1.44 s | you have typed the second word | Dear Anna | | Not saved |
| 1.76 s | the first text arrives | **Dear Anna** | **Dear** | **Saved** |

There is your missing sentence. The answer from the server was about the old text, and we took it as an answer about the new one. Half a second after your last letter, at 1.94 seconds, the page asks whether the draft is saved, as it always does. The draft says yes, so the page never sends "Dear Anna", and if you close the tab, "Anna" is gone. You can see it in the form above, where that question is the last line to light up.

Nothing in the code changed between the three runs. The mistake was there at zero milliseconds too, but it needs somebody to type while a save is on its way, and at zero there is no such moment. A slower server isn't simply worse, either. Pull the slider all the way to the right, and the corner is wrong for only about a second, because by then the page has already sent "Dear Anna" as well.

Many pages go one step further and don't wait for the answer at all: you press "Post", and your comment is there. This is called an *optimistic update*, and it makes a slow server feel fast, but it is also a corner that says "Saved" before anything was saved. It also changes what people do. Somebody who is waiting for an answer has a reason to stay on the page, while somebody who already sees their comment has none, so they leave, and leaving can stop the very save they were told about. In 2015 a React developer [asked about this on Stack Overflow](https://stackoverflow.com/questions/31887573/a-store-of-actions-for-optimistic-updates-is-a-good-approach-in-redux-flux) with Facebook as the example: a message is on the wall, its author closes the window, the save fails, and nobody tells them. The comment can still appear at once, as long as the page marks it as being sent until the server has it. You can leave too early on our form as well: choose "in production" in the form above, let it type, and close the tab while a text is still on its way. The text is gone, and our corner at least said "Not saved" at that moment, where an optimistic one would already have said "Saved".

## Four tests, every line, eight mutants

The form has tests, and there are four of them. A new draft has nothing to save, typing makes it unsaved, a save that failed doesn't count, and this one:

```js
test('saving sends the text and says so', async () => {
  const { server, draft } = start()
  draft.type('Dear Anna')
  await draft.save()
  assert.equal(server.text, 'Dear Anna')
  assert.equal(draft.saved, true)
})
```

All four pass, and each of them proves something: in this situation, the answer was right. All of them also wait politely until the save is over, so none of them types while it is on its way.

**Coverage** says which code was run by the tests. Here it says 100% of the lines, branches and functions, and it says nothing else, because a test that calls `save` and never looks at the result would give the same number.

**Mutation testing** asks whether anybody is looking. A tool breaks the code in one small place, runs the tests and expects them to complain, and [another post](the-missing-line.md) follows it step by step. [Stryker](https://stryker-mutator.io) broke our draft in eight ways, for example by turning `draft.saved = true` into `draft.saved = false`, and the tests complained about all eight. That is worth having, because if somebody damages one of these lines tomorrow, we will hear about it. But nobody has damaged them. The code does exactly what we meant, and the mistake is in what we meant.

Then perhaps we should write down what we mean before there is any code. This is the idea of spec-driven development, in which a coding agent works from a written specification. [Spec Kit](https://github.com/github/spec-kit) is one of the tools for it, and in the form of [its template](https://github.com/github/spec-kit/blob/main/templates/spec-template.md) ours could be this:

```markdown
- **FR-001**: System MUST save the text while the user is typing.
- **FR-002**: System MUST show "Saved" when the text has been saved.
```

It says what the form is *for*, which neither the code nor the tests could, and somebody who has never seen JavaScript can argue with it. It is also right, and our code looks right beside it. "The text has been saved", but which text? The one you see now, or the one that was there when the save began? A careful reader may ask that, and another may not, because a specification like this is text, and nothing happens when you save it.

## Which text was saved

Now that we have seen the order, it is an ordinary test. We don't need 900 milliseconds for it, only a server that answers when we tell it to:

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

It fails, as it should, and the repair seems clear. We remember what we sent, and say "Saved" only if it is still what the form shows:

```diff
-      await server.put(draft.text)
-      draft.saved = true
+      const sent = draft.text
+      await server.put(sent)
+      if (draft.text === sent) draft.saved = true
```

All five tests pass now, and every line is covered again. This is where most of us would stop. But the fifth test holds one order of events, the one we had already seen, and there is another in which this form still says "Saved" over an old text. Before we look for it, let us write the same form in two other ways, because the way it is written decides which orders can happen at all.

## Three boxes with arrows between them

In the plain code, what the form is doing at any moment is spread over a flag, a text, and a function that waits at its `await`. A *state machine* gives every situation a name, and lists for each of them what can happen there. Our form has three: `saved`, `unsaved` and `saving`. This is the form in [XState](https://stately.ai/docs/xstate):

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
    guards: { sameText: ({ context, event }) => context.text === event.output },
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
          onDone: [{ guard: 'sameText', target: 'saved' }, { target: 'unsaved' }],
          onError: 'unsaved',
        },
      },
    },
  })
```

You can draw it as three boxes with arrows between them, and the corner says "Saved" when we are in the box called `saved`, and "Saving…" while a text is on its way. The page around it stays the same, except that it sends `SAVE` where it used to call `save`. Below, the box we are in is filled, and the arrow we came by is bright. The figure starts with the form as we first wrote it, and "repaired" is the one in the listing:

<!-- figure: saved-graph -->

Typing leads out of `saved`, but in `saving` it only writes the text down and stays there. When the text arrives, which is `onDone`, two arrows leave the box, and the question on them is our repair: is the text still the same? If it is, we are in `saved`. If it isn't, we are in `unsaved`, and the page will save again.

The boxes didn't ask that question for us. The form as first written has one arrow there, `onDone: 'saved'`, which reads just as well and loses "Anna" just as before. The machine made us say what happens when a text arrives, and we said the wrong thing.

It also decided something without asking. Nothing under `saving` says what another `SAVE` should do, so the machine ignores it, and only one save can be on its way at a time. The plain code has no such rule, and that will matter when we come back to it.

## A row for every message

Our mistake lives in the gap between sending a text and hearing that it has arrived, and so far that gap has been easy to miss: it is an `await` in the plain code, and a box to wait in when it is a graph. In the third version the two ends of it are separate messages, `save` and `arrived`, and the form has to listen for each of them. It is written in [faste](https://github.com/theKashey/faste), a smaller library by Anton Korzunov, where the situations are called phases:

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

In XState we stood in a box and asked where we could go from it. Here we take a message and say in which phases somebody listens to it, so it is less of a map and more of a timetable:

| Message | in `saved` | in `unsaved` | in `saving` |
| --- | --- | --- | --- |
| `type` | write, go to `unsaved` | write | write |
| `save` | | send, go to `saving` | |
| `arrived` | | | the same text? `saved`, otherwise `unsaved` |
| `failed` | | | go to `unsaved` |

Here is the same table at work. As first written, `arrived` goes straight to `saved`, and "repaired" asks the question first. The message `type` has two rows here, because two handlers listen for it: one keeps the text in every phase, and the other leaves `saved`:

<!-- figure: saved-phases -->

You can find our lost sentence in the last column. The row for `type` is the letter that comes while a text is on its way, and the row for `arrived` is the answer that comes after it. Keep the two ends of the save in mind, because taking it apart like this is the first thing we will do in TLA+. An empty cell means that nobody is listening, so a second `save` is ignored in this form as well.

## What can happen to a form

We have the form three times now, and we have tried each of them with one way of typing and a handful of latencies. TLA+ has no latency at all. You say what can happen, but not when, and a program tries every order. It looks more like mathematics than like JavaScript, but the questions it asks are down to earth, and you can answer them without knowing any TLA+:

- *What is there to remember?* The text you see, the text the server has, what the corner says, and whatever is on its way.
- *What can happen?* You type. The page starts to save. A text arrives, or the save fails.
- *What must always be true?* If the corner says "Saved", the server has the text you see.

The third answer is the same for all three forms. The first two are not, because each form remembers in its own way.

### Variables that change

The plain code has variables, and lines that change them, so its description has the same ones:

```text
---- MODULE Code ----
VARIABLES
  text,      \* draft.text
  saved,     \* draft.saved
  sending,   \* the texts that wait behind an `await`
  server     \* what the server has

Texts == {"Dear", "Dear Anna"}

Init == text = "" /\ saved = TRUE /\ sending = {} /\ server = ""

Type ==
  /\ text' \in Texts \ {text}
  /\ saved' = FALSE
  /\ UNCHANGED <<sending, server>>

SaveStarts ==
  /\ ~saved
  /\ sending' = sending \union {text}
  /\ UNCHANGED <<text, saved, server>>

SaveEnds == \E sent \in sending:
  /\ server' = sent
  /\ saved' = TRUE
  /\ sending' = sending \ {sent}
  /\ UNCHANGED text

SaveFails == \E sent \in sending:
  /\ sending' = sending \ {sent}
  /\ UNCHANGED <<text, saved, server>>

Next == Type \/ SaveStarts \/ SaveEnds \/ SaveFails

SavedMeansSaved == saved => server = text
====
```

Read `/\` as "and", `\/` as "or", and `server'`, with the little mark, as "`server` after this step". So `SaveEnds` says: take one of the texts that are waiting. Now the server has it, the draft counts as saved, the text isn't waiting any more, and what the form shows stays as it was. In `SaveStarts`, `~saved` means "not saved", and it is the question the page asks before it saves.

Notice that `save` has become two things. In JavaScript they stand on two neighbouring lines, with a small `await` in front of the first, and it is easy to read them as one. Here one of them starts the save, the other ends it, and `Next` says that at any moment any of these things can happen.

A program called [TLC](https://github.com/tlaplus/tlaplus) reads this, starts at the beginning, tries everything that can happen there, then everything that can happen after that, and checks the last line each time. In less than a second it comes back with the four steps from our first table. We know how to repair those:

```diff
-  /\ saved' = TRUE
+  /\ saved' = (saved \/ text = sent)
```

All five of our tests were happy with this repair. TLC finds another way, two steps longer:

| What happens | In the form | On the server | The corner |
| --- | --- | --- | --- |
| you type | Dear | | Not saved |
| the page starts to save | Dear | | Not saved |
| you go on typing | Dear Anna | | Not saved |
| the page starts to save again | Dear Anna | | Not saved |
| the *second* text arrives | Dear Anna | Dear Anna | Saved |
| the *first* text arrives | **Dear Anna** | **Dear** | **Saved** |

Two requests travel separately, and nobody has promised that they arrive in the order in which they left. The form above doesn't show it when it types for you, because then every text takes equally long, but you can make it happen by hand. Choose "as first written", pull the slider all the way to the right, type a word, and wait until it is on its way. The answer now takes five seconds, so you have about four to pull the slider back to zero and type another one.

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

In the description, `SaveStarts` gets one more condition, `sending = {}`, and this time TLC has nothing to show us:

```text
Model checking completed. No error has been found.
53 states generated, 21 distinct states found, 0 states left on queue.
```

The zero at the end is the interesting part. With two texts to type, there are 21 different situations this form can be in, and whatever happens in any of them leads to another of the 21. So it doesn't matter whether you type for a minute or for a week, because there is no further situation left to look at.

### Arrows of a graph

XState has already named the situations, so there is no flag to describe and no set of waiting texts. There is the box we are in, and almost every line is an arrow from one box to another:

```text
---- MODULE Graph ----
VARIABLES
  state,     \* the box we are in
  text,      \* context.text
  sent,      \* what `put` was invoked with
  server     \* what the server has

Texts == {"Dear", "Dear Anna"}

Init == state = "saved" /\ text = "" /\ sent = "" /\ server = ""

Edge(from, to) == state = from /\ state' = to

Write == text' \in Texts \ {text} /\ UNCHANGED <<sent, server>>

TYPE ==
  \/ Edge("saved", "unsaved") /\ Write
  \/ Edge("unsaved", "unsaved") /\ Write
  \/ Edge("saving", "saving") /\ Write

SAVE == Edge("unsaved", "saving") /\ sent' = text /\ UNCHANGED <<text, server>>

StillTheSame == text = sent

Done ==
  /\ \/ Edge("saving", "saved") /\ StillTheSame
     \/ Edge("saving", "unsaved") /\ ~StillTheSame
  /\ server' = sent
  /\ UNCHANGED <<text, sent>>

Failed == Edge("saving", "unsaved") /\ UNCHANGED <<text, sent, server>>

Next == TYPE \/ SAVE \/ Done \/ Failed

SavedMeansSaved == state = "saved" => server = text
====
```

`Done` is the pair of arrows with our question on them. If you put the single arrow back, `Edge("saving", "saved")` with no question, TLC loses "Anna" in the same four steps. With both arrows it finds nothing, in 29 situations, and the longer way with two saves never comes up. `SAVE` is an arrow out of `unsaved` and out of nowhere else, so a second text can't leave before the first has arrived. In the plain code we had to find that out and repair it. Here it follows from the boxes.

### Phases and messages

For the plain code we had to cut `save` in two before we could describe it. In faste it is cut already, so every row of the table becomes a step, and there is only one more thing to remember, the message that will come back:

```text
---- MODULE Phases ----
VARIABLES
  phase,     \* machine.phase()
  text,      \* state.text
  message,   \* the message that will come back, and the text it is about
  server     \* what the server has

Texts == {"Dear", "Dear Anna"}

Nothing == [name |-> "nothing"]

Init == phase = "saved" /\ text = "" /\ message = Nothing /\ server = ""

OnType ==
  /\ text' \in Texts \ {text}
  /\ phase' = IF phase = "saved" THEN "unsaved" ELSE phase
  /\ UNCHANGED <<message, server>>

OnSave ==
  /\ phase = "unsaved"
  /\ phase' = "saving"
  /\ message' \in {[name |-> "arrived", sent |-> text], [name |-> "failed"]}
  /\ UNCHANGED <<text, server>>

OnArrived ==
  /\ phase = "saving" /\ message.name = "arrived"
  /\ phase' = IF text = message.sent THEN "saved" ELSE "unsaved"
  /\ server' = message.sent
  /\ message' = Nothing
  /\ UNCHANGED text

OnFailed ==
  /\ phase = "saving" /\ message.name = "failed"
  /\ phase' = "unsaved"
  /\ message' = Nothing
  /\ UNCHANGED <<text, server>>

Next == OnType \/ OnSave \/ OnArrived \/ OnFailed

SavedMeansSaved == phase = "saved" => server = text
====
```

`OnSave` decides at once what will come back, a text that arrived or a failure, but not when, so you can type as much as you like in between. The answer is the same as for the graph, and this time we got there by copying the table: no error, in 27 situations, and the same four steps if `OnArrived` goes straight to `saved`.

So the three descriptions look as different as the three programs, and the promise in the last lines is the same: when the form says "Saved", `server = text`. It is the only line that says what the form is for, and it doesn't care how we wrote it.

## What each one says

| | It says | It can't see |
| --- | --- | --- |
| The code | What will happen | Whether anybody wanted that |
| Tests | In these situations, the answer was right | The situation nobody wrote |
| Coverage | The tests ran these lines | Whether anybody looked at the answer |
| Mutants | If this line is damaged, a test complains | An idea that is wrong with every line in order |
| A slow server | What happens when an answer is late | The order you didn't try |
| A state machine | What can happen in each situation | Whether the answer you gave there is right |
| A written specification | What we want | Whether the code does it |
| A description in TLA+ | The promise holds, in whatever order these things happen | The code, and whatever you left out |

It isn't a ladder on which the last one makes the first unnecessary. TLC never saw our JavaScript, so it is still the tests that will tell us if somebody breaks it, and the best thing we got from TLC is a test that we wouldn't have thought of.

We use it in the same way for [Variance Authority](../README.md), which skips the tests that your edit doesn't touch. If it skips the wrong one, you see green and the bug goes out, so we described [what may happen between two runs](../selection-safety.md#some-of-the-safeguards-are-model-checked), let TLC write out the orders, and played them on the real code. In a few of them it did skip a test that had to run, and no test of ours had tried that order.

## Where it stops working

- **It knows only what you wrote down.** Our list doesn't say that the page may give up on a slow request, which can still arrive later. When we added that to the plain form, the promise broke again, after seven steps. The page can't repair this alone: the server has to know which text is newer, for example by a number that is sent with it. Two open tabs aren't in the list either, and neither is the reader who closes the tab while the corner still says "Not saved".
- **It doesn't read your code.** If the description says one thing and the code does another, TLC is happy with the description. Playing its steps on the code, as we did with the test above, is how you find out. For something small you can also skip the description and [let a computer walk around in the code itself](one-more-step.md).
- **The world has to be small.** Two texts are enough for this form. Every thing you add multiplies the situations, and a description of the whole application would never finish.
- **Most code doesn't need it.** If the answer depends only on what you pass in, there is no order to get wrong, and a few tests, or [a rule and random inputs](the-missing-line.md), will serve you better.

## Try it

Take something in your application that waits and remembers: a form, a "like" button that changes before the server answers, a search box that asks on every letter, a payment with a "try again". On a piece of paper, answer the three questions: what it remembers, what can happen, and what must always be true. Write the start and the end of every request as two separate things. Then put your finger on each of them and ask what happens if *that* comes next. For something small, this may be all you need, and what you find goes straight into a test.

The cheapest experiment is to make your own server slow. Browsers can do it in their developer tools, and in a test it is a promise that you resolve yourself, as we did above.

To let a computer try the orders, save the first of the three descriptions as `Code.tla`, and next to it these lines as `Code.cfg`:

```text
INIT Init
NEXT Next
INVARIANT SavedMeansSaved
CHECK_DEADLOCK FALSE
```

Take `tla2tools.jar` from the [TLA+ releases](https://github.com/tlaplus/tlaplus/releases), and with Java installed run:

```bash
java -cp tla2tools.jar tlc2.TLC -config Code.cfg Code.tla
```

You will see the four steps. Make the two repairs, watch them go away, and then put your own three answers in place of ours. [Learn TLA+](https://learntla.com) by Hillel Wayne is free and goes on from there.

## How this was run

Run on 24 December 2026, on an Apple M4 Max with macOS 27.0.1 and Node 26.13.1. The form was written for this post. In the tests its server is an object in memory, and on this page it is a timer, so 40 and 900 milliseconds are latencies we chose and not ones we measured. The forms on the page do what the three listed here do, in your browser, and they also report each line, arrow or handler as it runs, so that it can be lit. They save half a second after the last letter, and try again every half a second for as long as the corner says "Not saved". "Close the tab" throws away the saves that are still on their way; a real browser may do that, or the save may still get through. The tests and the coverage are Node's own test runner, and the mutants are StrykerJS 10.2.0. TLC is the one in TLA+ [1.8.0](https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0), on OpenJDK 25.0.2. We played both failing orders on the plain form at its three stages: as first written it loses the text in both, after the first repair only in the longer one, and after the second in neither. TLC also found the four steps in both state machines as first written. They run on XState 5.33.5 and faste 2.0.0. We played every order of up to seven steps on both, repaired, more than nine thousand for each, with saves that arrive late or fail, and neither says "Saved" over an old text. The two requirements are ours, written after Spec Kit's template.
