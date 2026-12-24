# Blog

Small puzzles from everyday programming, each taken apart to see how it works inside. Every post begins with something you may know, such as a slow test, a misspelled word or a bug that passed review, and then goes through the mechanism behind it one step at a time, shows where that mechanism stops working, and leaves you something to try in your own code. You can read them in any order, and each one uses a different project, so you meet Django, Rich, Hono, Immer and others on the way.

We build [Variance Authority](../README.md), which records what each test runs, and we meet these puzzles there. You don't need it to read the posts or to try what they suggest. To open a mechanism we run the tools that use it, ours among them, and say what each one did, including the times when ours did worse.

## The posts

| The post | What it explains |
| --- | --- |
| [Misspelled since the 1990s](one-wrong-letter.md) | How a search finds a name that is spelled differently, by cutting words into pieces of three letters |
| [Everybody loads it, hardly anybody calls it](loaded-or-ran.md) | Which tests should run after you change one function: following imports, and putting a counter in every function |
| [Somewhat arbitrarily, eight](how-far-to-test.md) | How far from your edit it is worth testing, by counting steps and breaking one line at a time |
| [One comment, three different answers](what-counts-as-a-change.md) | Whether the code changed when you edited a comment, and what Python sees: letters, words, a tree, a program |
| [Full marks for a broken function](the-missing-line.md) | How a bug survives when every line is tested: inputs that nobody chose, and rules that any answer must obey |
| [The chair that doesn't exist](one-more-step.md) | Where a bug hides when the tests visit every branch: the order of steps, and random walks |
| [The corner says Saved](the-corner-says-saved.md) | How a form that saves itself can lose your last sentence with every test green, and what coverage, mutants, a written specification and TLA+ each say about it |
| [Two detectives and a method called `match`](who-calls-this.md) | How a tool knows which of many methods with one name you meant: following types, and guessing by names |
| [The map was right this morning](did-the-map-change.md) | What a map of your code says after an edit: Google's SpannerCG and our Variance, and links that go out of date |
| [The test that left ten seconds early](passes-without-the-code.md) | Why a test passes with the code deleted: it stops looking too early |
| [The second loop is not in your test](slower-than-it-grows.md) | Why a test slows down faster than its data grows: counting work at several sizes, and a square found in our own code |

Every post says when it was run and on which versions. A number in a post explains what happened on one project.
