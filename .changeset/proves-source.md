---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves --file <test file> --source <source file> -- <command>...` breaks each region of the source file that a test of the file entered once, in the extreme, and reads every test's own record of that run: a row per region says how many of the tests that entered it noticed the break and names the ones that did not. It costs one run of the command per region however many tests entered it, where `--name` costs one per region per test, and it runs four at a time.
