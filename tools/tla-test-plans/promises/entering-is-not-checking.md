# Entering is not checking

That a test ran some code says only that it was there. That it protects the code
is said only after the code was broken and the test failed.

Because: a test can run a line and never look at the result.

Broken when: a test is said to protect a function because it calls it, and the
function can be broken with every test still green.

Decided in: nowhere yet. The model holds it, and no decision or spec states it.

Rests on: [evidence belongs to the text it was made from](evidence-belongs-to-its-text.md)
