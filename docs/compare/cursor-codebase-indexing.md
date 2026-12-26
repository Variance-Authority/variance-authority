# How Cursor's agent searches your codebase, and what a text match misses

When you ask Cursor's agent about your code, it searches the repository before it
answers. This page explains what the local search index is, what leaves your
machine, and why a search for a function's name can miss a file that calls it.

Written in December 2026 from public sources. Cursor and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The index is for exact text

The current [search
documentation](https://docs.grok.com/build/agents-window/agent/tools/search),
where Cursor's own documentation address now leads, uses the product's new name,
Grok Build. It describes Instant Grep:

- The agent uses it automatically. There is nothing to configure.
- It finds exact text, regular expressions and whole words.
- Its index is built and read on your machine. Paths and code are not uploaded
  to build it, and no embeddings of your code are stored for search.

A match can still be sent to the model. When the agent opens a file to answer
you, that text is part of the request. "The index is local" and "my code never
leaves my machine" are different statements.

For a wide question, an Explore subagent can run many searches in a context of
its own and return a summary.

## A name is not always written where it is used

Say you want to change `formatPrice`, and you ask the agent who uses it:

```ts
// src/money/index.ts
export { formatPrice as price } from './format';

// src/cart/Row.tsx
import { price } from '../money';
price(item.total);
```

A search for `formatPrice` finds `index.ts` and not `Row.tsx`. A careful agent
notices the new name and searches for `price`, which matches hundreds of lines
in a shop. Whether it finds `Row.tsx` depends on the next search it chooses.

## Ask by import when the name changes

An index of imports does not depend on the spelling. Variance
Authority has a command-line tool that an agent can call from its
terminal:

```bash
npm exec -- variance index
npm exec -- variance ask uses --name formatPrice
```

For the two files above, the answer is one importer: `Row.tsx`, which imports it
as `price` and uses it once. To see the lines, add
`--consumer src/cart/Row.tsx` to
[the same command](../orientation.md#choose-the-entrance-from-what-you-have).

If you have also [recorded your tests](../test-level-coverage.md), a second
question is possible: `variance covering --file src/money/format.ts --function
formatPrice` names the test cases that ran the function. No search over source
text can answer that, because it is a fact about a run.

This index has costs that a text search does not. It describes the files as they
were when you ran `variance index`, so run it again after edits. It reads
[a fixed set of languages](../polyglot.md), and a call through a string or a
configuration file is not an import.

## Keep the text search for most questions

Exact search is the right first step for an error message, a CSS class, a
feature flag or anything in YAML and Markdown. It is always current, and it is
already there. For a name that is unique and never renamed, it also finds every
use.

Ask by import before you rename or remove something shared, when a missed file
would break the build of another team.
