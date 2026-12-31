---
'@variance-authority/cli': patch
---

`variance report --format html` prints `variance accept --shape` only for a shape that settles at least one subject. For any other shape it says which subjects can be accepted by name, if any, since the command would refuse them all.
