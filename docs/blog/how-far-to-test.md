# How far from your edit should you test?

You change one function. Its own tests should run, that's clear. The tests of the code that calls it should run too. And the tests of the code that calls *that*? Go on for a few steps, and you are running everything again.

So many tools let you draw a line. Run the tests up to three steps away. Or five, or eight, or ten. People who build such tools have written down which number they chose, and it's charming how little they claim for it. One of them says that he picked eight "somewhat arbitrarily".

Is there a right number? We took a program, broke it in 1,000 places, one at a time, and measured how far away the tests were that noticed.

## What is a distance?

Start at a test, and follow its imports.

```text
test_table.py  →  table.py  →  text.py  →  style.py  →  color.py
                     1           2            3            4
```

`table.py` is one step from this test, because the test imports it. `text.py` is two steps away, and `color.py` is four. If there are several ways to get there, count the shortest one. That number is the distance between a test and a file.

You can do the same with bigger things. In a build tool the steps go from package to package, and in some others from function to function. A distance of 3 means something else in each of them, and we will come back to that.

Here is the idea behind drawing a line. A mistake in `color.py` can reach the test of the table only through everything between them. `text.py` must use the wrong colour. The table must use that part of the text. And the test must look at exactly that. At every step the mistake has a chance to get lost. It is like a message that people whisper to each other along a row: the further away you sit, the less likely you are to hear what was said at the beginning.

It is a nice picture. Is it true?

## Breaking a program in 1,000 places

