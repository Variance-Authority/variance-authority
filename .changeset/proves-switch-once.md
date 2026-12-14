---
'@variance-authority/sense': patch
---

`variance proves` serves code that finds the switch for its breaks once per module, rather than looking it up every time it passes a break, so a test that loops through a break runs close to its own speed.
