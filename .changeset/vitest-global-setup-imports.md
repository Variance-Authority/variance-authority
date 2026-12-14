---
"@variance-authority/sense": patch
---

Vitest global setup and teardown can import instrumented application code. The collector starts in the Vitest controller before setup, and workers still record which cases ran each module.

Selection keeps recorded tests when their setup entry or a module of the checkout the Vitest controller loaded changes. Configurations that run setup in the same controller share those modules.
