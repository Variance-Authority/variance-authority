---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance select` honours `relations: false` in a suite's configuration again. A
changed file the suite's record did not measure keeps no test in the run, and is
named under `declined`. Before, the tests that import such a file ran, because
the fast path that answers without Node did not read the setting.
