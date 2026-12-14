---
"@variance-authority/sense": patch
---

`variance proves` does not read a Vitest run as quiet while the runner is waiting out its own timeout on a break attempt the seam already stopped: the seam says how long that wait lasts and when it is over, and the run's quiet deadline is held until then, so the breaks after it are judged in the same run.
