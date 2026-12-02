---
'@variance-authority/help': minor
'@variance-authority/cli': minor
---

`variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab, through `glab`, as it reads open pull requests on GitHub through `gh`. The CLI for the mainline remote's host is chosen by asking each one whether it owns that host: `glab` owns its own host (gitlab.com unless set) and every host it is logged in to; `gh` owns GitHub and the Enterprise hosts it is logged in to. No setting is added and no token is stored. A merge request is named `merge request !<n>`.

When no CLI here reads the host — `glab` does not own it and `gh` knows no GitHub host among the remotes or holds no login — the answer names the host and says its open proposals are not read, with each CLI's reason, where it used to say `gh pr list` failed. A checkout without `gh` still says `gh` is not installed.
