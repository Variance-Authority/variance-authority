---
"@variance-authority/cli": minor
"@variance-authority/package": minor
"@variance-authority/help": patch
"@variance-authority/sense": patch
---

`variance hook` gives a coding agent the skeleton of a large source file in place of its text: each declaration with its line range, its signature, what stands inside it and what it uses. The agent's host calls it after a tool call. The same read asked again is left alone, so the agent gets what its host gives: the text, or a note that the file is unchanged, when a range of every line gives it. It is off until you add it to your agent's settings, and it writes one line per call it can read to a log in the cache.

`@variance-authority/package/outline` exports `outlineOf`, which reads one file into those parts. `@variance-authority/sense/cache-root` also exports `primaryCacheRoot` and `repositoryRoot`. `@variance-authority/sense/read` exports `dialectOf`, and `@variance-authority/package` now reads JSX in a `.js` file.
