---
"@variance-authority/sense": patch
---

`variance proves` no longer reads a Vitest run as quiet while the runner is waiting out its own timeout on a break attempt the seam already stopped. The seam now says how long that wait lasts, and says when it is over, and the run's quiet deadline is held until then. A hung break no longer gets a run of its own for that reason alone. The breaks after it are judged in the same run, rather than coming back "not broken".
