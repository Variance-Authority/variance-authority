# Blog

Small puzzles from everyday programming, each taken apart to see how it works inside. Every post starts with one question, goes through the mechanism one step at a time, shows where that mechanism stops working, and gives you something to try in your own code. They can be read in any order. The first is about search. The next three are about which tests to run after an edit, the five after them about what a test or a tool can fail to see, and the last about a test that gets slow. Each one uses a different project, so you meet Django, Rich, Hono, Immer and others on the way.

We build [Variance Authority](../README.md), which records what each test runs, and we meet these puzzles there. You don't need it to read the posts or to try what they suggest. To open a mechanism we run the tools that use it, ours among them, and say what each one did, including the times when ours did worse.

| The puzzle | What is inside |
| --- | --- |
| [How can a search find a name that is spelled differently?](one-wrong-letter.md) | Words cut into pieces of three letters |
| [You changed one function. Which tests should run?](loaded-or-ran.md) | Imports, and a counter in every function |
| [How far from your edit should you test?](how-far-to-test.md) | Counting steps, and breaking one line at a time |
| [You edited a comment. Did the code change?](what-counts-as-a-change.md) | What Python sees: letters, words, a tree, a program |
| [How can every line be tested, and the bug still be there?](the-missing-line.md) | Inputs that nobody chose, and rules that any answer must obey |
| [The tests visit every branch. Where can a bug hide?](one-more-step.md) | The order of steps, and random walks |
| [How does a tool know which `ring` you meant?](who-calls-this.md) | Following types, and guessing by names |
| [Your code changed five minutes ago. Did the map?](did-the-map-change.md) | Google's SpannerCG and our Variance after the same edit, and links that go out of date |
| [Why does this test pass with the code deleted?](passes-without-the-code.md) | A test that stops looking too early |
| [Why does a test get slower faster than it grows?](slower-than-it-grows.md) | Counting work at several sizes, and a square found in our own code |

Every post says when it was run and on which versions. A number in a post explains what happened on one project.
