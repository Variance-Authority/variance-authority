---
"@variance-authority/sense": patch
---

Vitest global setup and teardown can import instrumented application code. The collector starts in the Vitest controller before setup, and workers still record which cases ran each module.
