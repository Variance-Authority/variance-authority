---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance culprit --run <run id or URL> -- <command>` says why a GitHub Actions run of a branch went red. It runs the files the run failed again and answers with a flake, an order failure, the environment, or the one commit that broke them, found by a bisect that tries the commits the record reached first. `recordedFailures` in Sense reads the files a run failed from the record it left.
