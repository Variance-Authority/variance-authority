---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance init --agent` sets a project up for a coding agent. It adds the source
questions to `AGENTS.md` and turns `variance hook` on in `.claude/settings.json`.
It prints each change and asks before it writes, `--dry-run` only prints, and
`--remove` takes out what it added and nothing else.

`@variance-authority/sense/change` exports `diffTexts`, the line difference
between two texts.
