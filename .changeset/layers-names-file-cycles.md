---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance layers` names the files that import each other in a cycle, after the packages, and says when only an `import()` or only type imports close it. `--package` keeps the cycles that hold a file of the listed packages, and `--format json` carries them as `fileCycles`. `@variance-authority/sense` answers the same as `fileCycles()`.
