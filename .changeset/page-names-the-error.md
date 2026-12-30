---
'@variance-authority/cli': patch
---

`variance report --format html` calls a run `clean` only when the run exits `0`. The page title counts the subjects that logged an `error` diagnostic, and an Errors section gives each message with the subjects that logged it.
