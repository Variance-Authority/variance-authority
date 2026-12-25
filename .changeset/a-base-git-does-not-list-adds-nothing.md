---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A `tsconfig` that extends a base Git does not list keeps its own `paths`. Such a base is one an install puts under `node_modules`, one a build generates, or one a link reaches outside the checkout. It adds nothing, and the project's own options and its other bases still apply. Before, the project lost every alias it declared, so its importers were missing from `ask uses`, and a selection could skip a test the change breaks. The next command that indexes the source reads every file again.
