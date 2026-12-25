# Entering is not checking

That a test ran some code says only that it was there. That it protects the code
is said only after the code was broken and the test failed.

Because: a test can run a line and never look at the result.

Broken when: a test is said to protect a function because it calls it, and the
function can be broken with every test still green.

Decided in:
[ADR 0081](../../../docs/context/adr/0081-a-coverage-ratio-is-reported-never-read.md),
[spec 0100](../../../docs/specs/0100-a-case-ends-where-it-decides.md).

Rests on: [evidence belongs to the text it was made from](evidence-belongs-to-its-text.md)
