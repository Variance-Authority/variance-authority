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

Somebody writes "Dear", stops to think, and goes on with "Anna". The pause is a little longer than half a second, so the page has just begun to save "Dear" when the next letter comes. Everything else depends on the *latency*, which is the time between sending the text and hearing that it has arrived. This is the form from above, and you can type in it yourself or let it type for you. Leave it on "broken" for now; "fixed" holds the form without the mistake, which we get to further down.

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

All five tests pass now, and every line is covered again. This is where most of us would stop. But the fifth test holds one order of events, the one we had already seen, and there is another in which this form still says "Saved" over an old text. Before we look for it, let us go back to the form with the mistake in it and write it in two other ways, because the way it is written decides which orders can happen at all, and perhaps one of them would have warned us.

## Three boxes with arrows between them

In the plain code, what the form is doing at any moment is spread over a flag, a text, and a function that waits at its `await`. A *state machine* gives every situation a name, and lists for each of them what can happen there. Our form has three: `saved`, `unsaved` and `saving`. This is how they look in [XState](https://stately.ai/docs/xstate), carried over from the first version line by line. Where the plain code calls `server.put`, the machine is in `saving` and `invoke` does the sending. Where it says `draft.saved = true` after the `await`, the machine has `onDone: 'saved'`, which means that it goes to `saved` when the text has arrived:

```js
const states = {
  saved: {
    on: { TYPE: {
      target: 'unsaved', actions: 'write',
    } },
  },
  unsaved: {
    on: {
      TYPE: { actions: 'write' },
      SAVE: 'saving',
    },
  },
  saving: {
    on: { TYPE: { actions: 'write' } },
    invoke: {
      src: 'put', id: 'put',
      input: ({ context }) => context.text,
      onDone: 'saved',
      onError: 'unsaved',
    },
  },
}
```

The rest of the machine says what the two names in it mean. `write` keeps the text that was typed, and `put` sends a text and hands it back when it has arrived:

```js
import {
  assign, fromPromise, setup,
} from 'xstate'

const createDraftMachine = (server) => {
  const write = assign({
    text: ({ event }) => event.text,
  })
  const put = fromPromise(
    async ({ input: sent }) => {
      await server.put(sent)
      return sent
    })

  return setup({
    actors: { put },
    actions: { write },
  }).createMachine({
    context: { text: '' },
    initial: 'saved',
    states,
  })
}
```

You can draw it as three boxes with arrows between them, and the corner says "Saved" when we are in the box called `saved`, and "Saving…" while a text is on its way. The page around it stays the same, except that it sends `SAVE` where it used to call `save`. Below, the box we are in is filled, the arrow we came by is bright, and the lines that made the last move are lit in the code:

<!-- figure: saved-graph -->

On "broken" it loses "Anna" just as the plain code did. While the first text is on its way we are in `saving`, where `TYPE` writes the new letters down and stays. Then the text arrives, `onDone` leads to `saved`, and nobody has looked at what was typed in between. The machine made us say what happens when a text arrives, and we said the wrong thing.

The fix is the same question as before: is the text still the one we sent? In a graph a question stands on an arrow and is called a *guard*. One arrow out of `saving` becomes two. If the text is the same, we go to `saved`, and if it isn't, we go to `unsaved`, and the page will save again:

```diff
   return setup({
     actors: { put },
     actions: { write },
+    guards: {
+      sameText: ({ context, event }) =>
+        context.text === event.output },
   }).createMachine({

   invoke: {
     src: 'put', id: 'put',
     input: ({ context }) => context.text,
-    onDone: 'saved',
+    onDone: [
+      { guard: 'sameText',
+        target: 'saved' },
+      { target: 'unsaved' },
+    ],
     onError: 'unsaved',
   },
```

Here `context.text` is what the form shows now, and `event.output` is the text that `put` handed back. Choose "fixed" above and let it type again, and you will see it leave by the other arrow.

The graph also decided something without asking us. Nothing under `saving` says what another `SAVE` should do, so the machine ignores it, and only one save can be on its way at a time. The plain code has no such rule, and that will matter when we come back to it.

## A row for every message

Our mistake lives in the gap between sending a text and hearing that it has arrived, and so far that gap has been easy to miss: it is an `await` in the plain code, and a box to wait in when it is a graph. In the third version the two ends of it are separate messages, `save` and `arrived`, and the form has to listen for each of them. It is written in [faste](https://github.com/theKashey/faste), a smaller library by Anton Korzunov, where the situations are called phases. Again we carry over the first version, mistake included:

```js
import { faste } from 'faste'

const createDraftMachine = (server) => faste()
  .withPhases(['saved', 'unsaved', 'saving'])
  .withMessages(
    ['type', 'save', 'arrived', 'failed'])
  .withState({ text: '' })

  .on('type', (form, text) =>
    form.setState({ text }))
  .on('type', ['saved'], (form) =>
    form.transitTo('unsaved'))
  .on('save', ['unsaved'], (form) => {
    const sent = form.state.text
    form.transitTo('saving')
    server.put(sent).then(
      () => form.trigger('arrived', sent),
      () => form.trigger('failed'),
    )
  })
  .on('arrived', ['saving'], (form) =>
    form.transitTo('saved'))
  .on('failed', ['saving'], (form) =>
    form.transitTo('unsaved'))

  .create()
  .start('saved')
```

Every `.on` takes a message, the phases in which it is heard, and what to do then. If no phases are given, it is heard in all of them. The line that used to be `draft.saved = true` is now the handler of `arrived`, which goes to `saved`.

In XState we stood in a box and asked where we could go from it. Here we take a message and say in which phases somebody listens to it, so it is less of a map and more of a timetable:

| Message | in `saved` | in `unsaved` | in `saving` |
| --- | --- | --- | --- |
| `type` | write, go to `unsaved` | write | write |
| `save` | | send, go to `saving` | |
| `arrived` | | | go to `saved` |
| `failed` | | | go to `unsaved` |

Here is the same form at work, with its code. In the code `type` has two handlers, one that keeps the text in every phase and one that leaves `saved`. The bright box is the phase we are in, and the lit lines are what ran last:

<!-- figure: saved-phases -->

You can find our lost sentence in the last column of the table. The row for `type` is the letter that comes while a text is on its way, and the row for `arrived` is the answer that comes after it and goes to `saved` whatever was typed. The message even brings the text it is about, because we wrote `trigger('arrived', sent)`, but our handler doesn't take it. The fix is to take it and ask:

```diff
-  .on('arrived', ['saving'], (form) =>
-    form.transitTo('saved'))
+  .on('arrived', ['saving'], (form, sent) =>
+    form.transitTo(
+      form.state.text === sent
+        ? 'saved' : 'unsaved'))
```

An empty cell in the table means that nobody is listening, so a second `save` is ignored in this form as well. And keep the two ends of the save in mind, because taking it apart like this is the first thing we will do in TLA+.

## What can happen to a form

We have the form three times now, and we have tried each of them with one way of typing and a handful of latencies. TLA+ has no latency at all. You say what can happen, but not when, and a program tries every order. It looks more like mathematics than like JavaScript, but the questions it asks are down to earth, and you can answer them without knowing any TLA+:

- *What is there to remember?* The text you see, the text the server has, what the corner says, and whatever is on its way.
- *What can happen?* You type. The page starts to save. A text arrives, or the save fails.
- *What must always be true?* If the corner says "Saved", the server has the text you see.

The third answer is the same for all three forms. The first two are not, because each form remembers in its own way.

### Variables that change

The plain code has variables, and lines that change them, so its description has the same ones. You don't have to read the TLA+ in it. Every line that starts with `\*` is a comment for people, and the comments alone tell the whole story from top to bottom. If you are curious about the lines between them, these are the signs you will meet, here and in the two descriptions after this one:

| Sign | Read it as |
| --- | --- |
| `==` | "is short for" |
| `/\` | and |
| `\/` | or |
| `~` | not |
| `saved'` | `saved` after this step |
| `UNCHANGED` | these stay as they were |
| `\E sent \in sending` | take any one of the texts in `sending`, and call it `sent` |
| `=>` | if the left side is true, the right side must be too |
| `{"Dear", "Dear Anna"}` | the set of these two, and `{}` is an empty one |
| `text' \in Texts \ {text}` | the next `text` is one of `Texts`, but not the one we have |
| `sending \union {text}` | `sending`, with `text` added to it |
| `<<text, saved>>` | `text` and `saved`, as a list |
| `[name \|-> "arrived"]` | a message whose `name` is "arrived" |
| `IF … THEN … ELSE …` | if this is true, the first one, otherwise the second |

This is the form as we first wrote it, with the mistake in it:

```text
---- MODULE Code ----
\* WHAT THERE IS TO REMEMBER

VARIABLES
  text,     \* what the form shows
  saved,    \* does the corner say "Saved"?
  sending,  \* the texts on their way
  server    \* what the server has

\* We only ever type one of these two.
\* It is enough to lose "Anna".
Texts == {"Dear", "Dear Anna"}

\* At the beginning the form is empty,
\* and so is the server.
Init ==
  /\ text = ""
  /\ saved = TRUE
  /\ sending = {}
  /\ server = ""

\* WHAT CAN HAPPEN

\* You type.
Type ==
  \* The form shows another text,
  /\ text' \in Texts \ {text}
  \* the corner says "Not saved",
  /\ saved' = FALSE
  \* and nothing else changes.
  /\ UNCHANGED <<sending, server>>

\* The page starts to save.
SaveStarts ==
  \* It does so only if the corner
  \* says "Not saved".
  /\ ~saved
  \* The text sets out for the server,
  /\ sending' = sending \union {text}
  \* and nothing else changes yet.
  /\ UNCHANGED <<text, saved, server>>

\* A text arrives. It can be any one
\* of those that are on their way.
SaveEnds == \E sent \in sending:
  \* Now the server has it,
  /\ server' = sent
  \* the corner says "Saved",
  /\ saved' = TRUE
  \* the text isn't on its way any more,
  /\ sending' = sending \ {sent}
  \* and the form shows what it showed.
  /\ UNCHANGED text

\* Or a text gets lost.
SaveFails == \E sent \in sending:
  \* It isn't on its way any more,
  /\ sending' = sending \ {sent}
  \* and nobody has noticed anything.
  /\ UNCHANGED <<text, saved, server>>

\* At any moment, any one of these four
\* can happen next.
Next ==
  \/ Type
  \/ SaveStarts
  \/ SaveEnds
  \/ SaveFails

\* WHAT MUST ALWAYS BE TRUE

\* If the corner says "Saved", the server
\* has the text that the form shows.
SavedMeansSaved ==
  saved => server = text
====
```

Notice that `save` has become two things. In JavaScript they stand on two neighbouring lines, with a small `await` in front of the first, and it is easy to read them as one. Here one of them starts the save, the other ends it, and `Next` says that at any moment any of these things can happen.

A program called [TLC](https://github.com/tlaplus/tlaplus) reads this, starts at the beginning, tries everything that can happen there, then everything that can happen after that, and checks the last line each time. In less than a second it comes back with the four steps from our first table. We know how to repair those:

```diff
-  \* the corner says "Saved",
-  /\ saved' = TRUE
+  \* the corner says "Saved" if it did
+  \* already, or if this is the text
+  \* that the form shows now,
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

Two requests travel separately, and nobody has promised that they arrive in the order in which they left. The first form on this page, the one in plain code, doesn't show it when it types for you, because then every text takes equally long, but you can make it happen by hand. Choose "broken", pull the slider all the way to the right, type a word, and wait until it is on its way. The answer now takes five seconds, so you have about four to pull the slider back to zero and type another one.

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

In the description, `SaveStarts` gets one more condition:

```diff
   \* It does so only if the corner
-  \* says "Not saved".
+  \* says "Not saved",
   /\ ~saved
+  \* and nothing else is on its way.
+  /\ sending = {}
```

This time TLC has nothing to show us:

```text
Model checking completed. No error has been found.
53 states generated, 21 distinct states found, 0 states left on queue.
```

TLC made 53 steps in all, and most of them led to a situation it had already seen. The zero at the end is the interesting part, because it means that nothing is left to try. With two texts to type, there are 21 different situations this form can be in, and whatever happens in any of them leads to another of the 21. So it doesn't matter whether you type for a minute or for a week, because there is no further situation left to look at.

### Arrows of a graph

XState has already named the situations, so there is no flag to describe and no set of waiting texts. There is the box we are in, and almost every step is an arrow from one box to another. This is the fixed machine, with both arrows out of `saving`:

```text
---- MODULE Graph ----
\* WHAT THERE IS TO REMEMBER

VARIABLES
  state,   \* the box we are in
  text,    \* what the form shows
  sent,    \* the text we sent last
  server   \* what the server has

Texts == {"Dear", "Dear Anna"}

\* We begin in the box called "saved",
\* and nobody has typed anything.
Init ==
  /\ state = "saved"
  /\ text = ""
  /\ sent = ""
  /\ server = ""

\* WHAT CAN HAPPEN

\* An arrow: we are in one box,
\* and after this step in another.
Edge(from, to) ==
  /\ state = from
  /\ state' = to

\* Keep what was typed.
Write ==
  /\ text' \in Texts \ {text}
  /\ UNCHANGED <<sent, server>>

\* You type. We leave "saved", and in
\* the other two boxes we stay.
TYPE ==
  \/ Edge("saved", "unsaved") /\ Write
  \/ Edge("unsaved", "unsaved") /\ Write
  \/ Edge("saving", "saving") /\ Write

\* The page saves. This arrow leaves
\* "unsaved" and no other box.
SAVE ==
  /\ Edge("unsaved", "saving")
  \* Remember which text we sent.
  /\ sent' = text
  /\ UNCHANGED <<text, server>>

\* The question on the arrows, "sameText"
\* in the code: does the form still show
\* the text we sent?
SameText == text = sent

\* The text arrives.
Done ==
  \* If it is the same, go to "saved".
  \* If it isn't, go to "unsaved".
  /\ \/ /\ SameText
        /\ Edge("saving", "saved")
     \/ /\ ~SameText
        /\ Edge("saving", "unsaved")
  \* Either way, the server has it now.
  /\ server' = sent
  /\ UNCHANGED <<text, sent>>

\* The text gets lost, and we go back.
Failed ==
  /\ Edge("saving", "unsaved")
  /\ UNCHANGED <<text, sent, server>>

\* At any moment, any arrow that leaves
\* the box we are in can be the next.
Next == TYPE \/ SAVE \/ Done \/ Failed

\* WHAT MUST ALWAYS BE TRUE

\* In the box called "saved", the server
\* has the text that the form shows.
SavedMeansSaved ==
  state = "saved" => server = text
====
```

`Done` is the pair of arrows with our question on them. If you put the single arrow back, `Edge("saving", "saved")` with no question, TLC loses "Anna" in the same four steps. With both arrows it finds nothing, in 29 situations, and the longer way with two saves never comes up. `SAVE` is an arrow out of `unsaved` and out of nowhere else, so a second text can't leave before the first has arrived. In the plain code we had to find that out and repair it. Here it follows from the boxes.

### Phases and messages

For the plain code we had to cut `save` in two before we could describe it. In faste it is cut already, so every row of the table becomes a step, and there is only one more thing to remember, the message that will come back. This one is the fixed form as well:

```text
---- MODULE Phases ----
\* WHAT THERE IS TO REMEMBER

VARIABLES
  phase,    \* the phase we are in
  text,     \* what the form shows
  message,  \* what will come back
  server    \* what the server has

Texts == {"Dear", "Dear Anna"}

\* No message is on its way back.
Nothing == [name |-> "nothing"]

\* We begin in the phase "saved", and
\* nobody has typed anything.
Init ==
  /\ phase = "saved"
  /\ text = ""
  /\ message = Nothing
  /\ server = ""

\* WHAT CAN HAPPEN

\* The row for "type".
OnType ==
  \* Keep what was typed,
  /\ text' \in Texts \ {text}
  \* leave "saved" if we were there,
  /\ phase' = IF phase = "saved"
              THEN "unsaved"
              ELSE phase
  \* and change nothing else.
  /\ UNCHANGED <<message, server>>

\* The row for "save".
OnSave ==
  \* It is heard only in "unsaved".
  /\ phase = "unsaved"
  /\ phase' = "saving"
  \* One of two messages will come back:
  \* this text has arrived, or it failed.
  /\ message' \in {
       [name |-> "arrived", sent |-> text],
       [name |-> "failed"]}
  /\ UNCHANGED <<text, server>>

\* The row for "arrived".
OnArrived ==
  \* It is heard only in "saving".
  /\ phase = "saving"
  /\ message.name = "arrived"
  \* If the form still shows the text that
  \* was sent, go to "saved". If it
  \* doesn't, go to "unsaved".
  /\ phase' = IF text = message.sent
              THEN "saved"
              ELSE "unsaved"
  \* The server has that text now,
  /\ server' = message.sent
  \* and we wait for no other message.
  /\ message' = Nothing
  /\ UNCHANGED text

\* The row for "failed".
OnFailed ==
  \* It is heard only in "saving", and
  \* leads back to "unsaved".
  /\ phase = "saving"
  /\ message.name = "failed"
  /\ phase' = "unsaved"
  /\ message' = Nothing
  /\ UNCHANGED <<text, server>>

\* At any moment, any row can be next.
Next ==
  \/ OnType
  \/ OnSave
  \/ OnArrived
  \/ OnFailed

\* WHAT MUST ALWAYS BE TRUE

\* In the phase "saved", the server has
\* the text that the form shows.
SavedMeansSaved ==
  phase = "saved" => server = text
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
\* Where to begin,
INIT Init
\* what can happen,
NEXT Next
\* and what must always be true.
INVARIANT SavedMeansSaved
\* It is fine if nothing more happens.
CHECK_DEADLOCK FALSE
```

Take `tla2tools.jar` from the [TLA+ releases](https://github.com/tlaplus/tlaplus/releases), and with Java installed run:

```bash
java -cp tla2tools.jar tlc2.TLC -config Code.cfg Code.tla
```

You will see the four steps. Make the two repairs, watch them go away, and then put your own three answers in place of ours. [Learn TLA+](https://learntla.com) by Hillel Wayne is free and goes on from there.

## How this was run

Run on 24 December 2026, on an Apple M4 Max with macOS 27.0.1 and Node 26.13.1. The form was written for this post. In the tests its server is an object in memory, and on this page it is a timer, so 40 and 900 milliseconds are latencies we chose and not ones we measured. The forms on the page are the three listed here, running in your browser, and what lights up is the lines, arrows and handlers that ran last. They save half a second after the last letter, and try again every half a second for as long as the corner says "Not saved". "Close the tab" throws away the saves that are still on their way; a real browser may do that, or the save may still get through. The tests and the coverage are Node's own test runner, and the mutants are StrykerJS 10.2.0. TLC is the one in TLA+ [1.8.0](https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0), on OpenJDK 25.0.2. We played both failing orders on the plain form at its three stages: the broken one loses the text in both, after the first repair only in the longer one, and after the second in neither. TLC also found the four steps in both broken state machines. They run on XState 5.33.5 and faste 2.0.0. We played every order of up to seven steps on both of the fixed ones, more than nine thousand for each, with saves that arrive late or fail, and neither says "Saved" over an old text. The two requirements are ours, written after Spec Kit's template.
