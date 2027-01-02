---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance select` and the runner plugins run the tests behind a changed
stylesheet or image when the file that imports it is not in the recording, as a
component left out of `include` is not. The tests of the nearest recorded files
that import that component are selected. Before, every one of them was skipped.
