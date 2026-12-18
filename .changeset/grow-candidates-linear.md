---
"@variance-authority/sense": patch
---

`variance grow` builds a parameter's candidates in time linear in the literals and lengths its guards compare it with. A parameter compared with 8000 literals took 87 ms and now takes 1.3 ms; one compared with 8000 lengths took 388 ms and now takes 5.3 ms.
