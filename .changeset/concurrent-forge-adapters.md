---
'@variance-authority/help': minor
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`variance ask concurrent` and `docs_concurrent` read open merge requests on GitLab through `glab`, as they read open pull requests on GitHub through `gh`. Only the remote the mainline tracks is read — `share.remote`, else `origin` — through the CLI that owns its host: `gh` when it stores a token for that host, or the host is its own and it holds a token there; else `glab` when it names the host as its own or stores a token for that host itself. A token is never sent to a host it was not meant for: on a CLI's own host its environment's token is sent, as the CLI prefers; on any other host the CLI sends the login it stores there, not a token the environment holds for another host. `GH_REPO` no longer changes the repository read. No token is stored and no setting is added; a merge request is read by its number, branches, head and paths, never its title or description.

The answer says what it did not read, and why: a CLI that failed, with the first line it wrote, or that timed out; a host no CLI here reads, with each CLI's reason; a remote this clone does not have, or whose URL names no host. A mainline remote on this machine has no open proposals to read. A merge request GitLab gives no head for is compared by its files, and says so.

`@variance-authority/help` exports `remoteOf`, the host and project path of a remote URL as git reads it; `variance review` links into a GitHub repository by it, so an `ssh://` remote that names port 22 is linked too.
