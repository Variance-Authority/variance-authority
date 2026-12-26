# Lost Pixel has shut down: what to keep and where it can go

The Lost Pixel team announced in April 2026 that it was joining Figma and
closing the product, and the open-source repository is archived. What stays with
you is a `lostpixel.config.ts`, a set of baseline images, and a way of approving
them. For each part of that set-up, this page says what to save and which tools
can take it over.

Written in December 2026. The tools named here as replacements,
[Variance Authority](../README.md) included, keep changing, so check their
current documentation before you choose one.

## How long you can stay on Lost Pixel

That depends on which Lost Pixel you used. According to
[the team's announcement](https://lost-pixel.com/blog/lost-pixel-team-is-joining-figma),
the hosted platform is being closed, so if your baselines are there, save them
before you do anything else.

If you used only the open-source tool, your job does not stop on a certain day,
because it uses your own CI and your own files. The code is still
[on GitHub](https://github.com/lost-pixel/lost-pixel), but it is read-only: no
fixes, and no support for new browser versions. You can stay on it while you
choose, which leaves time to look at what you would be moving.

## The list of pages in `lostpixel.config.ts`

Start with the config, because the most valuable part of the set-up is all in
this one file: the list of what to photograph.

| In your config | What it becomes |
|---|---|
| `storybookShots` | Nothing to convert. Any Storybook tool reads the built Storybook |
| `pageShots.pages` | One Playwright test for each `path`, or a list of URLs |
| `breakpoints` | One viewport for each width |
| `customShots` | Images that you already make. A tool that compares files, such as reg-suit, can take them |

The entry to check is `ladleShots`, because few tools read Ladle directly. Its
stories have URLs, though, so you can treat them as pages.

## The images in `.lostpixel/baseline/`

If the list of pages can move, it is natural to want to move the pictures of
those pages too. With the open-source tool they are PNG files in
[`.lostpixel/baseline/`](https://docs.lost-pixel.com/user-docs/setup/project-configuration/baseline-images),
and they are worth keeping as a record of what was approved. Do not plan to
compare with them, though: another tool uses another browser version, and text
will differ on nearly every image.

What you can carry over is the approved state of the code, and this order does
it:

1. Choose a commit on `main` where Lost Pixel passes.
2. Create the new tool's baselines from that same commit.
3. Look at a few pairs, old and new, to check that the new tool captures the
   same thing.
4. Remove Lost Pixel in the next pull request.

## A `mask` can be copied, a `threshold` has to be read

The images stay behind, but the settings they were compared with can come with
you. Copy each `mask` selector as it is: Playwright's `mask` option takes
locators, so they convert one to one.

A `threshold` looks just as easy to copy, but the same word means different
things in the two tools. In Lost Pixel, a value below 1 is a part of the image,
and 1 or more is [a number of
pixels](https://docs.lost-pixel.com/user-docs/recipes/general-recipes/thresholds).
Playwright splits these into two options, `maxDiffPixelRatio` and
`maxDiffPixels`, while its own `threshold` is something else: the allowed colour
difference of one pixel. So read each number first, and then choose the option
it belongs to.

## Who says yes to a new image

The parts so far are files and settings. The part that limits your choice is the
last one, the person who approves a change. The open-source tool updated
baselines through a command or a CI job, and a person merged the pull request,
which nearly every tool can do. The hosted platform also had a page where a
reviewer approved or rejected each image, so your choice depends on who your
reviewers are and where they should approve:

- **Your reviewers do not use git.** Choose a hosted review service. Several
  exist, and
  [our comparison of the category](../compare-visual-review.md) describes them.
- **Your reviewers are developers.** `toHaveScreenshot` with images in git is
  the smallest replacement, and adds no new company to depend on.
- **You want approval in the pull request, on your own storage.**
  Variance Authority can
  [accept by a tick in the comment](../placement.md#who-accepts-a-change), or
  through a review service that you host.

## The same config under Variance Authority

If you choose the last of these three, your `mask` and `threshold` lines are
treated differently. A mask becomes [an ignore rule](../ignores.md#by-place--a-selector)
with a reason, but a threshold has no equivalent: a small difference is reported
until somebody accepts it, ignores it, or removes its cause. Expect to spend the
first days on fonts, clocks and animations that a threshold used to hide.

In return, a difference comes with
[the component and file it came from](../attribution.md#which-component), if you
use React. You run the browsers and the storage yourself, as you did with the
open-source tool.

So look at your `threshold` lines before you decide. If they are high and your
team is happy with them, Playwright is the closer replacement, because it has an
option for each of them.
