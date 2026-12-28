# It's Friday #5: The values a test meets

A test can say it enabled a flag without the code under test ever reading that flag. That sounds obvious, but it makes two kinds of evidence easy to confuse: what a test arranged and what execution actually encountered. The distinction became a development theme this week.

*Retrospective edition. Development through 2026-10-23; written later from the linked public record.*

## Set is not read

Imagine a test that configures `discounts=on`, then calls a checkout path that never consults the setting. A [case precondition](../case-preconditions.md) can record the arrangement. It cannot alone establish that the flag affected the result.

```text
test declares a value → code may read it → a path executes
       setup                observation       outcome
```

[PR #508](https://github.com/Variance-Authority/variance-authority/pull/508) lets the code under test report a value it reads by calling `varianceBreadcrumb`. The recorder places that observation beside what the test declared. The PR states that the initial recording supported Vitest, Jest and Rstest in Node, with Playwright and the page carrier not yet recording those reads. That scope is part of the story: an absent reading outside the supported path should not be treated as a measured absence.

## A story has arguments as well as steps

[PR #476](https://github.com/Variance-Authority/variance-authority/pull/476) adds parameter bindings to recorded function steps in a test story. A sequence of calls can tell a reader where execution went. Seeing what a function was handed can help explain why two similar runs went different ways.

Arguments, declared preconditions and recorded reads answer related questions, but they are not interchangeable. A value handed to a function may never be consulted; a value read later may have come from somewhere else. Correlation within a case can guide an investigation, while the actual call sequence and observations still need to support the conclusion.

## What this might make possible

A reader investigating a failing feature-flag test could compare what the test arranged, which instrumented reads were recorded, and the path that followed. That is a promising composition of these changes, not a guarantee that every flag or argument is captured automatically. The useful discipline is to keep each source labelled: what the test said, what the code reported reading, and what remains unknown.
