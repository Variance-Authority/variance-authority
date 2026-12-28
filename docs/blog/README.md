# Blog

Engineering posts take small puzzles from everyday programming apart to see how it works inside. Each begins with something you may know, such as a slow test, a misspelled word or a bug that passed review, and then goes through the mechanism behind it one step at a time, shows where that mechanism stops working, and leaves you something to try in your own code. You can read these posts in any order, and each one uses a different project, so you meet Django, Rich, Hono, Immer and others on the way.

You don't need any particular tool to read the posts or to try what they suggest. They are written by the people who build [Variance Authority](../README.md), which records what each test runs, and where a post used it, the last section says so.

## It's Friday

An outside view of what is cooking in Variance development: the changes, the questions behind them, and links to the work. The archive is reconstructed from the public record; the two most recent editions adapt reviews written before the Friday series began.

| The edition | What it follows |
| --- | --- |
| [It's Friday #14: evidence in motion](its-friday-evidence-in-motion.md) | An index that follows edits and test selection between commits, reviewed 28 December 2026 |
| [It's Friday #13: evidence and decisions](its-friday-evidence-and-decisions.md) | Models, test budgets and performance growth, reviewed 21 December 2026 |
| [It's Friday #12: States are not journeys](its-friday-2026-12-11.md) | A retrospective on the week ending 2026-12-11 |
| [It's Friday #11: Which test should exist?](its-friday-2026-12-04.md) | A retrospective on the week ending 2026-12-04 |
| [It's Friday #10: A record you can open](its-friday-2026-11-27.md) | A retrospective on the week ending 2026-11-27 |
| [It's Friday #9: Beyond JavaScript](its-friday-2026-11-20.md) | A retrospective on the week ending 2026-11-20 |
| [It's Friday #8: A queue that remembers](its-friday-2026-11-13.md) | A retrospective on the week ending 2026-11-13 |
| [It's Friday #7: Evidence has a date](its-friday-2026-11-06.md) | A retrospective on the week ending 2026-11-06 |
| [It's Friday #6: When a test fails sometimes](its-friday-2026-10-30.md) | A retrospective on the week ending 2026-10-30 |
| [It's Friday #5: The values a test meets](its-friday-2026-10-23.md) | A retrospective on the week ending 2026-10-23 |
| [It's Friday #4: Questions that can be combined](its-friday-2026-10-16.md) | A retrospective on the week ending 2026-10-16 |
| [It's Friday #3: What a test loads](its-friday-2026-10-09.md) | A retrospective on the week ending 2026-10-09 |
| [It's Friday #2: A record remembers its cases](its-friday-2026-10-02.md) | A retrospective on the week ending 2026-10-02 |
| [It's Friday #1: Evidence at the line](its-friday-2026-09-25.md) | A retrospective on the week ending 2026-09-25 |

## The posts

| The post | What it explains |
| --- | --- |
| [Misspelled since the 1990s](one-wrong-letter.md) | How a search finds a name that is spelled differently, by cutting words into pieces of three letters |
| [Everybody loads it, hardly anybody calls it](loaded-or-ran.md) | Which tests should run after you change one function: following imports, and putting a counter in every function |
| [Somewhat arbitrarily, eight](how-far-to-test.md) | How far from your edit it is worth testing, by counting steps and breaking one line at a time |
| [One comment, three different answers](what-counts-as-a-change.md) | Whether the code changed when you edited a comment, and what Python sees: letters, words, a tree, a program |
| [Full marks for a broken function](the-missing-line.md) | How a bug survives when every line is tested: inputs that nobody chose, and rules that any answer must obey |
| [The chair that doesn't exist](one-more-step.md) | Where a bug hides when the tests visit every branch: the order of steps, and random walks |
| [The corner says Saved](the-corner-says-saved.md) | How a form that saves itself can lose your last sentence when the server is slow: the same form in plain code, XState and faste, and then all three in TLA+ |
| [Two detectives and a method called `match`](who-calls-this.md) | How a tool knows which of many methods with one name you meant: following types, and guessing by names |
| [The map was right this morning](did-the-map-change.md) | What a map of your code says after an edit: why the old answer comes back, and how links go wrong in files you didn't touch |
| [The test that left ten seconds early](passes-without-the-code.md) | Why a test passes with the code deleted: it stops looking too early |
| [The second loop is not in your test](slower-than-it-grows.md) | Why a test slows down faster than its data grows: counting work at several sizes, in three libraries and a small shop |

Each engineering post says when its example was run and on which versions. A number in a post explains what happened on one project.
