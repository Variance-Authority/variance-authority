---
"@variance-authority/cli": patch
---

`--help` gives each command the exit codes it answers: `grow` exits `1` when `--closes` rejects the test and `restrictions` when a rule is broken; `job` and `janus` exit with the command they run, `janus` with `1` when that command passed without reading a file it was served; `cargo` exits `101` when a test or the build failed, and `python` `1` when pytest did not pass.
