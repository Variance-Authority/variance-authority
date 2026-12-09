---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance proves` reads a Vitest run many tests share that exits on its own under a break, as a worker out of memory does, as it reads one that goes quiet: that break gets a run of its own, and the breaks the run had not reached are judged by another shared run, where before each waited for a run of its own and most went untried past the cap of 20. A run stopped at its whole deadline is read as before.
