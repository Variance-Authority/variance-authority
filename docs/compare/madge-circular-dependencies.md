# Which circular dependencies from Madge you need to fix

`madge --circular` lists the import cycles in a JavaScript or TypeScript
project. The list can be long, and not every cycle in it can break your program.
This page takes one cycle that can, between two files called `a.ts` and `b.ts`,
and uses it to explain how to separate the kinds of cycle, how to configure
Madge for each, and how to choose the import to remove.

Written in December 2026 from public sources. Madge and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Two files that work until `b.ts` loads first

Each of these files imports a value from the other, and this is the kind of
cycle that causes the error people search for:

```ts
// a.ts
import { base } from './b';
export const total = base + 1;

// b.ts
import { total } from './a';
export const base = 10;
export const report = () => total;
```

Whether it fails depends on which file loads first. Load `a.ts` first, and
`b.ts` finishes before `a.ts` reads anything, so it works. Load `b.ts` first,
and `a.ts` runs before `b.ts` has set `base`, so it throws. A new import
somewhere else in the project can change that order, which means that the error
can appear although nobody edited either file.

## The same loop, closed by a weaker import

The error needs both modules to load together, and not every import makes them
do that. So the first thing to ask about a cycle in the list is which kind of
import closes it:

| The cycle is closed by | At run time | Why it can matter |
| --- | --- | --- |
| Normal imports | The modules load together | One of them can read an export before it has a value |
| `import()` | The last import runs later | Usually safe at startup; the files still belong to one group |
| `import type` | Nothing: the import is removed | You cannot split the files into two packages without a cycle |

The two files above are in the first row. A cycle in the third row cannot cause
their error, but it still matters on the day you want to move one of its files
into another package.

## Ask Madge for one kind at a time

To find the cycles of the first kind in a long list, leave out the weaker
imports.
[Madge's README](https://github.com/pahen/madge#readme) documents the options
that do this, and they go in `.madgerc`:

```json
{
  "detectiveOptions": {
    "ts": { "skipTypeImports": true, "skipAsyncImports": true },
    "tsx": { "skipTypeImports": true, "skipAsyncImports": true }
  }
}
```

```bash
npx madge --circular --extensions ts,tsx --ts-config tsconfig.json src
```

What remains is the first kind, and those are the cycles to fix first. When you
plan to move files into a new package, run it again without the options, because
then the other two kinds matter too.

## When a third file joins, one cut may not be enough

With only `a.ts` and `b.ts` in the cycle, removing either import ends it. In a
larger cycle, removing one import may leave a smaller cycle, or the same files
in a longer loop. Suppose `b.ts` also imports `c.ts`, and `c.ts` imports `a.ts`.
Is it still enough to remove the import of `a.ts` from `b.ts`?

In a repository with more than one package, Variance Authority can answer that
before you edit, by looking at the graph without that one import:

```bash
npm exec -- variance index
npm exec -- variance layers --without packages/a/src/b.ts:packages/a/src/a.ts
```

```text
3 files still import each other in a cycle: packages/a/src/a.ts, packages/a/src/b.ts, packages/a/src/c.ts.
```

That cut is not enough, because `b.ts` still reaches `a.ts` through `c.ts`. You
learn [what one cut changes](../boundaries.md#try-a-cut-before-you-make-it)
without moving any code. Without flags, `variance layers` lists the three kinds
of cycle separately in one run.

The answer is about imports only. It does not suggest the best import to remove,
and it does not check that the program works without it, so both of those stay
with you. You also need to run `variance index` again after each edit. In a
repository that is a single package the command has nothing to number and stops
with a message.

## When Madge is all you need

`madge --circular` needs no setup beyond a config file, exits with an error when
it finds a cycle, and can draw the graph. That is enough to keep a project
without cycles clean, and enough for a cycle like the first one here, where the
list names two files and there are only two imports to choose from.

Trying a cut helps when the cycles are old, large and share files, so that you
cannot see from the list which import matters.
