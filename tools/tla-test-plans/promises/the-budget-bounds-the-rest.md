# The budget bounds the rest

An edited test file runs whatever it costs. The other tests run nearest first,
as many as the time allows, and the ones that do not fit are named.

Because: a loop that runs after every edit is used only while it is quick, and
the edit's own tests are the ones most likely to fail.

Broken when: the edited test itself is left out because it is slow. Or a test is
left out for lack of time, and nobody is told.

Decided in:
[ADR 0096](../../../docs/context/adr/0096-the-edit-loop-answers-for-one-edit.md),
[ADR 0102](../../../docs/context/adr/0102-a-doubt-on-a-local-seam-runs-only-what-evidence-reaches.md).

Rests on: [nothing is lost silently](nothing-lost-silently.md)
