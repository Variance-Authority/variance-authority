---
'@variance-authority/report': patch
'@variance-authority/cli': patch
'@variance-authority/mcp': patch
---

`variance accept --shape` and `variance ask changelog --shape` no longer tell you to accept a subject by name when the run's report already shows that `variance accept <subject>` would refuse it. They give the reason instead: the change did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it. Any other subject the shape does not settle is still offered by name.
