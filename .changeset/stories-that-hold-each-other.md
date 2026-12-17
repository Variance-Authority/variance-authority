---
"@variance-authority/core": patch
---

Finding which stories contain which no longer compares every two stories that share a rendering, such as one button. When each story also renders enough that few others do, the time grows with the number of stories and not with its square: a generated suite of 8,000 such stories took 59 ms instead of 3,266 ms on an Apple M4 Max. Stories made almost only of shared renderings are read faster too, but still with the square. The answer is the same.
