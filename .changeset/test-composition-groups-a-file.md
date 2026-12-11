---
'@variance-authority/cli': minor
'@variance-authority/help': minor
'@variance-authority/sense': minor
---

`variance ask test-composition --file <test file>` with no `--name` now groups the file's tests by the code they ran, where it used to ask you to name one of them. Tests that ran exactly the same regions are one group, told by where it parts from what most of the file's tests ran. Inputs and assertions are not compared, so a group is a candidate for one parameterised test. Given a folder, it lists each test file with its tests, its groups and its largest group. `testGroups(root, path)` in `@variance-authority/sense` returns the same answer.
