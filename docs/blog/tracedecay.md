# What an agent remembers after the code changes

[TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) gives a coding agent a memory: facts it learned in one session, returned in the next. [Variance Authority](../README.md) keeps a record of what each test ran. We stored a true fact in TraceDecay, made it false with a one-line edit, and asked again. The fact came back unchanged: in TraceDecay, trust changes when somebody rates or edits the fact, and an edit to the code does neither. The record pointed at four test files, which held every test that failed, and could not say what the code had been for. On the way we met a third kind of memory that was also wrong: the name of a test.

## The target: how does a paused mutation resume?

[TanStack Query](https://tanstack.com/query) pauses a mutation when the network is down, and continues it later. The explanation crosses four files. `onlineManager` notices the network, `QueryClient.mount` has subscribed to it, `resumePausedMutations` goes through the waiting mutations, and each one's `retryer` continues.

That is worth remembering. It fits in one sentence, and no single file contains it. So we stored the sentence an agent might write:

> Paused mutations resume when the network returns: onlineManager fires, QueryClient.mount calls resumePausedMutations, and the retryer continue() restarts the mutation.

The sentence is true, and incomplete. `mount` subscribes to window focus as well, and calls the same method there. We left the fact as it was, because notes are often like that: right about the part somebody looked at.

## Then the code changes

We deleted one line from a callback inside `mount`:

```diff
 this.#unsubscribeOnline = onlineManager.subscribe(async (online) => {
   if (online) {
-    await this.resumePausedMutations()
     this.#queryCache.onOnline()
   }
 })
```

Now the fact is false. We let TraceDecay sync its index with the edit and asked it how a paused mutation resumes.

The fact came back first, with its trust of 0.70 unchanged. With it came a request to rate it.

This is how it is [designed to work](https://github.com/ScriptedAlchemy/tracedecay/blob/master/docs/TRUST-DECAY-SEMANTICS.md). A fact in TraceDecay is a sentence with a trust score. Its rank combines how relevant it is, how trusted it is and how old it is, with a half-life of a year. Feedback changes the trust: up by 0.05 when a fact helped, down by 0.10 when it did not. We rated this one unhelpful, and its trust became 0.60. We did not test how many such ratings it takes before the fact stops coming back first.

So the correction comes from the reader. An agent that checks the fact against the code can lower it. An agent that believes the fact writes code that depends on it. The edit itself did not count against the fact.

## What the record does with the same edit

The [execution record](../execution-record.md) contains no sentences. It contains which tests ran which regions of which files, tied to the text of those files. When the text changes, Variance Authority compares the old regions with the new ones.

`variance select` chose 4 of 188 test files for the deleted line. We then ran the whole suite to check. Seven tests failed, in two files, and both files were among the four.

The size of that answer needs an explanation. The record holds 2,641 tests that ran `mount`, more than half of the 4,516 that passed, because so many tests mount a client. But the edit was in the callback inside `mount`, and that callback runs only when the network returns. The record keeps the two apart.

What it cannot do is tell the story. Nothing in it says that mutations pause, why they resume, or that focus does it too. You could work that out again from the failing tests, and saving you that work is what a memory is for.

## The test with the right name

TraceDecay returned something else with the fact: a pointer to a test called "should resume paused mutations when coming online". That looks like the evidence for our sentence. Its file was among the four that Variance Authority selected, and the test isn't among the seven that failed. With the line deleted, it still passes.

The test goes offline, starts two mutations, checks that they are marked as paused, and goes online again, all without waiting in between. A mutation marks itself as paused first and begins to wait a moment later. By that moment the network is back, so there is nothing to resume. When we let the clock advance once before going online, the test passed with the line and failed without it.

A test's name is a claim that somebody wrote down, like a fact in a memory. The name did not change when the behaviour did. Only running it, with the code broken, showed what it checks.

## Three ways to be out of date

| | TraceDecay's fact | A test's name | Variance Authority's record |
| --- | --- | --- | --- |
| What is kept | A sentence, with a trust score | A sentence | Regions of code, with the tests that ran them |
| Who writes it | An agent or a person | Whoever wrote the test | The test run |
| What shows it is out of date | A reader who says so, or age | Nothing, until somebody breaks the code | A change in the code it describes |
| What it cannot tell you | Whether it is still true | Whether the test checks it | Why the code is like that, or whether a test that ran it checks it |

If you use a memory, store each fact with a test that demonstrates it, and break the code once to see that test fail. The next reader then has something to run. This works in a plain Markdown file too.

## What TraceDecay does better

- **It keeps the reason.** Variance Authority has nowhere to put "we tried the other way, and it broke offline mode". Comments and commit messages do, and an agent has to find them first.
- **It needs no test run.** It indexed the TanStack Query repository in 1.3 seconds and was ready to answer. Our record needed a full run of the tests, about 15 seconds here.
- **It covers much more.** It offers an agent 103 tools over code, sessions and facts. Variance Authority answers a narrow set of questions about code and tests.

The two are not alternatives. An agent could use TraceDecay for what people decided, and the record for what an edit touches.

## How this was run

Run on 16 December 2026, on an M4 Max with 14 cores and 64 GB that was doing other work at the time.

- TraceDecay 0.0.74, run from the command line. Variance Authority 0.39.0, built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, [Vitest](https://vitest.dev) 4.1.2. TraceDecay indexed 2,948 files there.
- We called the tools ourselves. We did not measure whether an agent does better work with either one, and we tried one fact, not a memory built up over weeks.
