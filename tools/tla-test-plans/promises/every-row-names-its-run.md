# Every row names the run it came from

Each test's row in the record says which run last showed it, and moving or
joining records does not change that.

Because: the next selection compares the code of today with the code that run
saw. A wrong date compares it with the wrong code.

Broken when: one test of a file runs, and the whole file is dated to that run. A
change that the other tests never saw then looks as if they had passed over it.

Decided in:
[ADR 0084](../../../docs/context/adr/0084-every-base-is-mains-record.md),
[ADR 0101](../../../docs/context/adr/0101-the-queue-publishes-a-partial-record.md),
[spec 0090](../../../docs/specs/0090-coverage-is-layered.md).

Rests on: [evidence belongs to the text it was made from](evidence-belongs-to-its-text.md)
