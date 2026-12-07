---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` under Vitest tries every break of a file in one run: the source is served with each break behind a switch of its own, and each test that entered a break is repeated in that run once per break its attempt with nothing broken reached, with that switch on alone. Each verdict is the one a run of its own gives. A break reached as its module loads or in a hook outside any test, one whose test fails with nothing broken, every break of a file whose tests run `concurrent`, and every break under another runner still get a run of their own, up to 20 per ask. The header counts both: `42 breaks in one run and 2 in runs of their own, 1.7 s`.
