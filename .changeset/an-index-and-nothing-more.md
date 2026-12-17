---
"@variance-authority/cli": minor
"@variance-authority/playwright-test": patch
"@variance-authority/sense": patch
---

`variance index --fast-index` writes the source index and stops, without the code map, the journeys, the dependency lexicon and the questions. Use it in a job that only selects or orders tests, where `variance index` in CI waits for all of them. Every other command that reads the source, such as `variance ask`, `layers`, `restrictions` and `view`, still needs a plain `variance index`.

`variance layers`, and `variance restrictions` with a `maxLayer` rule, exit `2` and name `variance index` when the code map is older than the source index. They used to answer from the older map without saying so. The same holds for a base given to `variance layers --against`: copy its `.map.head` beside the `.map`.
