# Make a region's effect observable

A test can pin or turn red only what it can read, and its story shows only what
each function was handed and what the code printed. When a region's effect
reaches neither, because it writes a module variable, reads the clock or a
random source, or fires a request nobody returns, no test can check it, and
another test that enters the region cannot see it either. The move is a seam in
the code, made as a `refactor` under green tests, before the pin or the red
test.

Choose the least invasive seam that shows the effect:

| The region | Seam | How the record then reads it |
|---|---|---|
| reads the clock, a random source or a fetch it reaches directly | Take it as a function argument, defaulted to today's source | The story shows the value the function was handed, and a test passes its own |
| has a side effect, such as writing a module variable or a cache | Return the value it wrote, or what it decided | The test asserts on the returned value; the story does not show returns, so the test is what reads it |
| decides from a value only its inside sees, such as a flag or a config read | Wrap the read in `varianceBreadcrumb(dimension, key, value)` from `@variance-authority/event`, which returns the value unchanged | `covering` prints `read dimension:key=value` on each case that ran it, and `--read` keeps cases by it: [case preconditions](../../variance-authority/references/case-preconditions.md) |
| changes what a page shows | Read it through Eyes in a component test: the queries the test makes and the events it drives | The test's story carries `eyes` entries, and its assertions read the page: [story](../../variance-authority/references/story.md) |

A seam changes no behaviour. Its gate: every existing test ends as it did,
enters what it entered outside the seam, and the region's effect now shows to a
test or its story. Then the region goes back to the process as a `pin` or a
`red` row.

A seam is not a test. A `console.log` added to read one run is a probe, removed
before you fix anything, as the skill's "See a value the story does not show"
says; a seam stays, because a test now reads through it.
