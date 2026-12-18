---
'@variance-authority/sense': patch
---

A barrel's re-exports are read once

Answering what a file's `export … from` statements pass on used to read all of the file's exports again for each statement, so a barrel of n re-exports took n² reads. The exports are now grouped once by the module they come from. `ask uses`, `ask origin`, the package map and the help store's origin walk give the same answers.
