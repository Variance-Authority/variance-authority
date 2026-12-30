---
'@variance-authority/cli': patch
---

`variance comment` with no `--run-url` prints no `variance report` command. The command reads the run's files, which a reviewer on a pull request does not have.
