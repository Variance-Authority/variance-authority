# How Aider's repository map chooses what the model sees

Aider sends the model a short map of your repository with each change request.
The map lists files with their important classes, functions and signatures. This
page explains how Aider chooses those lines, why a file you expected can be
missing, and when to ask a question about the code instead.

Written in December 2026 from public sources. Aider and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The map is a ranked extract

A map of every symbol would not fit in the model's context for a large
repository. [Aider's documentation](https://aider.chat/docs/repomap.html)
describes how it selects a part:

1. Each source file is a node in a graph. An edge connects two files when one
   depends on the other.
2. A ranking algorithm runs on that graph.
3. Aider keeps the parts most relevant to the current chat, up to a token
   budget. The identifiers that other code refers to most often come first.

The budget is `--map-tokens`, with a default of 1k tokens. Aider changes the
size as the chat changes. The map can grow well beyond the setting when no file
has been added to the chat, because the model then needs a view of the whole
repository.

## Why your file is not in the map

Suppose `src/money/round.ts` exports `roundHalfEven`, and one file imports it.
`src/log.ts` exports `log`, and most files import it. Under a small budget,
`log` is the more likely of the two to be shown. That is the ranking doing its
work: it describes the repository, and `roundHalfEven` is a detail of it.

If your task is about `roundHalfEven`, you have three options:

- **Add the file to the chat.** This is the direct one when you know the path.
- **Name the task clearly and let the model ask.** The model can use the map to
  request a file, and Aider then offers to add it.
- **Raise the budget** with `aider --map-tokens 4096`. The map then has space
  for more identifiers, and every request that includes it is larger.

A missing symbol therefore does not mean that Aider failed to read the file.

## A question has no budget to share

Variance Authority does not send a map with each request. An
agent asks about one name, and the answer comes from a
[source index](../source-index.md) of declarations and imports:

```bash
npm exec -- variance ask uses --name roundHalfEven
npm exec -- variance ask orient --files src/money/round.ts
```

The first command lists the files that import the name, however unimportant the
file is in the whole graph. A long list is cut, and the answer says how many
rows it left out; add `--limit 200` to see more. Some uses are not counted, such
as a name reached through a whole imported namespace, and the answer names those
kinds. The second command lists what the file declares and, after a recorded test run, the
[tests that ran it](../orientation.md#ask-the-record-or-produce-a-new-one).

This has a cost that Aider's map does not have. Somebody must decide to ask, and
must have a name, a path or a few words to start from. You also build the index
yourself with `variance index`, and run it again after edits. The names of tests
need a recorded run first.

## When the map is the better tool

Stay with the repository map when you work in Aider and your requests are broad,
such as "add an export button like the import one". The model sees the
repository's main interfaces without knowing which question to ask, and you
have nothing to set up. Asking helps when the task already names something small
and you need the files that import it.
