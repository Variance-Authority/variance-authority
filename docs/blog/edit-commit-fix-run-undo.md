# Edit, commit, fix, run, undo

After an edit, we would like to run only the tests that can give a new answer, and skip the rest. The function that chooses them can be a dozen lines long, and the one in this post has tests that pass, run every line of it, and complain whenever a tool breaks one of those lines on purpose. It still skips a failing test if you edit a file, commit it, fix it, run the tests and undo the fix, in that order.

We wrote it for this post, but the mistake in it is real, because we have made it in our own product. So let us ask everybody who is supposed to know, which means the code, the tests, the coverage, the mutants and a written specification, what each of them says about these dozen lines. After that we describe the same lines in [TLA+](https://lamport.azurewebsites.net/tla/tla.html), a language for saying what a program remembers and what can happen to it, so that a computer can try every order for us.

## A dozen lines that choose tests

Here every test has one file that it is about, and `repo` is a folder with its history: `read` gives the text of a file as it is now, `readAt` gives its text in some commit, and `head` is the latest commit.

```js
// Which tests do we have to run now?
export function select(tests, memory, repo) {
  return tests.filter(
    (test) =>
      memory.failed.includes(test.name) ||
      repo.read(test.file) !== repo.readAt(memory.commit, test.file),
  )
}

// After a run, write down where we were and what failed.
export function remember(results, repo) {
  return {
    commit: repo.head(),
    failed: results.filter((result) => !result.passed).map((result) => result.name),
  }
}
```

After each run we write down the commit we were at and the names of the tests that failed. The next time, a test has to run if it failed before, or if its file is different from the file in that commit. If neither is true, nothing has changed for this test, and we can skip it.

It reads well, and that is about as much as code can say for itself. It tells you what will happen when you call it, and it has no way to tell you whether that is what anybody wanted.

## Four tests, every line, fourteen mutants

For that we have tests, and this function has four. One checks that nothing runs when nothing has changed, one that an edit selects the test of that file, and one that a test which failed runs again even without an edit. The remaining one thinks of commits too:

```js
test('an edit is still selected after it is committed', () => {
  const repo = start()
  const memory = remember([passed(price), passed(cart)], repo)
  repo.edit('price.js', 'broken')
  repo.commit()
  assert.deepEqual(select(tests, memory, repo), [price])
})
```

All four pass, and each of them proves something: in this one situation, the answer was this one. How much of the function did they visit on the way? That is what coverage counts, and this is the row it prints for our function:

```text
file      | line % | branch % | funcs % | uncovered lines
select.js | 100.00 |   100.00 |  100.00 |
```

Coverage says which code was run by the tests, and it says nothing else. A test that calls the function and never looks at the answer would colour the same lines green. So there is a second tool, which asks whether anybody is looking. It breaks the code in one small place, runs the tests, and expects them to complain. Each broken copy is called a mutant, and [another post](the-missing-line.md) follows them one by one. [Stryker](https://stryker-mutator.io) made fourteen from our function, such as these:

| The damage | The tests |
| --- | --- |
| `\|\|` becomes `&&` | complained |
| `!==` becomes `===` | complained |
| `!result.passed` becomes `result.passed` | complained |

They complained about all fourteen, which is a perfect score, and it is worth something: if somebody damages one of these lines tomorrow, we will hear about it. But nobody has damaged them. The function does exactly what we meant it to do, and the mistake is in what we meant, which is not something a mutant can show, because it only ever changes a line.

## A specification in words

If the trouble is in what we meant, perhaps we should write down what we mean before anybody writes code. This is the idea of spec-driven development, where the specification comes first, and a coding agent makes a plan, a list of tasks and finally the code out of it. [Spec Kit](https://github.com/github/spec-kit) is one of its tools, and [its template](https://github.com/github/spec-kit/blob/main/templates/spec-template.md) asks for scenarios and numbered requirements. In that form, our function would be something like this:

```markdown
**Acceptance Scenarios**:

1. **Given** every test passed, **When** nothing has changed, **Then** no test runs.
2. **Given** every test passed, **When** a file is edited and committed,
   **Then** the test of that file runs.

**Functional Requirements**:

- **FR-001**: System MUST run a test when its file has changed since the last run.
- **FR-002**: System MUST run a test that failed in the last run.
```

The code, the tests and the mutants couldn't tell us what the function is *for*, and this can, in words that a person who doesn't read JavaScript can argue with. And FR-001 is right. The trouble is that our function looks right beside it. "Changed since the last run" is in the sentence, and in the code there is a comparison with the commit of the last run, and you have to stop and wonder whether those are the same thing.

They are not, and the sentence can't tell you, because it is text. Nothing happens when you save it. Whether it gets questioned depends on who reads it, a colleague or an agent, and Spec Kit does have a step in which the agent looks for unclear places. We haven't given it this one, so we don't know if it would have asked. What we would like is a specification that a machine can hold against every possible history, and that is where TLA+ comes in.

## TLA+ asks what it remembers

[TLA+](https://lamport.azurewebsites.net/tla/tla.html) was made by Leslie Lamport for thinking about programs above the level of code. It looks more like mathematics than like JavaScript, but what it asks you is quite down to earth. What does your thing remember? How does it begin? What can happen next? And what must be true, whatever has happened?

For our dozen lines, one file and its one test are enough. We also don't need the text of the file, only whether it is good or broken, where broken means that the test fails on it. Here is one thing that can happen, a commit:

```text
Commit == /\ head # file
          /\ head' = file
          /\ UNCHANGED <<file, dated, failed>>
```

`file` is the text in the folder and `head` is the text in the last commit. `/\` is "and", `#` is "not equal", and `head'` with the little mark is the value of `head` *after* the step. So it reads: a commit can happen when the last commit is different from the folder, afterwards the last commit is the same as the folder, and everything else stays as it was.

The rest is written in the same way, with `\/` for "or" and `\*` in front of a comment. This is the whole description:

```text
---- MODULE Select ----
VARIABLES
  file,      \* the text in the folder now
  head,      \* the text in the last commit
  dated,     \* the text in the commit that the last run wrote down
  failed     \* did the test fail in the last run?

Init == file = "good" /\ head = "good" /\ dated = "good" /\ failed = FALSE

Selected == failed \/ file # dated

Edit   == /\ file' \in {"good", "broken"} \ {file}
          /\ UNCHANGED <<head, dated, failed>>

Commit == /\ head # file
          /\ head' = file
          /\ UNCHANGED <<file, dated, failed>>

Run    == /\ dated' = head
          /\ failed' = IF Selected THEN file = "broken" ELSE failed
          /\ UNCHANGED <<file, head>>

Next == Edit \/ Commit \/ Run

GreenMeansGood == Selected \/ file = "good"
====
```

`Edit` says that the file becomes good or broken, whichever it wasn't before. `Selected` is our `select`, with the same two reasons. `Run` is our `remember`: it writes down the last commit, and if the test was selected, it writes down how it ended. `Next` says that at any moment you may edit, commit or run, and doesn't say in which order, because we don't know what you will do.

The last line is the promise. Either the test is selected, or its file is good. In other words, when we skip a test, it would have passed.

What we have so far is still text. The difference is that a program called [TLC](https://github.com/tlaplus/tlaplus) can read it. It takes the beginning, tries every step that is possible there, then every step from each place it has reached, and after each one it checks the promise. A second little file tells it where to begin, how to go on, and what to check:

```text
INIT Init
NEXT Next
INVARIANT GreenMeansGood
CHECK_DEADLOCK FALSE
```

```bash
java -cp tla2tools.jar tlc2.TLC -config Select.cfg Select.tla
```

## Five steps

It takes less than a second.

```text
Error: Invariant GreenMeansGood is violated.
```

Below this line TLC prints how it got there, step by step, and since it tries all the short ways before the longer ones, there is no shorter one. Here is what it printed, with our names for the steps:

| Step | In the folder | In the last commit | Written down by the last run |
| --- | --- | --- | --- |
| the beginning | good | good | good |
| edit | **broken** | good | good |
| commit | broken | **broken** | good |
| fix | **good** | broken | good |
| run | good | broken | **broken** |
| undo | **broken** | broken | broken |

Look at the run. The folder is good again, just like the commit we wrote down at the beginning, so `select` chooses nothing, and it is right, because the test has already passed on this text. Then `remember` writes down where we are, which is the latest commit, and that commit is broken. From now on we believe that everything passed on that commit, but the text in it is the broken one, and no test has run on it.

Then you undo the fix. With git it can be as simple as `git restore price.js`, which throws away the edit you haven't committed. The file is now the same as in the commit we wrote down, so nothing seems to have changed, and the failing test is skipped. We took the same five steps with the JavaScript function, and it did the same.

Each step is one you may have taken today, and none of the four tests has all five, because to write such a test you would have to suspect it first.

## The wrong word was `head`

The run had looked at the folder, and we wrote down the commit. Most of the time they hold the same text, and when there is an edit that you haven't committed yet, they don't. In the description the repair is one word:

```diff
-Run    == /\ dated' = head
+Run    == /\ dated' = file
```

In JavaScript we now keep, for each test, the text that it was last checked against and how it ended:

```js
export function select(tests, memory, repo) {
  return tests.filter(
    (test) =>
      memory[test.name]?.passed !== true ||
      repo.read(test.file) !== memory[test.name].text,
  )
}

export function remember(results, repo, memory = {}) {
  const next = { ...memory }
  for (const { name, file, passed } of results) next[name] = { text: repo.read(file), passed }
  return next
}
```

The four tests pass on this function as well, and they run every line of it, just as they did with the first one. So **our tests can't tell the wrong function from the right one**, and TLC can tell their descriptions apart:

```text
Model checking completed. No error has been found.
21 states generated, 8 distinct states found, 0 states left on queue.
```

The most interesting part is the zero at the end, which says that there is nowhere left to look. To see why that matters, compare it with a loop. We could have written a loop in JavaScript that tries every order of edits, commits and runs, and in fact we did. Five steps can be put in 243 orders, 70 of them are possible, since you can't commit when there is nothing to commit, and exactly one breaks the first function. The repaired one survives all 5,741 possible orders of ten steps. For something this small, such a loop is a perfectly good tool, and we sent one through a real library in [The chair that doesn't exist](one-more-step.md).

What the loop can't say is anything about the eleventh step. TLC can, because it doesn't count orders, it collects *states*, which are the different things that our four variables can hold together. There are only eight that can be reached, and from each of them every step leads back to one of the eight. So it doesn't matter if you make ten steps or ten thousand, because there is nowhere else to go.

## The same mistake at home

[Variance Authority](../README.md) records which code each test ran, so that the next run can leave out the tests your edit doesn't touch. It's our dozen lines with a much better memory and a more careful promise: a test may be left out when the record shows that it ran none of the code you changed. That is less than saying that it would pass, because a test can depend on things that [no record shows](../selection-safety.md#what-no-record-shows). We had [described that memory in TLA+](../selection-safety.md#some-of-the-safeguards-are-model-checked) as well, with two files, four tests, commits, branches, pulls and runs that somebody stops halfway.

While TLC walks through a description, it can also write down each history together with the right answer, which gives us test cases that nobody had to think of. We took the 643 histories in which the developer does three things and played them on the real code. In four of them it left out a test that had to run. The developer had gone back to an older text, and since that text was good, nothing was lost. If the text is broken, the same mistake [skips a test that fails](https://github.com/Variance-Authority/variance-authority/issues/3059). The broken text is committed, somebody edits the fix in, and the test runs and passes. Then the fix is committed too, and the next run is about another file, so it leaves this test out. After that, somebody undoes the fix.

The way there is longer than ours, but the reason is the same. The test had run over an edit that wasn't committed yet, and we compared it with the commit under it. The [repair](https://github.com/Variance-Authority/variance-authority/pull/3074) is the same too: a test is now compared with the text it last ran over, for every file whose text we keep.

That wasn't every file. If you edited a JSON file that your code imports, ran the tests and undid the edit, the tests that need the file were [still left out](https://github.com/Variance-Authority/variance-authority/issues/769), although the description said that they must run. That mistake needed [a repair of its own](https://github.com/Variance-Authority/variance-authority/pull/3088).

So this is how we use TLA+, and there are three parts to it.

First, TLC checks that the rule we chose keeps the promise in every history, up to a certain length.

Second, we give it rules that are wrong on purpose, such as "a commit counts as a run" or "forget what failed". There are eleven of them today, TLC has to find a history that breaks each one, and if it can't, the check fails. Together with the first part this takes about six seconds. You may recognise it, because it is mutation testing again, except that now we damage the idea and not the line. Our old mistake has become one of the eleven.

Third, since TLC has never seen our code, we play some of the histories on it and compare the answers. At first we left out the ones that run into the mistake with the JSON file, because there we already knew that the answers differ. That doesn't prove that the code does what the description says, but it does tell us so for the histories we play.

## What each one says

| | It says | It can't see |
| --- | --- | --- |
| The code | What will happen | Whether anybody wanted that |
| Tests | In these situations, the answer was right | The situation nobody wrote |
| Coverage | The tests ran these lines | Whether anybody looked at the answer |
| Mutants | If this line is damaged, a test complains | An idea that is wrong with every line in order |
| A written specification | What we want | Whether the code does it |
| A TLA+ description | The promise holds in every order of these steps | The code, and a promise nobody wrote |
| Histories played on the code | In these histories, the code agrees with the description | All the others |

It isn't a ladder on which the last one makes the first unnecessary. The four tests are still the ones that will tell us, in a fraction of a second, that somebody has turned `!==` around.

## Where it stops working

- **Nobody checks a promise that nobody wrote.** Sometimes there is time for only a part of the tests, and we have a description of how to choose that part. At first it promised that the time would be well used, and TLC agreed. But the tests of your own edit could be left out, because we had never said that they must run, so TLC had no reason to mention it. We added [that promise](https://github.com/Variance-Authority/variance-authority/pull/2864) the same day, and the old rule broke it.
- **The description isn't the code.** If both are wrong in the same way, everything agrees. The comparison can be wrong too: we once played histories against 53 rules that were wrong on purpose, and [four of the rules passed](https://github.com/Variance-Authority/variance-authority/issues/2967). The replay had seen a different answer and overlooked it. [Now it has to compare them all](https://github.com/Variance-Authority/variance-authority/pull/2977).
- **A step happens all at once.** In our description a run is one step, so nobody can edit the file in the middle of it. In real life you can save the file while the tests are running, and then `remember` writes down a text that they never saw. TLC said nothing about it until we split the run into a start and an end, and then it found it in seven steps.
- **The world has to be small.** One file and two texts gave us eight states. Each thing you add can multiply them, so in our larger description a history ends after twelve states, and there the word "every" has that limit.
- **Some code has no memory.** If the answer depends only on what you pass in, there is no order to get wrong, and a few tests, or [a rule and random inputs](the-missing-line.md), will serve you better.

## Try it

Choose something small in your code that remembers: a cache, a form that saves drafts, a button that tries again. On a piece of paper, write what it remembers, everything that can happen to it, and one sentence that must be true after every step. Don't forget the steps that nobody plans, such as closing the window in the middle.

If you want a computer to walk through it, both files above are complete. Save them as `Select.tla` and `Select.cfg`, take `tla2tools.jar` from the [TLA+ releases](https://github.com/tlaplus/tlaplus/releases), and run the command. You need Java for it. Then change `head` to `file`, run it again, and start replacing our steps with yours. [Learn TLA+](https://learntla.com) by Hillel Wayne is free and goes on from there.

And if somebody shows you a perfect coverage report, you can ask what happens after edit, commit, fix, run, undo.

## How this was run

Run on 23 December 2026, on an Apple M4 Max with macOS 27.0.1 and Node 26.13.1.

- The tests and the coverage are Node's own test runner, and the mutants are StrykerJS 10.2.0, all fourteen from `select.js`. `repo` is an object in memory with a list of commits, not git.
- TLC is the one in TLA+ [1.8.0](https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0), which calls itself 2026.12.16.022133, on OpenJDK 25.0.2, with one worker. The first description stops at the mistake, after 12 distinct states.
- For the repaired function the four tests are the same, with only the import changed, and its lines, branches and functions are all covered.
- Variance Authority: the figures for the description and for the histories we play are from the commit that [repaired the mistake](https://github.com/Variance-Authority/variance-authority/pull/3074), where TLC goes through 75,779 distinct states and playing the 146 histories takes 45 seconds. The 643 were played once, separately, when [the description was added](https://github.com/Variance-Authority/variance-authority/pull/3063). In the 146 the developer does at most two things, except for eight in which they do three. The repair was merged on 23 December 2026, and 0.41.0, the latest release on that day, doesn't have it.
- We didn't run Spec Kit. The specification above is ours, written after its template.
