---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`variance layers` names the packages that import each other in a cycle. With `--against <index>` it names first each cycle the change closed or opened, and the imports added or removed between its packages. JSON carries them as `cycles`. `packageCycles` and `cycleMoves` in `@variance-authority/sense` give the same readings.
