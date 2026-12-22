---
"@variance-authority/cli": patch
"@variance-authority/sense": minor
---

When an edit changes a callback and writes another of the same name beside it,
the diff may not say which of the two is the old one. `covering --against`,
`covering --cases last`, `coverage --against` and `grow` no longer pick the
nearest. `covering` names the base region as one it cannot compare, instead of
calling it lost. `coverage` counts it apart from the regions added, removed or no
longer run, and the parts still add up. `grow` credits the older case to neither
callback and names the region that case ran.

`caseMotion` returns these regions as `unplaced`, `SuiteChange` counts them as
`unplaced`, and `GrowArea` lists them as `unsettled`. A `GrowRegion` that an
older case may have run names the suites in its own `unsettled`.

`covering --format refs` numbers a case that only a region it cannot compare or
has not measured names, where it printed `undefined`.
