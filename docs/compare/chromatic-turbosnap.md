# Why Chromatic TurboSnap takes a full rebuild

TurboSnap is the part of Chromatic that snapshots only the stories a commit can
affect, and copies the other results from an earlier build. Even so, an edit to
one date picker can make it snapshot every story, because of a single import in
the Storybook preview file. This page explains how TurboSnap chooses, why that
import matters, and which other changes lead to a full rebuild.

Written in December 2026 from public sources. Chromatic and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The preview file that imports a theme

This preview file takes one thing from the design system, a decorator:

```ts
// .storybook/preview.ts
import { withTheme } from '../src/design-system';
```

The import names only `withTheme`, but it goes through
`src/design-system/index.ts`, which also exports `Button`, `Table` and
`DatePicker`. To see why that matters when somebody edits `DatePicker`, we need
to know what TurboSnap looks at.

[TurboSnap](https://www.chromatic.com/docs/turbosnap/) works from two inputs:
the files git reports as changed since the ancestor builds, and the dependency
graph that Webpack or Vite made for your Storybook. It follows the graph from
each changed file to the story files that depend on it, captures those stories
and copies the rest.

In our example the graph has a path from `DatePicker.tsx` through the index file
to the preview, and from the preview to every story, so an edit to `DatePicker`
can capture them all. A captured story can still turn out to look the same as
before, because the choice is made before any story is rendered: the graph shows
that a story depends on a file, and even a comment in that file is a change to
it.

## Cutting the path from DatePicker to every story

Since the path goes through the index file, the repair is to import the
decorator from its own file, and to check that this file does not import the
index either. If only some stories need the decorator, there is another way,
which Chromatic's
[TurboSnap best practices](https://www.chromatic.com/docs/turbosnap/best-practices/)
also cover: apply it in those story files, and the preview no longer depends on
it.

## When the preview import is not the cause

A file that `preview` imports is the cause that is easy to miss, but it is one
of several changes that make TurboSnap capture everything:

| What changed | Why no story can be left out |
|---|---|
| `.storybook/main` or `.storybook/preview`, or the preview head and body files | They apply to every story |
| A file that `preview` imports, directly or through another file | It is in the dependencies of every story |
| Dependencies in `package.json`, with no valid lockfile to compare | Chromatic cannot find out which package moved |
| A file in the folder given to `--static-dir`, or one matched by `--externals` | The bundler's graph does not show who uses it |
| A browser added to the project | The new browser has no earlier result to copy |

The change does not even have to be yours, because a merge can bring one of
these to a branch that never touched it. TurboSnap takes the changes since both
parents of a merge commit, so an edit to `preview.ts` on `main` captures every
story on your branch after you merge `main` into it.

## The same edit, chosen by what each story rendered

The graph answers which stories depend on `DatePicker.tsx`. Variance Authority
asks a different question about the same edit: which stories had a `DatePicker`
on the page. It can answer because the approved image of each story is stored
with the list of components that were on the page, and a run
[skips a story whose list has none of the changed
components](../start-storybook.md). So the edit to `DatePicker` leaves out the
stories that never rendered one, even though the preview imports the index file.

The answer depends on those lists, so you need stored images from an earlier
run, and component names are read from React only. There are also changes that
this does not narrow, and some are the same as above:

- a decorator component that wraps every story is on every list;
- a story with no approved image always runs;
- a stylesheet or a token file is not a component. A change to one runs the whole
  suite, unless you set [`source.relations`](../selecting.md#the-expensive-row-and-what-retires-it),
  which makes the run read which file imports which;
- you have to name the preview file in the [`before` list of the
  configuration](../changes-before-and-beyond.md#how-a-change-before-reach-is-declared),
  so that an edit to it runs every story.

## Keep TurboSnap when

- **Your components are not React.** TurboSnap uses the bundler's graph, which
  does not depend on the framework.
- **You use the rest of Chromatic**: hosted browsers, and a review page where
  designers approve changes without a checkout.
- **Your stories are few.** Then capturing all of them costs little, by any
  method.
- **Your full rebuilds have a cause you can remove.** A direct import in the
  preview file is less work than a second tool.

The preview file above is a case of that last kind. Its import names one
decorator, but in the graph it is a path from everything the index file exports
to every story, and that is how an edit to `DatePicker` can capture stories that
never render one.
