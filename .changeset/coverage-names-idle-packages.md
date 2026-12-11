---
'@variance-authority/cli': patch
---

`variance coverage --packages` names every package whose own tests ran none of it, under the table, instead of counting them as "and N packages no test ran".
