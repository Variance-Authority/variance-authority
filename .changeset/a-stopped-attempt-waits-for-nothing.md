---
"@variance-authority/sense": patch
---

`variance proves` no longer waits out Vitest's own timeout after it stops a break attempt as hung. The seam clears the timer Vitest set on that attempt, so the case's next attempt starts at once. Before, each hung break cost the case's whole test timeout, 5 seconds by default. Where the seam did not see that timer, it waits as before.
