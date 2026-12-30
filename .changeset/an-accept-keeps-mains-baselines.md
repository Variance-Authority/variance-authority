---
'@variance-authority/cli': patch
'@variance-authority/store': patch
---

Accepting on a pull request that keeps its baselines in the Actions cache no longer hides the baselines `main` saves afterwards: only the subjects you accepted compare against your accept, and every other subject compares against the newest baseline on `main`. Upgrade `Variance-Authority/action` together with the CLI. If your own workflow restores and saves the cache, also restore and save the entry that `variance carry` prints as `accepted-path`, `accepted-key` and `accepted-restore-keys`. Without it, an accept on a pull request is not kept.
