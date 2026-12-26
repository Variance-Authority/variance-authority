# How to add dependency-cruiser rules to a codebase that already breaks them

dependency-cruiser checks the imports in your project against rules you write.
On an old codebase the first rule can report hundreds of errors. This page shows
how its baseline of known violations lets you start today, how to stop the
baseline from growing, and which changes no rule reports.

Written in December 2026 from public sources. dependency-cruiser and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Record the violations you have

Write the rule for the structure you want, then save what breaks it now:

```bash
npx depcruise src --baseline
npx depcruise src --ignore-known
```

The first command writes `.dependency-cruiser-known-violations.json`. You commit
it. The second is the one for CI: it fails on a new violation and prints how
many known ones it ignored. Both options are in the
[command-line reference](https://github.com/sverweij/dependency-cruiser/blob/HEAD/doc/cli.md#--baseline-create-or-update-a-known-violations-baseline);
`--baseline` is the recommended way since version 18.3.

## Keep the file getting smaller

Updating the baseline in full also accepts every new violation. Use another mode
for the regular update:

| `--baseline-mode` | Removes fixed ones | Adds new ones |
| --- | --- | --- |
| `full` | Yes | Yes |
| `shrink-only` | Yes | No |
| `format` | No | No |

With `shrink-only`, a developer who fixes three imports can update the file, and
the same command cannot hide a fourth that they added. Review any pull request
that makes the file longer as a decision, not as a generated change.

## A legal import can still change the structure

A rule judges imports that somebody thought to forbid. Take three packages:

```text
before:  app → cart → money
after:   app → cart → pricing → money
```

`cart` may import `pricing`, so every rule passes. Yet `cart` now needs one more
package below it, and so does everything that uses `cart`.

Variance Authority reports that change without a rule. It numbers
each package by its longest chain of imports, and compares your branch with an
index built at the base commit:

```bash
npm exec -- variance layers --against base.index --format markdown
```

The answer names the packages
[whose own imports moved them to another layer](../boundaries.md#what-a-pull-request-shows)
and any new cycle between packages. A changed layer does not fail the job, so it
is information for the reviewer and not a gate. The command does fail, with exit
code 2, when it cannot compare. CI has to bring `base.index` from the base
commit first, together with
[the two map files kept beside it](../boundaries.md#what-a-pull-request-shows).

## Two kinds of rule files, or one

`variance restrictions` can also
[fail CI on a forbidden import](../boundaries.md#restrictions-say-what-is-not-allowed).
It has no baseline: the first run on an old codebase fails until you fix every
violation or write a rule that allows it. It also does not check imports of
installed packages.

Stay with dependency-cruiser for rules when you need known violations, regular
expressions, or rules about npm packages. `variance layers` can run beside it,
because it reads no rules. It needs a repository with more than one
package.
