---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
"@variance-authority/playwright-test": patch
"@variance-authority/storybook-collector": patch
"@variance-authority/route-collector": patch
---

`variance covering --file` answers a file from the mainline's record in a checkout whose own record holds part of a suite, where it refused the file as never loaded. A record now says it holds part of the suite when its first run, and every run since, left test files out and said so: a shard, a `--subjects` or `--since` cut, a selection that skipped test files, or a file filter under Vitest. A file named to Jest, Playwright, rstest or `node:test` is not said, nor is a run of some of a runner's projects. A file none of those runs loaded is asked of the mainline record this machine holds, which frames the file by its own text and says where each of its tests ran; the test files this checkout ran whole, and those it no longer has, are not named from it, and one it ran only in part still is. A record of the whole suite, or one whose runner did not say what it left out, still refuses the file. The note that opens the answer names the mainline and its commit. A collector's `close` takes a second argument saying the run left subjects out.
