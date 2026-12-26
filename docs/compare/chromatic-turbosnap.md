# Why Chromatic TurboSnap takes a full rebuild

TurboSnap is the part of Chromatic that snapshots only the stories a commit can
affect, and copies the other results from an earlier build. This page explains
how it chooses, which changes make it snapshot every story, and what a preview
file that imports one component costs you.

Written in December 2026 from public sources. Chromatic and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## From a commit to a list of stories

[TurboSnap](https://www.chromatic.com/docs/turbosnap/) works from two inputs:
the files git reports as changed since the ancestor builds, and the dependency
graph that Webpack or Vite made for your Storybook. It follows the graph from
each changed file to the story files that depend on it. Those stories are
captured. The rest are copied.

The choice is made before any story is rendered. So a captured story can turn
out to look the same as before: the graph shows that a story depends on a file,
and a comment in that file is still a change to it.

## The changes that capture everything

| What changed | Why no story can be left out |
|---|---|
| `.storybook/main` or `.storybook/preview`, or the preview head and body files | They apply to every story |
| A file that `preview` imports, directly or through another file | It is in the dependencies of every story |
| Dependencies in `package.json`, with no valid lockfile to compare | Chromatic cannot find out which package moved |
| A file in the folder given to `--static-dir`, or one matched by `--externals` | The bundler's graph does not show who uses it |
| A browser added to the project | The new browser has no earlier result to copy |

A merge can bring one of these to a branch that never touched it. TurboSnap
takes the changes since both parents of a merge commit, so an edit to
`preview.ts` on `main` captures every story on your branch after you merge
`main` into it.

## One import in the preview file

The second row is the one that is easy to miss. Take this preview file:

```ts
// .storybook/preview.ts
import { withTheme } from '../src/design-system';
```

`src/design-system/index.ts` also exports `Button`, `Table` and `DatePicker`.
The graph now has a path from `DatePicker.tsx` through the index file to the
preview, and from the preview to every story. An edit to `DatePicker` can
capture them all.

The repair is to import the decorator from its own file, and to check that this
file does not import the index either. Chromatic's
[TurboSnap best practices](https://www.chromatic.com/docs/turbosnap/best-practices/)
also cover decorators that only some stories need: apply them in those story
files, and the preview no longer depends on them.

## Choosing by what the story rendered

Variance Authority asks a different question about the same
edit. The approved image of each story is stored with the list of components
that were on the page. A run [skips a story whose list has none of the changed
components](../start-storybook.md), so the edit to `DatePicker` leaves out the
stories that never rendered one, even though the preview imports the index file.

This also has changes it cannot narrow, and some are the same as above:

- a decorator component that wraps every story is on every list;
- a story with no approved image always runs;
- a stylesheet or a token file is not a component. A change to one runs the whole
  suite, unless you set [`source.relations`](../selecting.md#the-expensive-row-and-what-retires-it),
  which makes the run read which file imports which;
- you have to name the preview file in the [`before` list of the
  configuration](../changes-before-and-beyond.md#how-a-change-before-reach-is-declared),
  so that an edit to it runs every story.

You also need stored images from an earlier run, and component names are read
from React only.

## Keep TurboSnap when

- **Your full rebuilds have a cause you can remove.** A direct import in the
  preview file is less work than a second tool.
- **Your components are not React.** TurboSnap uses the bundler's graph, which
  does not depend on the framework.
- **You use the rest of Chromatic**: hosted browsers, and a review page where
  designers approve changes without a checkout.
- **Your stories are few.** Then capturing all of them costs little, by any
  method.
