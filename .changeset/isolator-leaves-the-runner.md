---
'@variance-authority/isolator': patch
---

Under Vitest, the plugin leaves the file `test.runner` names as it is, along with the test files and the setup files. A suite that uses `isolator()` and `withTestSelection` with `isolate: false` now runs and is recorded. Before, the plugin rewrote the runner `withTestSelection` generates, and the run ended with `no tests`.
