---
"@variance-authority/sense": minor
"@variance-authority/help": patch
"@variance-authority/cli": minor
---

Add `variance proves --file <test file> -- <command>...`: it breaks each region the record says a test of the file entered, runs the command under each break, and says which tests noticed. `--name <name>` asks one test, `--source <path>` breaks one source file and `--function <name>` one function; the three compose.

A whole region is broken every way its kind allows: a function returns nothing, a branch is skipped and taken always, a continuation or handler is skipped. Each condition, operator and value of a function's own code is also broken on its own, a fine break: a condition negated, `&&` and `||` swapped, a comparison at its edge, a number bumped, a call statement or an object's property removed. A break keeps the file's line count, is served to the processes the command starts, and writes no file of the checkout; the command records to a scratch directory, so the record stays as it was.

Each run is judged by the record it leaves of how each test ended, never by the command's exit code. A row per break counts its tests and says how each stopped, as `1/1 proven: 1 at test/total.test.ts:5`. A whole region's break counts the tests that `failed`, since almost any use of a function fails once it returns nothing; only a fine break reads `proven`, where the test's check threw in the asked test file, a helper the record does not probe or a library, or `noticed by code`, where the language or a probed file threw. `failed with no error named`, `survived`, `not reached`, `not judged`, `hung` and `not broken` name the rest, and `Tests left out of every break:` names the tests no break could judge.

Under Vitest and Jest (with jest-circus, its default runner) the breaks of a file share a few runs: each test is repeated in place once per break it reached, with that break's switch on alone. A break those runs cannot judge gets a run of its own, fewest other tests first, up to 20 per ask, four at once. Under Rstest and Playwright every break gets a run of its own, fine breaks are not tried, and no row reads `proven`. A test is called hung at three times its own unbroken attempt, and at least 250 ms, in a shared run, and at five times the whole unbroken run, and at least 2 s, in a run of its own. Before those runs, one canary run throws first thing in every function a break is planned in, and says when a test did not stop under it.

Verdicts are kept between asks under the record's cache root, keyed by what each run read, so an ask over unchanged files runs nothing and an edit runs again only the tests it touched. An ask is refused in a checkout whose configuration names a `cacheRoot`, and on Windows. `protectionOf` and its policy `EXTREME` are exported from `@variance-authority/sense/test-selection`.
