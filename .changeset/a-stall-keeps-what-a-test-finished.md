---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance proves` does not run a slow Vitest test's finished attempts again each time the test stalls on a break. The test also runs with nothing broken after each group of breaks, and that attempt vouches for the group, so a stall costs at most the attempts since the last one.
