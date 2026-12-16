---
"@variance-authority/sense": minor
"@variance-authority/playwright-test": minor
"@variance-authority/cli": minor
---

A run wrapped by `withTestSelection` starts its test files in an order worked out from the times the execution record holds, sharded or not, under Vitest, Jest and Playwright 1.62 or newer; `runNodeTest` does the same for `node:test`. Vitest and Playwright order the files inside each project, and the run prints the order it took. Files nearest the change go first as long as the run still finishes within 2% of starting the longest first; without a selection, the longest go first. Under Vitest and Jest a file that failed last time still goes before both. A sequencer your configuration names, `--shuffle` and watch mode keep the order they had.
