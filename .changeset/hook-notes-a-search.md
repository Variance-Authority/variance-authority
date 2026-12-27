---
"@variance-authority/cli": minor
"@variance-authority/core": minor
"@variance-authority/help": minor
"@variance-authority/sense": minor
---

`variance hook` adds a note to an agent's search. When `rg`, `grep`, `git grep`
or the host's `Grep` tool looks for a name that one place declares and
exports and something imports, the agent receives where it is declared, how many places
import it, and the `variance ask` commands that say more, beside the lines the
search printed. It needs the index `variance index` publishes, and tells an
agent of a name once in a session.

Add `Grep` to the hook's matcher, `Read|Bash|Grep`, for searches made with that
tool; searches in `Bash` are noted without a change.

`@variance-authority/core/words` also exports `commandsOf`, which splits a shell
line into its commands and says which words the shell would still expand, and `isIdentifier`, which tells whether a word is one
JavaScript identifier. `@variance-authority/help/tools` exports `usesListed`,
the files `ask uses` lists for a name with the line that counts the places
importing it and whether any does, and `answerUses` of `@variance-authority/sense/names`
returns both as `headline`.

The hook also outlines a whole-file `cat` with a redirection such as
`2>/dev/null` after it, or with `cd <folder>;` before it, where only
`cd <folder> &&` was read.
