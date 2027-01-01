# Blog

Follow Variance development in It's Friday or read standalone lessons about problems engineers encounter in their own code.

## It's Friday

An outside view of [Variance Authority](../README.md) development, with links to the changes and questions behind them. The archive follows the public record. The dates mark the periods the editions cover.

| The edition | What it follows |
| --- | --- |
| [It's Friday #15: Before the decision](its-friday-2027-01-01.md) | Trial test selection, visual attribution and approval, 29–31 December 2026 |
| [It's Friday #14: Evidence in motion](its-friday-2026-12-28.md) | An index that follows edits and test selection between commits, 22–28 December 2026 |
| [It's Friday #13: Evidence and decisions](its-friday-2026-12-21.md) | Models, test budgets and performance growth, 12–21 December 2026 |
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

## Engineering posts

Each lesson begins with a slow test, a misspelled word, a bug that passed review or another problem you may know. It explains how the mechanism behind it works, where it stops working, and what you can try in your own code. Read the lessons in any order. They use different projects, including Django, Rich, Hono and Immer.

The people who build Variance write these lessons. You can read and try them without installing Variance. When a lesson uses it to gather evidence, the final section explains how.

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
