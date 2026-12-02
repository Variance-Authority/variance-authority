---
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`variance ask concurrent` and `docs_concurrent` no longer report a failed `gh pr list` on a checkout whose remotes are not on GitHub. When every remote fetches from and pushes to a repository on this machine, `gh` is not asked and the answer says `No open pull requests to read: no remote of this checkout is on GitHub.`; when `gh` refuses every remote as not on a GitHub host it knows, the answer says so. With `GH_REPO` set, `gh` is asked as before. Any other failure of `gh` is still named as a failure, with its exit.
