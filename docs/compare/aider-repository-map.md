# How Aider's repository map chooses what the model sees

Aider's repository map is a short list of your files, with their important
classes, functions and signatures, that Aider sends to the model with each
change request. Suppose your task is about a function called `roundHalfEven`,
and the map does not show it. This page explains how Aider chooses the lines of
the map, why that function can be missing, and when to ask a question about the
code instead.

Written in December 2026 from public sources. Aider and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## `log` is in the map and `roundHalfEven` is not

Let `src/money/round.ts` export `roundHalfEven`, and let one file import it. In
the same repository `src/log.ts` exports `log`, which most files import. In a
large repository a map of every symbol would not fit in the model's context, so
Aider has to select a part, and
[its documentation](https://aider.chat/docs/repomap.html) describes how:

1. Each source file is a node in a graph. An edge connects two files when one
   depends on the other.
2. A ranking algorithm runs on that graph.
3. Aider keeps the parts most relevant to the current chat, up to a token
   budget. The identifiers that other code refers to most often come first.

With most files referring to `log` and only one to `roundHalfEven`, `log` is the
more likely of the two to be shown when the budget is small. That is the ranking
doing its work, because it describes the repository, and `roundHalfEven` is a
detail of it.

How small the budget is depends on `--map-tokens`, which is 1k tokens by
default, and on the chat, because Aider changes the size of the map as the chat
changes. When no file has been added to the chat, the model needs a view of the
whole repository, so the map can grow well beyond the setting.

## Bringing `roundHalfEven` to the model

If your task is about that detail, you have three options:

- **Add the file to the chat.** This is the direct one when you know the path.
- **Name the task clearly and let the model ask.** The model can use the map to
  request a file, and Aider then offers to add it.
- **Raise the budget** with `aider --map-tokens 4096`. The map then has space
  for more identifiers, and every request that includes it is larger.

## Asking who imports `roundHalfEven`

In the map the function competes for space, because the map has a budget.
Variance Authority does not send a map with each request. An agent asks about
one name or one file, and the answer comes from a
[source index](../source-index.md) of declarations and imports:

```bash
npm exec -- variance ask uses --name roundHalfEven
npm exec -- variance ask orient --files src/money/round.ts
```

The first command lists the files that import the name, however unimportant the
file is in the whole graph. A long list is cut, and the answer says how many
rows it left out, so you can add `--limit 200` to see more. Some uses are not
counted, such as a name reached through a whole imported namespace, and the
answer names those kinds. The second command lists what the file declares and,
after a recorded test run, the
[tests that ran it](../orientation.md#ask-the-record-or-produce-a-new-one).

This has a cost that Aider's map does not have. Somebody must decide to ask, and
must have a name, a path or a few words to start from. You also build the index
yourself with `variance index`, and run it again after edits, while the names of
tests need a recorded run first.

## When the map is the better tool

Now change the task to "add an export button like the import one", which names
no function to ask about. If you work in Aider and your requests are as broad as
this one, stay with the repository map: the model sees the repository's main
interfaces without knowing which question to ask, and you have nothing to set
up.

Asking helps when the task already names something small, like `roundHalfEven`,
and you need the files that import it. Its absence from the map does not mean
that Aider failed to read `src/money/round.ts`: one file imports the function,
most files import `log`, and a small budget goes first to the names that other
code refers to most.