We needed a program with many layers and quick tests. [Rich](https://github.com/Textualize/rich) prints beautiful text in a terminal: colours, tables, progress bars. It is written in Python and has 63 test files, and all of them together need about four seconds. Colours are at the bottom, styles are made of colours, text has styles, tables are full of text.

Then we did this, 1,000 times:

1. Choose a place in the code at random, and make one small mistake. Turn `<` into `<=`, plus into minus, a condition into its opposite, or return nothing at all.
2. Run *all* the tests, near and far, and write down which test files failed.
3. Repair the place, and go to the next.

This gives two things to compare. The distance, which we know from the imports before anything runs. And the truth: who noticed.

## The message gets quieter

For every broken place, we took all the test files connected to it, and sorted them by distance. How many of them had run the broken line? And how many failed?

| Distance | Ran the broken line | Failed |
| --- | --- | --- |
| 1 | 40.4% | 25.4% |
| 2 | 15.3% | 10.7% |
| 3 | 6.2% | 4.1% |
| 4 | 1.9% | 0.7% |
| 5 | 0.1% | 0.1% |
| 6 to 10 | none | none |

So the picture is true here. A test that imports the file directly notices a mistake in one case of four. At the next step it's less than half as many, and at each step after that, again far fewer. After five steps there was silence. More than 2,200 times we asked a test that was six or more steps away, and not one of them failed.

Look at the middle column too, because it tells you *why*. Do far tests look less carefully? No. If a test file did run the broken line, it failed about six times in ten, at distance 1, at distance 2, and at distance 3. The message is lost because most far tests don't run that line at all. They are connected to the file, and they have no business with that part of it. [Another post](loaded-or-ran.md) is about exactly this difference.

## Where would you draw the line?

Now turn the question around. You don't want to know whether one test notices. You want to know whether *anybody* does. Suppose you run only the tests up to some distance. How many of the mistakes would you still catch?

| Run tests up to distance | Mistakes caught | Test files to run, of 63 |
| --- | --- | --- |
| 1 | 95.3% | 9.6 |
| 2 | 99.8% | 29.7 |
| 3 | 100% | 37.5 |
| 4 | 100% | 40.8 |
| no limit | 100% | 44.3 |

(We count only mistakes that some test noticed. About one in ten was noticed by nobody, near or far.)

With distance 1 you run a seventh of the files and catch nearly everything. With distance 2 you miss two mistakes of 892, and you already run half of the suite. With distance 3 you catch the last two. After that you only pay.

So for Rich, the number is 2, or 3 if you are careful. Should you write it into your own settings?

Please don't. Look at what others found.

## Three other answers

**Google: about ten.** In 2017 some engineers there [published a study](https://research.google/pubs/taming-google-scale-continuous-testing/) of their own system, in which every change was followed by a great number of tests. They looked at real changes and real failures, over a distance they call MinDist. It went up to 43. Tests that were more than ten steps away, they wrote, hardly ever broke. And those far tests were about two fifths of the work.

**Mill: eight.** [Mill](https://mill-build.org) is a build tool for Java, Scala and Kotlin. Its author [described](https://mill-build.org/blog/3-selective-testing.html) a large project in which he limited the depth, and he is the one with "somewhat arbitrarily". His advice is worth more than the number: no limit is right, so use one for the quick check before a change is accepted, and run everything afterwards. When something slips through, you find out an hour later and not never.

**codegraph: five.** [codegraph](https://github.com/colbymchenry/codegraph) has a command that lists the tests affected by a change, and it goes five steps unless you say otherwise.

Two, five, eight, ten. Which of them is right?

## A step isn't a length

You can't compare them, because they don't measure the same thing. Nobody has a ruler here. A "step" is an arrow in a drawing, and everybody draws differently.

At Google and in Mill, an arrow goes from one package or *target* to the next, and a target can be a single class or hundreds of files. In Rich an arrow goes from file to file. In codegraph it also goes from file to file, but there it isn't an import: an arrow means that something in one file calls, uses or extends something in the other.

And it depends on how the code is cut. Take one long file and divide it into three, so that the first imports the second and the second imports the third. The program is the same, the tests are the same, and the code that landed in the third file is now two steps further from every test above it. Put a barrel in front, one file that passes on everything else, and everything behind it is suddenly two steps from everybody. Rich has such a centre, a file called `console.py`. It imports most of the others, and many tests import it. That is a large part of the reason why, in our table, half of the suite is already within two steps.

**The idea travels from project to project. The number doesn't.** Both here and at Google, near tests noticed most, and somewhere it ended. Where it ends for you, you have to measure.

## Order instead of a line

There is a kinder way to use a distance. A line is a hard thing: distance 2 runs, and distance 3 doesn't, for ever. But if you run everything anyway, and only need to decide what goes *first*, you can't lose anything.

Sort the tests by distance, the nearest first, and start. When several are equally near, take them in any order; we drew lots. We counted how soon somebody would have complained:

| Test files run, nearest first | Mistakes already caught |
| --- | --- |
| 1 | 59% |
| 3 | 77% |
| 10 | 90% |
| 20 | 95% |

After the first test file, six mistakes of ten are found. That is more than the 25.4% in the first table, and it isn't a contradiction. A central file has dozens of test files at distance 1, and most of them don't care about any one line in it. They pull the average down. A small file often has only one or two, and those are *its* tests. If you are waiting for the result, this is the number that you feel. Let the others run while you look at the first failure. You still get the complete answer at the end, and you get the useful part at the beginning.

It also suggests a simple plan with two steps. While you type: the nearest tests, in seconds. Before or after the change goes in: everything. Then the line isn't a decision about what is tested. It is only a decision about when.

Our own tool, [Variance Authority](../README.md), [can count these steps](../distance.md), and in our repository we use them in this way. On the server, the tests that a change selects run in two parts: first those up to two imports away, and then all the others. The line divides the work, and nothing falls behind it. While we edit, we don't use a distance at all, but a time limit of a few seconds. And the two? We picked it much as others picked their eight. The measurement in this post is the first time we looked at what such a number does, and it was on somebody else's code.

## Where it stops working

**Distance knows only what is drawn.** If a test starts your program as a command, or the code finds a file by its name while it runs, there is no arrow between them. The distance isn't large then. It doesn't exist, and a tool that goes by distance won't even list this test.

[PIT](https://pitest.org), which breaks Java programs on purpose as we did here, once had an option for the greatest distance. Its documentation warned about interfaces: a test that knows only the interface has no arrow to the class that does the work. Later, [the option was removed](https://pitest.org/quickstart/maven/) by its authors.

**An edit isn't always a small mistake.** We changed one sign at a time. Real edits change several files, and the most expensive failures are sometimes strange ones that come from far away. Google measured real changes. We did not.

**Distance treats all neighbours alike.** In a central file like `console.py`, 40 tests can be at distance 1 or 2. Are they all equally useful? A record of what each test ran knows more. In our experiment, 44.3 test files were connected to the broken place on average, and 7.5 had run it.

**But even that record missed something here.** In about one failure of ten, the test file that failed had *not* run the broken line. At first we thought that our measurement was broken. Then we saw where these places were: in functions that remember their answers. Rich works out what "bold red" means only once, and keeps it. The first test that asks runs the code. All later tests get the kept answer, and if it is wrong, they fail too, without ever running the line. (In the first table they are among those that failed, and not among those that ran.) They were still found by distance, because the import is there.

So each way of choosing has its own blind spot, and they aren't in the same place.

## Try it

You can measure your own curve in an afternoon, without any special tool. Look through the history of your CI server for the last twenty or thirty times that a test failed because of a real mistake. It must be a server that runs all the tests, or you will only find what your present line lets through. For each, write down the file where the mistake was, and the nearest test that failed. Count the imports between them.

If nearly all are at 1 and 2, you have a good first set of tests, and you can run it on every save. If there are many at 6 and 7, look at them one by one. A mistake that is noticed only from far away is a place near which a test is missing.

That is perhaps the best use of this number. It tells you less about which tests to skip than about where the next one should go.

## How this was run

Run on 16 December 2026, on Rich at `7d14833`, with Python 3.15.2.

- Imports are counted in the whole file, also those inside functions, and without those that are only there for a type checker. The shortest way counts.
- The places were chosen at random among the lines inside functions that at least one test runs. There were 2,772 possible mistakes. Eleven of the mistakes made the tests run for ever, and are left out. Of the other 989, somebody noticed 892.
- "Failed" and "ran" are for whole test files, and every test file runs in the same process as the others, in the same order, as it does normally in this project.
- The numbers for Google are from the paper. The limit of ten was calculated afterwards from old results, and it is a statement about their code. The limit of eight is from the article about Mill, and Mill's documentation of today doesn't mention such an option. We didn't run either. We read about PIT's option in its documentation, and codegraph's default comes from its own help text, in version 1.6.7.
