# `hook`

`variance hook` gives an agent a map of a large source file before its text, and
a note beside a search for a declared name. The agent's host calls it after a
tool call. When the call read a whole JavaScript or
TypeScript file of more than 10,000 bytes, the agent receives the file's
**skeleton**, at most 5,000 characters, instead of the text:

```text
[src/pay.ts has 900 lines, and this is its skeleton, not its text: line ranges, declarations and what each uses. Read the range you need. For the whole text, repeat the same call or ask for lines 1–900.]
1 import ./read.js: read
3 const LIMIT
6–80 export function pay(sum: number): Receipt
  // Pays the sum.
  uses LIMIT, read
  10–40 if (sum > LIMIT) {
82–85 interface Till
  has sum, open
```

## Read a skeleton

- A range is the lines to read next. An indented range stands inside the
  declaration above it.
- `uses` lists the file's other declarations first, then what it imports.
- `has` lists the fields of a type or a class, its methods without a body, and
  the values of an enum.
- `[Left out for length: …]` counts what did not fit. Declarations go in first,
  longest first, and detail only into the room they leave.

To get the text, read a range, or repeat the same call: the second whole read of
a file in a session is never replaced. A host that answers a repeated read with
"unchanged" and no text still gives a range, so ask for every line as one.

## Read a note

A search made with the host's `Grep` tool, or with `rg`, `grep` or `git grep` as
the whole command, keeps every line it printed. When its pattern names an export
that something imports, the agent also receives a note:

```text
src/pay.ts:41: `Outcome` [interface] is imported in 4 places, all inside @acme/pay.
Snapshot 2026-12-27T02:03:21.359Z may miss later changes: run `variance index`.
`variance ask uses --name Outcome` lists the importers, and `variance ask symbol --name Outcome` prints the signature and documentation.
```

A name gets a note when exactly one place declares and exports it and something
imports it. A Python name gets none once a file imports it with `from … import`,
since that line declares it there too. A pattern such as `One|Two` is read name by
name, and the first three new names are looked up for one call. An agent is told of
a name once in a session.

The whole command is a pattern, any paths after it, options that are letters and
take no value, such as `-rn`, and at most one `cd <folder> &&` before it. A pipe, a
second command, a redirection, a glob, a variable or an option with a value gets no
note. Neither does a search of two checkouts, a pattern that is not a name, or the
name of a member, such as a field or a method.

The note needs the index `variance index` publishes. It is withheld when a file
that declares, publishes or imports the name was changed or deleted after that, or
the declared line no longer holds the name. A file that began to import the name
since is not counted, and neither is a change to an importer that kept its old
date, which is what the snapshot line warns of.

## Turn it on

Nothing installs the hook, and no `variance` command writes a host's settings.
It reads the `PostToolUse` payload of Claude Code, so add it to
`.claude/settings.local.json` for yourself, or to `.claude/settings.json` for
everyone in the repository:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Read|Bash|Grep",
        "hooks": [{ "type": "command", "command": "npx --no-install variance hook" }]
      }
    ]
  }
}
```

A Claude Code that does not support `updatedToolOutput` ignores the answer, and
the agent reads the text while the log says it was replaced. Check once, by
asking for a whole read of a large file.

`Read` is replaced when it names no range. `Bash` is replaced when the whole
command is `cat <file>`, `cat -n <file>` or `nl -ba <file>`, with or without a
`cd <folder> &&` before it. Any other call that is no search, a printed text that is not the file's, a file that
does not parse, and a payload the hook cannot read leave the output as it was,
and the hook exits `0`.
When it can neither answer nor log, it says why on stderr.

## Read its log

Each call the hook can read adds one JSON line to `<cache>/hook/<session>.jsonl`, in the cache of
the primary checkout, so the log of a worktree outlives it. Nothing sends it
anywhere, and no `variance` command deletes it.

| field | what it holds |
|---|---|
| `at`, `session`, `agent`, `call` | when, and which call: `call` is the host's id, which finds the command and the text in the host's own transcript |
| `names` | under `note`, the declared names it was about |
| `tool`, `file` | what was called, and the absolute path of the file it read, whole or in part |
| `did` | `skeleton`, `note`, or `left` with the reason in `why`: `small`, `a range`, `asked again`, `another call`, `not parsed here`, `no outline`, `not on disk`, `another text`, `either of two files`, `unchanged`, `nothing to show`, `noted before`, `not one declaration`, `not exported`, `either of two checkouts`, `not imported`, `changed since the index`, `no index` |
| `error` | under `no outline`, what stopped it: the file does not parse, or the parser did not load; under `no index`, why the index was not read or did not answer |
| `before`, `after` | characters of output, as the tool gave it and with the skeleton in its place or the note beside it |
| `ms` | how long the hook took to decide, without the start of Node |

No command and no file's text is written to it; of a search, only the names a
note was about are.

The question to ask of it is how often a skeleton was not enough. Run this from
the cache's `hook/` directory; it counts the skeletons given, and the whole
reads that followed one, by the same call or by a range of every line:

```bash
jq -s '{given: map(select(.did == "skeleton")) | length, asked_again: map(select(.why == "asked again")) | length}' *.jsonl
```
