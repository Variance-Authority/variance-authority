---
"@variance-authority/cli": minor
"@variance-authority/core": minor
"@variance-authority/help": minor
"@variance-authority/sense": minor
---

`variance hook` adds a note to an agent's search. When one plain `rg`,
`grep` or `git grep`, or the host's `Grep` tool, looks for a name that one place
declares and exports and something imports, the agent receives where it is declared, how many places
import it, and the `variance ask` commands that say more, beside the lines the
search printed. It needs the index `variance index` publishes, gives no
note when a file the answer rests on changed since, and tells an agent of a name
once in a session.

`variance serve` and the help server also ask again when a file an answer rests on
was replaced by one with an older date, not only when it was written since.

Add `Grep` to the hook's matcher, `Read|Bash|Grep`, for searches made with that
tool; searches in `Bash` are noted without a change.

`@variance-authority/core/words` also exports `isIdentifier`, which tells whether
a word is one JavaScript identifier. `@variance-authority/help/tools` exports `usesListed`,
the files `ask uses` lists for a name with the line that counts the places
importing it and whether any does, and `answerUses` of `@variance-authority/sense/names`
returns both as `headline`.
