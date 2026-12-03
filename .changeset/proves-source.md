---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves --file <test file> -- <command>...` now asks every recorded test of the file at once: it breaks each region a test of the file entered once, in the extreme, and reads every test's own record of that run, so a region costs one run of the command however many tests entered it, and four runs go at once. `--name` narrows the ask to one test and `--source <path>` to the regions of one source file; the two compose. The answer is a row per region, saying how many of the tests that entered it noticed the break and naming the ones that survived it; a test that stops with nothing broken is left out with why. `protectionOf` takes the place of `extremeBreaks` in `@variance-authority/sense/test-selection`.
