---
"@variance-authority/playwright-test": minor
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

A recorded Playwright case keeps the page paths it visited, in order, and the code that ran while the page was on each. `variance story --name <case>` lists them when no story was recorded. A path segment is kept as observed, and the origin, query and hash are never kept. A record written before this reads as holding no paths.
