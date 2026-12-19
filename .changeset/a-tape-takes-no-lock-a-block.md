---
"@variance-authority/sense": patch
---

`variance cargo` with stories: a test whose threads run at once no longer waits on itself while taped. Each thread holds its own blocks and writes them a batch at a time, instead of every block of every thread waiting on one lock, and a block run after the tape's limit is only counted. A test that ran 6.6 s plain and did not finish in 92 minutes taped now takes 35 s (most of it the coverage calls compiled into every block); eight threads of the read crate's tests go from 118× to 1.5× their plain time.
