---
'@variance-authority/sense': minor
---

A Rust test tells its story

`VARIANCE_AUTHORITY_STORY=1 variance cargo` now writes a story of each test it
records: each function the test entered, closures among them, and each round of
a loop's body, in the order they ran. The build adds SanitizerCoverage, which
stable rustc carries, and a small runtime shipped with Sense that writes the
blocks each test ran; the addon places each block by the binary's line tables on
the functions and loops the Rust cut names. `variance story --amplifiers` reads
these stories as it reads a JavaScript one, so a call whose work grows with the
square of its input is marked `quadratic` across one test run at three sizes.
