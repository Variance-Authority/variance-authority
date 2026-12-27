---
"@variance-authority/cli": minor
"@variance-authority/core": minor
"@variance-authority/help": minor
"@variance-authority/sense": minor
---

`variance hook` adds a note to an agent's search. When `rg`, `grep`, `git grep`
or the host's `Grep` tool looks for a name that one place declares and
exports and another file uses, the agent receives where it is declared, how many places
import it, and the `variance ask` commands that say more, beside the lines the
search printed. It needs the index `variance index` publishes, and tells an
agent of a name once in a session.

Add `Grep` to the hook's matcher, `Read|Bash|Grep`, for searches made with that
tool; searches in `Bash` are noted without a change.

`@variance-authority/core/words` also exports `commandsOf`, which splits a shell
line into its commands, and `@variance-authority/help/tools` exports
`usesPrinted`, the files an answer about a name's uses rests on, and
`exportedNamed`, every export written under a name.
`@variance-authority/sense/checkout` exports `under`, which tells whether a path
is another or sits below it.
