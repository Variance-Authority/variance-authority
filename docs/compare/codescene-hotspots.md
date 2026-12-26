# CodeScene hotspots: which file to refactor, and what to check first

CodeScene ranks the files of a codebase by how much people work on them. The top
of that list is where better code would help most. This page explains how a
hotspot is chosen, what the ranking leaves open, and what to check before you
change the file it names.

Written in December 2026 from public sources. CodeScene and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## A hotspot is about attention, not quality

A [hotspot](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html)
is a module where most of the development activity happens, taken from your Git
history. Activity alone is not a problem. CodeScene joins it with Code Health,
its measure of how difficult the code is to maintain:

| | Changed often | Rarely changed |
| --- | --- | --- |
| **Healthy** | Leave it | Leave it |
| **Unhealthy** | Improve this first | Low priority |

The bottom right cell is the useful idea. A file can be unpleasant and still not
deserve your time, because nobody has to work in it. The list also changes when
your team starts on another part of the product, so look at it again before you
plan.

## The question that comes next

Suppose the first row is `src/checkout/discount.ts`: many commits, low health.
You want to split its largest function. Now you need to know something that Git
history does not contain: if you break it, which test fails?

A coverage percentage gives a weak answer. A line can count as covered because a
test for the page header loaded the file.

Variance Authority records, for each test case, which code it
ran. You ask for the file you want to change:

```bash
npm exec -- variance covering --file src/checkout/discount.ts --function applyDiscount
```

The answer names the cases that ran the function and the parts of it that no
case ran. This gives you an order of work:

1. Write tests for the parts with no case, while the code still behaves as it
   does now.
2. Open the nearest cases for the other parts and read what they check. That a
   case ran a line [does not prove it checks the
   result](../agent-code-review.md#what-none-of-it-decides).
3. Refactor in small steps, and run only those cases after each step.

If step 1 is long, that is worth knowing before you promise a date.

## What this needs from your project

The record comes from [running your suite with a
recorder](../test-level-coverage.md), so it needs a supported test runner and a
run that is recent. It has no history in it: it cannot show that a file changes
often, that two files always change together, or who knows the code. It never
suggests what to refactor.

## Start with CodeScene, or without a second tool

If you do not know where to begin in a large codebase, start with hotspots. A
record of tests cannot rank your problems. If the file at the top of the list
already has clear tests beside it, you can begin at once.

Ask for recorded tests when the hotspot is old, when its tests are spread over
many folders, or when nobody who wrote them is still on the team.
