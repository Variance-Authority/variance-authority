# An approval holds for what was approved

An approved image stays the baseline for the story and the renderer it was
approved for, after its build is cleaned up too. It approves nothing else.

Because: one image was signed off, and a change to any other must not slip by
unnoticed. Who signs off is not ours to decide: a person, CI or an agent.

Broken when: approving one story marks another as approved. Or the cleanup of an
old build deletes an image that was approved.

Decided in:
[ADR 0021](../../../docs/context/adr/0021-approval-promotes-an-image-that-already-exists.md).
