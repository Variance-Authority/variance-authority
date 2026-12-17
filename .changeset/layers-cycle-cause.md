---
"@variance-authority/cli": patch
"@variance-authority/sense": minor
---

`variance layers --against` names the package whose import opened or closed a cycle when that package kept its own layer. Before, it named another package of the cycle as the cause and gave no reason. Each package in `held` now has `carried`, the packages that moved because of it.
