# Only parts of one run are joined

Parts of a split run are not joined when they ran at different commits, are known
to have started from different records, or ran the same file. The record that was
there stays. A part that cannot name its start is joined, and the answer says so.

Because: two parts that started from different records may each be right, and
wrong together.

Broken when: two shards split the files by different timings, and their results
are joined as if every file had run once.

Decided in:
[spec 0098](../../../docs/specs/0098-the-runner-is-handed-its-selection.md), for the one
record that every part starts from. Nowhere yet for a file that ran in two parts,
or for a part that cannot name its start.

Rests on: [every row names the run it came from](every-row-names-its-run.md)
