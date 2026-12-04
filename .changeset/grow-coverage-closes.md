---
"@variance-authority/cli": patch
---

The `variance-testing` skill's "Improve a file's coverage" gates each pin through `grow --closes`, and the `covering` reference says `grow` asked with no `--function` and no `--since` makes every unguarded row a `pin`. Both say an accepted test shows the test ran the region, not that it checks it.
