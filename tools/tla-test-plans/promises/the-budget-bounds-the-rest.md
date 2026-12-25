# The budget bounds the rest

An edited test file runs whatever it costs. The other tests run nearest first,
as many as the time allows, and the ones that do not fit are named.

Because: a loop that runs after every edit is used only while it is quick, and
the edit's own tests are the ones most likely to fail.

Broken when: the edited test itself is left out because it is slow. Or a test is
left out for lack of time, and nobody is told.

Decided in:
[ADR 0102](../../../docs/context/adr/0102-a-doubt-on-a-local-seam-runs-only-what-evidence-reaches.md),
for one case: a file that a test declares has changed, so the edited test files
run and the rest is left for CI. Nowhere yet for any other edit, for "nearest
first", or for naming the ones that do not fit.

Rests on: [nothing is lost silently](nothing-lost-silently.md)
