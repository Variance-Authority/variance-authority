# Skip only on evidence

A test is skipped only when something that was recorded or read shows that the
change does not concern it. What a program that the test started may load, where
selection cannot read it, is named and does not stop the skip.

Because: [a wrong skip looks exactly like a pass](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md).

Broken when: a change reaches a test, and the test is skipped though nothing
showed it to be clear.

Decided in:
[ADR 0062](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md).
