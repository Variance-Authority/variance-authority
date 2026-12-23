---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
---

`variance covering --since <ref> --cases` finds the commits that changed each file in one read of the history, instead of searching every commit once per changed file. `@variance-authority/sense/checkout` exports that read as `commitsTouching`. `firstParentChanges`, `firstParentChangesBetween` and `recentFixes` now read the log through the native addon, and throw when it did not load.
