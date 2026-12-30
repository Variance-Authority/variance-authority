---
'@variance-authority/cli': patch
---

`variance comment` with no `--run-url` prints no `variance report` or `variance accept` command. Both read the run's files, which a reviewer on a pull request does not have.
