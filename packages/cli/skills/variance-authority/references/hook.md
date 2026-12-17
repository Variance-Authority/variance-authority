# `hook`

`variance hook` gives an agent a map of a large source file before its text. The
agent's host calls it after a tool call. When the call read a whole JavaScript or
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
  longest first, so a file that loses anything loses detail before it loses a
  declaration.

To get the text, read a range, or repeat the same call: the second whole read of
a file in a session is never replaced. A host that answers a repeated read with
"unchanged" and no text still gives a range, so ask for every line as one.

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
        "matcher": "Read|Bash",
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
`cd <folder> &&` before it. Any other call, a printed text that is not how
the file begins, a file that does not parse, and a payload the hook cannot read
leave the output as it was, and the hook exits `0`.
When it can neither answer nor log, it says why on stderr.

## Read its log

Each call adds one JSON line to `<cache>/hook/<session>.jsonl`, in the cache of
the primary checkout, so the log of a worktree outlives it. Nothing sends it
anywhere, and nothing deletes it.

| field | what it holds |
|---|---|
| `at`, `session`, `agent`, `call` | when, and which call: `call` is the host's id, which finds the command and the text in the host's own transcript |
| `tool`, `file` | what was called, and the absolute path of the file it read, whole or in part |
| `did` | `skeleton`, or `left` with the reason in `why`: `small`, `a range`, `asked again`, `another call`, `not parsed here`, `no outline`, `not on disk`, `another text`, `either of two files`, `unchanged`, `nothing to show` |
| `error` | under `no outline`, what stopped it: the file does not parse, or the parser did not load |
| `replaced` | whether the agent was given the skeleton |
| `before`, `after` | characters of output, as the tool gave it and with the skeleton in its place, which under `--log-only` the agent did not see |
| `ms` | how long the hook took to decide, without the start of Node |

No command and no file's text is written to it. Run `variance hook --log-only`
in the settings to write the log and replace nothing: `did` then says
`skeleton` for every read it would have replaced, repeats included, since the
agent has not been given one.

The question to ask of it is how often a skeleton was not enough. Run this from
the cache's `hook/` directory; it counts the skeletons given, and the whole
reads that followed one, by the same call or by a range of every line:

```bash
jq -s '{given: map(select(.replaced)) | length, asked_again: map(select(.why == "asked again")) | length}' *.jsonl
```
