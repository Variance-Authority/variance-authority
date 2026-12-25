# A run speaks only for what it reached

A run changes what is known about the tests it reached. About every other test,
what was known before still stands.

Because: a run is often only part of a suite: a filter, a crash, a shard, or a
choice of tests stops it before the rest.

Broken when: a filter runs one test of a file, the record takes it for the whole
file, and the tests it never reached look as if they enter nothing.

Decided in:
[ADR 0083](../../../docs/context/adr/0083-a-hole-is-found-by-reconciling-the-inventory-with-the-record.md),
[ADR 0101](../../../docs/context/adr/0101-the-queue-publishes-a-partial-record.md),
[spec 0090](../../../docs/specs/0090-coverage-is-layered.md).
