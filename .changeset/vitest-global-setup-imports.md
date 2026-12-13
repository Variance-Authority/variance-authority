---
"@variance-authority/sense": patch
---

Vitest global setup and teardown can import instrumented application code. The collector starts in the Vitest controller before setup, and workers still record which cases ran each module.

Selection keeps recorded tests when their setup entry or a product module observed in the Vitest controller changes. Configurations that run setup in the same controller share the observed modules.
