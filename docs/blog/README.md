# Blog

Small puzzles from everyday programming, each taken apart to see how it works inside. Every post starts with something that looks wrong, goes through the mechanism one step at a time, and ends with where that mechanism fails and something to try in your own code.

We build [Variance Authority](../README.md), which records what each test runs, and we meet these puzzles there. You don't need it to read the posts or to try what they suggest. To open a mechanism we run the tools that use it, ours among them, and say what each one did, including the times when ours did worse.

| The puzzle | What is inside |
| --- | --- |
| [How can a search find a word you spelled wrong?](one-wrong-letter.md) | Pieces of three letters, and a list that can only say no |
| [Why does one edit run 145 test files?](loaded-or-ran.md) | Imports, and a counter in every function |
| [You edited a comment. Did the code change?](what-counts-as-a-change.md) | Fingerprints of text, and of what the text means |
| [How can every line be tested, and the bug still be there?](the-missing-line.md) | Breaking code on purpose, and inputs that nobody chose |
| [The tests visit every branch. Where can a bug hide?](one-more-step.md) | The order of steps, and random walks |
| [How does a tool know which `ring` you meant?](who-calls-this.md) | Following types, and guessing by names |
| [Why does this test pass with the code deleted?](passes-without-the-code.md) | The gap at an `await`, in slow motion |

Every post says when it was run, on which version, and what we did not check. A number in a post explains what happened on one project. It does not rank tools.

For a feature-by-feature view, read the [comparison page](../comparison.md).
