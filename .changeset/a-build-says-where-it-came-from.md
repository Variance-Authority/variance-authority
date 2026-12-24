---
"@variance-authority/cli": minor
"@variance-authority/tribunal": minor
---

A build in the Tribunal is named by the title of its commit, and its page links the commit, the pull request and the CI run. `variance push` reads the title from git, and the addresses from the environment of a GitHub Actions job. The pull request comes from the job's event, or from the title GitHub gives a merge. A build pushed from a pull request's own run keeps its id as its name, because its author never wrote the commit checked out there, unless `--commit` names another. A build pushed without these, or before this release, opens as before. Update the deployment to receive them: the wire contract moves to API 12, and the database to schema 26.
