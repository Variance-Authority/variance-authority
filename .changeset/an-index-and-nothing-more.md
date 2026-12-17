---
"@variance-authority/cli": minor
---

`variance index --fast-index` writes the source index and stops, without the code map, the journeys, the dependency lexicon and the questions. Use it in a job that only selects or orders tests, where `variance index` in CI waits for all of them. `variance ask`, `variance restrictions` and the MCP server still need `variance index`.
