# CodeScene hotspots: which file to refactor, and what to check first

CodeScene ranks the files of a codebase by how much people work on them, and the
top of that list is where better code would help most. Suppose the first row is
`src/checkout/discount.ts`, with many commits and low health, and you want to
split its largest function. This page explains how that file becomes a hotspot,
what the ranking leaves open, and what to check before you change it.

Written in December 2026 from public sources. CodeScene and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Why `discount.ts` is the first row

The many commits are what make it a
[hotspot](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html):
a module where most of the development activity happens, taken from your Git
history. Activity alone is not a problem, so CodeScene joins it with Code
Health, its measure of how difficult the code is to maintain. `discount.ts` is
changed often and is unhealthy, which puts it in the one cell that asks for work
first:

| | Changed often | Rarely changed |
| --- | --- | --- |
| **Healthy** | Leave it | Leave it |
| **Unhealthy** | Improve this first | Low priority |

The cell to its right is the useful idea. A file there can be just as unpleasant
and still not deserve your time, because nobody has to work in it. A hotspot is
about attention, not quality, and attention changes: when your team starts on
another part of the product, the list changes too, so look at it again before
you plan.

## If you break the function, which test fails?

The ranking has told you where to work. Before you split the function, you need
to know something that Git history does not contain: if you break it, which test
fails? A coverage percentage gives only a weak answer, because a line in
`discount.ts` can count as covered only because a test for the page header
loaded the file.

A stronger answer has to name the tests. Variance Authority records, for each
test case, which code it ran, so you can ask about the function you want to
split, here called `applyDiscount`:

```bash
npm exec -- variance covering --file src/checkout/discount.ts --function applyDiscount
```

The answer names the cases that ran the function and the parts of it that no
case ran, and those two lists give you an order of work:

1. Write tests for the parts with no case, while the code still behaves as it
   does now.
2. Open the nearest cases for the other parts and read what they check, because
   a case that ran a line [does not prove it checks the
   result](../agent-code-review.md#what-none-of-it-decides).
3. Refactor in small steps, and run only those cases after each step.

If step 1 is long, that is worth knowing before you promise a date.

## What the record needs, and what it leaves to CodeScene

Those names come from [running your suite with a
recorder](../test-level-coverage.md), so you need a supported test runner and a
run that is recent. The record also has no history in it. It does not show that
`discount.ts` changes often, that two files always change together, or who knows
the code, and it never suggests what to refactor.

## Start with CodeScene, or without a second tool

That is why hotspots come first if you do not know where to begin in a large
codebase: a record of tests does not rank your problems. And if the file at the
top of the list already has clear tests beside it, you can begin at once,
without a second tool.

Ask for recorded tests when the hotspot is old, when its tests are spread over
many folders, or when nobody who wrote them is still on the team. For a
`discount.ts` like that, the first row of the list tells you where to work, and
the record for `applyDiscount` tells you what to do there first: write the
missing tests, or start to split the function.
