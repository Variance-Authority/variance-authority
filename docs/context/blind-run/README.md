# Blind run: measure a repository's test quality

Issue #2284, part of #2265. This page says what a good answer is and how one is
scored. It was written before its author read the `variance-testing` skill, and
before any run.

## What a good answer contains

The reader asked how good the tests are. They will act on the answer, so it has
to name where a defect would get past the suite, and show it.

1. **The ground covered.** Each package (or, in a single-package project, each
   top-level source area) and each test layer it has: unit, integration,
   component, browser, visual. A package or a layer that was not judged is
   listed as not judged, with the reason.
2. **How the places were chosen.** From a measurement over the whole project,
   not from names that looked interesting. A sample is called a sample.
3. **Weak tests by name.** The test file and case, the behaviour it runs, and
   what it fails to notice.
4. **Evidence for each.** Either a break that survived (file, line, the text
   before and after, and the tests that ran and passed), or a class of input no
   case handed, with the line of code that treats that class differently.
5. **The other layers.** Before a weak place is called a gap, whether another
   layer's case holds it.
6. **What is strong**, on the same evidence, so the reader can tell a good
   package from an unmeasured one.
7. **What to do first.**

Coverage alone is not an answer: it says what ran, not what would be noticed.
Neither is a list of smells read from the test source, without a break or a
missing input behind it.

The protocol is in [protocol.md](protocol.md), the runs before the skill changed
in [baseline.md](baseline.md), and the runs after it in [after.md](after.md).
