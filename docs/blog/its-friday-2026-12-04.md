# It's Friday #11: Which test should exist?

Test selection asks which existing tests should run after an edit. A harder question comes earlier: which test is missing in the first place? This week's work gives an agent more evidence for that decision—and a way to check whether its proposed test actually addressed the region it named.

*Retrospective edition. Development through 2026-12-04; written later from the linked public record.*

## From a changed area to a candidate gap

[PR #2069](https://github.com/Variance-Authority/variance-authority/pull/2069) introduces a `grow` reading over an area. Its description distinguishes regions reached by own-package tests, regions it calls unguarded and regions whose status is unknown, then suggests a kind of next move. That is a starting point for investigation, not a claim that line execution alone proves the behaviour is well tested.

```text
area of code → existing case evidence → candidate gap → proposed test
```

An unknown and an empty result need different treatment. If a recording cannot answer for an area, a command should not turn that absence into certainty that no test reaches it.

## Check the claim after the test is written

[PR #2078](https://github.com/Variance-Authority/variance-authority/pull/2078) adds a `grow --closes` reading that checks a named test against the region it claims to close. The command reads recorded results and reports acceptance or a reason for rejection; the PR says it runs no tests itself. A developer still needs to make the relevant run before a record can show what happened.

This closes an important feedback loop. An agent can propose a test, but the proposal and a passing run do not automatically establish that it ran the intended region. The reading makes that claim inspectable.

## Someone else may already be there

[PR #1998](https://github.com/Variance-Authority/variance-authority/pull/1998) adds a way to ask about concurrent work against named files and lines before editing them. It addresses a different risk with the same shape: making a plan from an incomplete view. An empty local diff should not be read as proof that no other branch overlaps the work.

The emerging workflow could be: identify the candidate gap, check for overlapping work, write and run a test, then inspect whether the intended evidence appeared. Each step answers a narrower question. None makes the others unnecessary.
