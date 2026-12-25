# Only parts of one run are joined

The parts of a split run are joined only when they started from the same record
and no file ran in two of them. What cannot be joined is named, and the record
that was there stays.

Because: two parts that started from different records may each be right, and
wrong together.

Broken when: two shards split the files by different timings, and their results
are joined as if every file had run once.

Decided in: [spec 0044](../../../docs/specs/0044-many-writers-one-record.md).

Rests on: [every row names the run it came from](every-row-names-its-run.md)
