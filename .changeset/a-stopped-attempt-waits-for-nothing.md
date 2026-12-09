---
"@variance-authority/sense": patch
---

`variance proves` no longer waits out Vitest's own timeout after it stops a break attempt as hung. The seam ends the limit Vitest set on that attempt as it stops it, so the case's next attempt starts at once. Before, each hung break cost the case's whole test timeout, 5 seconds by default. Where the seam did not see that limit, it waits as before.
