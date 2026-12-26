# How Cursor's agent searches your codebase, and what a text match misses

When you ask Cursor's agent who uses a function, it searches the repository for
matching text before it answers. The index for that search is built on your
machine, although the text the agent reads can still leave it. And because the
search matches text, looking for a function's name can miss a file that calls
the function under another name.

Written in December 2026 from public sources. Cursor and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One function with two names

Say you want to change `formatPrice` in a shop that has these two files:

```ts
// src/money/index.ts
export { formatPrice as price } from './format';

// src/cart/Row.tsx
import { price } from '../money';
price(item.total);
```

`Row.tsx` calls the function you are about to change, but the word
`formatPrice` is nowhere in it, because `index.ts` exports the function as
`price`. So when you ask the agent who uses `formatPrice`, the answer depends on
how it searches.

## What the agent searches with

The current [search
documentation](https://docs.grok.com/build/agents-window/agent/tools/search),
where Cursor's own documentation address now leads, uses the product's new name,
Grok Build. It describes a search called Instant Grep, which the agent uses
automatically, with nothing for you to configure. Instant Grep finds exact text,
regular expressions and whole words.

In our two files, then, a search for `formatPrice` finds `index.ts` and not
`Row.tsx`. A careful agent notices the new name there and searches for `price`,
but that matches hundreds of lines in a shop, so whether it finds `Row.tsx`
depends on the next search it chooses. For a wide question, an Explore subagent
can run many searches in a context of its own and return a summary.

## What leaves your machine during those searches

The index is built and read on your machine. Paths and code are not uploaded to
build it, and no embeddings of your code are stored for search.

A match can still be sent to the model, because when the agent opens a file such
as `index.ts` to answer you, that text is part of the request. "The index is
local" and "my code never leaves my machine" are different statements.

## Following the import instead of the word

What connects `Row.tsx` to `formatPrice` is an import, and an index of imports
does not depend on the spelling. Variance Authority has such an index, in a
command-line tool that an agent can call from its terminal:

```bash
npm exec -- variance index
npm exec -- variance ask uses --name formatPrice
```

For the two files above, the answer is one importer: `Row.tsx`, which imports it
as `price` and uses it once. To see the lines, add
`--consumer src/cart/Row.tsx` to
[the same command](../orientation.md#choose-the-entrance-from-what-you-have).

Once you know who imports the function, you may want to know which tests ran it.
If you have also [recorded your tests](../test-level-coverage.md), `variance
covering --file src/money/format.ts --function formatPrice` names those test
cases. No search over source text can answer that, because it is a fact about a
run.

This index has costs that a text search does not:

- It describes the files as they were when you ran `variance index`, so run it
  again after edits.
- It reads [a fixed set of languages](../polyglot.md).
- A call through a string or a configuration file is not an import.

## Keep the text search for most questions

Cursor's search needs no such upkeep, because it is always current and already
there. It is the right first step for an error message, a CSS class, a feature
flag or anything in YAML and Markdown. For a name that is unique and never
renamed, it also finds every use.

`formatPrice` is not such a name, because one line in `index.ts` renamed it. Ask
by import before you rename or remove something shared like this, when a missed
file would break the build of another team. In this example the file you could
miss is `Row.tsx`, which uses the function without ever writing `formatPrice`.
