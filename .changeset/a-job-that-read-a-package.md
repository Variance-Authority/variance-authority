---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A job recorded with `variance job` now runs when a package it read is updated. The files under `node_modules` are not in git, so the record dropped them, and a change to the lockfile alone skipped a job that reads installed packages without opening the lockfile. The record now holds the nearest tracked lockfile for each install the job read, and both where two stand in one folder. Record the job again to get this.

`@variance-authority/sense/lock` exports `lockfilesNear(folder)`: every path a lockfile could have at that folder or above it, nearest first.
