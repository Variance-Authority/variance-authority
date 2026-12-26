# How to add dependency-cruiser rules to a codebase that already breaks them

dependency-cruiser checks the imports in your project against rules you write,
and on an old codebase the first rule can report hundreds of errors. Its
baseline of known violations lets you start today anyway. This page shows how to
record one, how to stop it from growing, and which changes no rule reports.

Imagine a pull request to such a codebase that fixes three of the old forbidden
imports, adds a fourth that is new, and makes the package `cart` import the
package `pricing`, which every rule allows. The question is what CI and the
reviewer get to see of each.

Written in December 2026 from public sources. dependency-cruiser and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Record the violations you have

Before that pull request can be judged, the old errors have to be told apart
from the new ones. So write the rule for the structure you want, and then save
what breaks it now:

```bash
npx depcruise src --baseline
npx depcruise src --ignore-known
```

The first command writes `.dependency-cruiser-known-violations.json`, which you
commit. The second is the one for CI: it fails on a new violation and prints how
many known ones it ignored, so the fourth import fails the job while the
hundreds before it do not. Both options are in the
[command-line reference](https://github.com/sverweij/dependency-cruiser/blob/HEAD/doc/cli.md#--baseline-create-or-update-a-known-violations-baseline);
`--baseline` is the recommended way since version 18.3.

## Keep the file getting smaller

The three fixed imports are still in the committed file until somebody updates
it. Updating the baseline in full would remove them, but it would also accept
the fourth, because a full update accepts every new violation. So use another
mode for the regular update:

| `--baseline-mode` | Removes fixed ones | Adds new ones |
| --- | --- | --- |
| `full` | Yes | Yes |
| `shrink-only` | Yes | No |
| `format` | No | No |

With `shrink-only`, the three fixed imports leave the file, and the same command
cannot hide the fourth. Review any pull request that makes the file longer as a
decision, not as a generated change.

## A legal import can still change the structure

That leaves the import nobody forbade. A rule judges only the imports that
somebody thought to forbid, and this one passes every rule, because `cart` may
import `pricing`. Here is what it does to the packages around it:

```text
before:  app → cart → money
after:   app → cart → pricing → money
```

`cart` now needs one more package below it, and so does everything that uses
`cart`.

Variance Authority reports that change without a rule. It numbers each package
by its longest chain of imports, and compares your branch with an index built at
the base commit:

```bash
npm exec -- variance layers --against base.index --format markdown
```

The answer names the packages
[whose own imports moved them to another layer](../boundaries.md#what-a-pull-request-shows),
which here is `cart`, and any new cycle between packages. A changed layer does
not fail the job, so it is information for the reviewer and not a gate. The
command does fail, with exit code 2, when it cannot compare, and CI has to bring
`base.index` from the base commit first, together with
[the two map files kept beside it](../boundaries.md#what-a-pull-request-shows).

## Whose rules to use on an old codebase

Variance Authority has rules too: `variance restrictions` can also
[fail CI on a forbidden import](../boundaries.md#restrictions-say-what-is-not-allowed).
But it has no baseline, so on an old codebase the first run fails until you fix
every violation or write a rule that allows it. It also does not check imports
of installed packages.

Stay with dependency-cruiser for rules when you need known violations, regular
expressions, or rules about npm packages. `variance layers` can run beside it,
because it reads no rules, although it needs a repository with more than one
package.

With both tools beside each other, the three fixed imports leave the baseline
when it is updated with `shrink-only`, and the fourth fails the job. The import
of `pricing` still passes, but the reviewer can now see that it moved `cart`.
