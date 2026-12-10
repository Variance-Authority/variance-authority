---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance proves` no longer runs a slow Vitest test's finished attempts again each time the test stalls on a break. The test now also runs with nothing broken after every eight breaks, or every sixteenth of its breaks when it has more than 128, and each such attempt vouches for the breaks since the one before, so a stall costs at most the attempts since the last one. Before, only an attempt after the last break vouched for them, and a stall lost them all.
