---
"@variance-authority/sense": minor
---

`coverageBridges`, from `@variance-authority/sense/coverage-count`, takes the names of the suites to read, `undefined` for an undeclared one, in place of their recordings. It finds the record each suite's journeys were prepared from itself, so a caller cannot hand it another. The type `BridgesRecord` is removed.
