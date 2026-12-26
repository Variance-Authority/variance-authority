# Split runs and the merge queue

Splits one run over several machines, joins what they saw, and carries it from a
pull request to the merge queue.

Keeps:

- [the merge queue is fast](promises/the-merge-queue-is-fast.md)
- [every file has one place](promises/every-file-has-one-place.md)
- [only parts of one run are joined](promises/parts-of-one-run.md)
- [a run speaks only for what it reached](promises/a-run-speaks-only-for-what-it-reached.md)
- [every row names the run it came from](promises/every-row-names-its-run.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [nobody looked is said](promises/nobody-looked-is-said.md)

Here:

- "a part" is one shard, or one start of the runner in a shard
- "started from the same record" is that the parts chose and placed their files
  by one record, the same to the byte, and laid their results over one record.
  Two records with the same timings are still two records
- "nobody looked" is that a file was given to a shard which refused or did not
  finish, or that no earlier run stands for it
- what this part does not keep yet is in the gap column of
  [the edges](../../.agents/references/variance-pyramid.md#the-edges)
