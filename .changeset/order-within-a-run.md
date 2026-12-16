---
"@variance-authority/sense": minor
"@variance-authority/playwright-test": minor
"@variance-authority/cli": minor
---

A run wrapped by `withTestSelection` starts its test files in an order worked out from the times the execution record holds, sharded or not and selecting or not, under Vitest, Jest and Playwright 1.62 or newer; `runNodeTest` does the same for `node:test`. Files at most one import from the change go first, then files two imports away, then every other file, longest first in each, so a test the change breaks fails early and short files are what the run ends on. The distances come from the source index `variance index` publishes; without one the longest files go first. Vitest and Playwright order the files inside each project, and the run prints the order it took. Under Vitest and Jest a file that failed last time goes before all of these. A sequencer your configuration names, `--shuffle` and watch mode keep the order they had.
