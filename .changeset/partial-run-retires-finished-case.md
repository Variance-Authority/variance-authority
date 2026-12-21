---
'@variance-authority/sense': patch
---

A test that ran to its end in a partial run no longer keeps the lines it stopped entering. Before, `variance covering --line` went on naming it on those lines until its whole test file ran again.
