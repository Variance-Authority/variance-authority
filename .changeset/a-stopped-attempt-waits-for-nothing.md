---
"@variance-authority/sense": patch
---

`variance proves` does not wait out Vitest's own timeout after it stops a break attempt as hung. The seam ends the limit Vitest set on that attempt as it stops it, so the case's next attempt starts at once. Where the seam did not see that limit, the attempt waits out the case's test timeout, 5 seconds by default.
