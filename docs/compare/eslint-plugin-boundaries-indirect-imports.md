# eslint-plugin-boundaries: rules for elements, and imports it does not join

eslint-plugin-boundaries checks the architecture of a JavaScript or TypeScript
project while you type: you name the kinds of element in your project and say
which may import which. Suppose your packages may import shared helpers, and
helpers may import development tools. Every import is then allowed, and a
published package can still depend on a development tool. This page explains how
the plugin judges one import, and why two allowed imports can together make a
dependency you wanted to forbid.

Written in December 2026 from public sources. eslint-plugin-boundaries and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Two allowed imports, one unwanted dependency

In files, the two imports look like this:

```text
packages/checkout/src/index.ts  →  examples/shared.ts     allowed
examples/shared.ts              →  tools/helper.ts        allowed
```

Every import is correct by itself. But a customer who installs `checkout` now
depends on a development tool, which you never publish. To see why no rule
reports it, look at what the plugin knows when it judges one of these lines.

## How one import is judged

You describe elements in the ESLint settings, for example every folder in
`components/` as a `component` and every folder in `helpers/` as a `helper`. For
each import the plugin builds a
[description of both sides](https://www.jsboundaries.dev/docs/rules/dependencies/):
which element it is from, which it goes to, and whether it imports a value or
only a type. Your policies match on that description.

So the import in `index.ts` is described as a package that uses a shared helper,
and the import in `shared.ts` as a helper that uses a tool, and you allowed
both. ESLint reads one file at a time, and neither file contains the mistake: it
exists only when the two imports are joined.

A silent rule can also have a simpler cause, because three kinds of import are
not judged unless you ask for it:

- imports of installed packages and of Node's own modules, which need
  `checkAllOrigins: true`
- imports of a file that matches no element you described
- imports between two files of the same element

The second is worth checking first when a rule seems to do nothing. A file in a
folder you forgot to describe has no type, so no policy about types can match.

## Forbid the first import, or judge the whole chain

If the folders are described and the rule is still silent, you can forbid the
first import, from `checkout` to the shared helper. That also forbids the
helpers that import nothing else, and those were fine. To keep them, a rule has
to look past the helper, to what the helper itself imports.

Variance Authority checks such rules outside ESLint, over an index of the whole
repository. A rule in `.relations.json` can be `transitive`, so it judges every
file that a package's shipped files arrive at:

```json
[
  { "from": "packages/*", "to": "packages/*", "type": "allowed", "transitive": true },
  { "from": "packages/*", "type": "restricted", "transitive": true,
    "message": "what packages ship stays inside packages" }
]
```

`variance restrictions` then prints the shortest chain, with both imports in one
line:

```text
packages/checkout/src/index.ts → examples/shared.ts → tools/helper.ts: what packages ship stays inside packages (.relations.json); 4 shipped files reach examples/shared.ts
```

Test files are not a starting point, so
[a test may import the tools](../boundaries.md#a-rule-along-the-chain).

The price is time and place. The answer arrives when you or CI run the command,
after `variance index` has read the repository, and not under your cursor. Paths
in the rules are plain JSON, without regular expressions or captured names.

## Which rules stay in eslint-plugin-boundaries

Keep in eslint-plugin-boundaries every rule that one import can break, because
the editor is the best place to learn about it. The plugin's element types
describe a feature-based structure in few lines, and it can also distinguish
types from values.

Add a rule on the chain only for the few promises about a whole package, such as
"what we publish contains no development code". If your build already fails when
a published package includes a file from outside, you do not need it.

The dependency of `checkout` on the helper breaks a promise of that second
kind. Both of its imports follow the rules for elements, so the place to
look for the mistake is the path between the files, not either line.
