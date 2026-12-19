---
"@variance-authority/sense": patch
---

`variance cargo` with stories: a test whose threads run at once is taped about as fast as one on a single thread. Each thread holds its own blocks and writes them a batch at a time, instead of every block of every thread waiting on one lock, and a block run after the tape's limit returns at once. A test that ran 6.6 s plain and did not finish in 92 minutes taped now takes 26 s; eight threads of the read crate's tests go from 118× to 1.9× their plain time.
