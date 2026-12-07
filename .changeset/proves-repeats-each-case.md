---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` under Vitest tries the breaks of a file in a few shared runs instead of one run each: the source is served with each break behind a switch of its own, the file's tests are split across as many runs as go at once, and each test that entered a break is repeated in its run once per break its attempt with nothing broken reached, with that switch on alone, then once more with nothing broken. Each break is judged by the same rules a run of its own is. A break reached as its module loads, in a hook outside any test or in a process the test starts, one whose test fails or is skipped with nothing broken or ends its last attempt otherwise than its first, one its test does not reach with the switch on, every break entered by a test running `concurrent`, expected to fail, or repeated or retried by the project, and every break under another runner still get a run of their own, up to 20 per ask. The header counts both: `42 breaks in shared runs and 2 in runs of their own, 1.7 s`.
