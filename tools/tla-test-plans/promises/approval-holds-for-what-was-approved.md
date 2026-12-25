# An approval holds for what was approved

An approved image stays the baseline for the story and the renderer it was
approved for, after its build is cleaned up too. It approves nothing else.

Because: a person looked at one image. Nobody can stand by an image that nobody
looked at.

Broken when: approving one story makes a baseline for another. Or the cleanup of
an old build deletes an image that was approved.

Decided in:
[ADR 0021](../../../docs/context/adr/0021-approval-promotes-an-image-that-already-exists.md),
[ADR 0090](../../../docs/context/adr/0090-a-moved-identity-is-a-cause-not-a-verdict.md).
