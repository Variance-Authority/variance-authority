# eslint-plugin-boundaries: rules for elements, and imports it does not join

eslint-plugin-boundaries checks the architecture of a JavaScript or TypeScript
project while you type. You name the kinds of element in your project and say
which may import which. This page explains how it judges an import, and why two
allowed imports can together make a dependency you wanted to forbid.

Written in December 2026 from public sources. eslint-plugin-boundaries and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## How one import is judged

You describe elements in the ESLint settings, for example every folder in
`components/` as a `component` and every folder in `helpers/` as a `helper`. For
each import the plugin builds a
[description of both sides](https://www.jsboundaries.dev/docs/rules/dependencies/):
which element it is from, which it goes to, and whether it imports a value or
only a type. Your policies match on that description.

Three kinds of import are not judged unless you ask for it:

- imports of installed packages and of Node's own modules, which need
  `checkAllOrigins: true`
- imports of a file that matches no element you described
- imports between two files of the same element

The second is worth checking first when a rule seems to do nothing. A file in a
folder you forgot to describe has no type, so no policy about types can match.

## Two allowed imports, one unwanted dependency

Suppose your packages may import shared helpers, and helpers may import
development tools:

```text
packages/checkout/src/index.ts  →  examples/shared.ts     allowed
examples/shared.ts              →  tools/helper.ts        allowed
```

Every import is correct by itself. But a customer who installs `checkout` now
depends on a development tool, which you never publish. ESLint reads one file at
a time, and neither file contains the mistake.

You can forbid the first import. That also forbids the helpers that import
nothing else, and those were fine.

## A rule about the whole chain

Variance Authority checks rules outside ESLint, over an index of
the whole repository. A rule in `.relations.json` can be `transitive`, so it
judges every file that a package's shipped files arrive at:

```json
[
  { "from": "packages/*", "to": "packages/*", "type": "allowed", "transitive": true },
  { "from": "packages/*", "type": "restricted", "transitive": true,
    "message": "what packages ship stays inside packages" }
]
```

`variance restrictions` then prints the shortest chain:

```text
packages/checkout/src/index.ts → examples/shared.ts → tools/helper.ts: what packages ship stays inside packages (.relations.json); 4 shipped files reach examples/shared.ts
```

Test files are not a starting point, so
[a test may import the tools](../boundaries.md#a-rule-along-the-chain).

The price is time and place. The answer arrives when you or CI run the command,
after `variance index` has read the repository, and not under your cursor. Paths
in the rules are plain JSON, without regular expressions or captured names.

## Divide the rules between them

Keep in eslint-plugin-boundaries every rule that one import can break. The
editor is the best place to learn about it, and its element types describe a
feature-based structure in few lines. It can also distinguish types from values.

Add a rule on the chain only for the few promises about a whole package, such as
"what we publish contains no development code". If your build already fails when
a published package includes a file from outside, you do not need it.
