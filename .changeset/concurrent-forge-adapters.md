---
'@variance-authority/help': minor
'@variance-authority/cli': minor
---

`variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab, through `glab`, as it reads open pull requests on GitHub through `gh`. The CLI for the mainline remote's host is chosen by asking each one whether it owns that host: `glab` owns its own host (gitlab.com unless set, or `GITLAB_HOST`) and every host it stores a token for in its keyring or config — a `GITLAB_TOKEN` alone never makes it own github.com; `gh` owns every host it stores a token for in its config, and its own host (`GH_HOST`, or github.com) when it holds a token there — from `GH_TOKEN` too — so `GH_ENTERPRISE_TOKEN` alone never makes it own a GitLab. Both are read offline, so a token the forge refuses or a network that fails says `glab api` or `gh pr list` failed rather than that the CLI holds no login. Only the proposals of the remote the mainline tracks are read — `gh` is asked with `--repo` for it, where it used to pick a repository among every remote or take the one `GH_REPO` named, which no longer changes the answer — and an HTTPS remote's port is kept in its host. No setting is added and no token is stored. Merge requests are read in one `glab api graphql` query that asks only for each one's number, branches, head and paths — no title, description or patch — and one GitLab lists fewer paths of than it changes is named as possibly sharing more. A merge request is named `merge request !<n>`.

When no CLI here reads the host — each is not installed or holds no login for it — the answer names the host and says its open proposals are not read, with each CLI's reason, where it used to say `gh pr list` failed or `gh` is not installed. A checkout whose mainline's remote is on this machine says `No open proposals to read: the mainline is on no remote whose URL names a host.`, even when another remote is on a forge.

In `concurrentOf`'s answer (`@variance-authority/help`), `pullRequestsUnread`, `pullRequestsNone` and `pullRequestsCapped` are renamed `proposalsUnread`, `proposalsNone` and `proposalsCapped`, beside the new `proposalsUnowned` and `forge`.

`@variance-authority/help` exports `remoteOf`, the host and project path of a remote URL as git reads it, and `variance review` links into a GitHub repository by it, so an `ssh://` remote that names port 22 is linked too.
