---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance.config.json` may hold comments and trailing commas, and every command and test runner reads it the same way. A command refuses a file that still does not parse by its path, line and column, and no longer reported as a defect in the tool.
