# Lost Pixel has shut down: what to keep and where it can go

The Lost Pixel team announced in April 2026 that it was joining Figma and
closing the product. The open-source repository is archived. This page lists the
four parts of a Lost Pixel set-up, what to save from each, and which tools can
take each part over.

Written in December 2026. The tools named here as replacements,
[Variance Authority](../README.md) included, keep changing, so check their
current documentation before you choose one.

## What has stopped, and what still runs

According to
[the team's announcement](https://lost-pixel.com/blog/lost-pixel-team-is-joining-figma),
the hosted platform is being closed. The code is still
[on GitHub](https://github.com/lost-pixel/lost-pixel), but it is read-only: no
fixes, and no support for new browser versions.

If you used only the open-source tool, your job does not stop on a certain day.
It uses your own CI and your own files. You have time to choose. If you used the
hosted platform, save your baselines first.

## Part 1: the list of pages

This is the most valuable part, and it is all in `lostpixel.config.ts`.

| In your config | What it becomes |
|---|---|
| `storybookShots` | Nothing to convert. Any Storybook tool reads the built Storybook |
| `pageShots.pages` | One Playwright test for each `path`, or a list of URLs |
| `breakpoints` | One viewport for each width |
| `customShots` | Images that you already make. A tool that compares files, such as reg-suit, can take them |

`ladleShots` needs a check, because few tools read Ladle directly. Its stories
have URLs, so you can treat them as pages.

## Part 2: the baseline images

With the open-source tool they are PNG files in
[`.lostpixel/baseline/`](https://docs.lost-pixel.com/user-docs/setup/project-configuration/baseline-images).
Keep them as a record of what was approved, but do not plan to compare with
them. Another tool uses another browser version, and text will differ on nearly
every image.

Make the change in this order instead:

1. Choose a commit on `main` where Lost Pixel passes.
2. Create the new tool's baselines from that same commit.
3. Look at a few pairs, old and new, to check that the new tool captures the
   same thing.
4. Remove Lost Pixel in the next pull request.

## Part 3: masks and thresholds

Copy each `mask` selector. Playwright's `mask` option takes locators, so they
convert one to one.

Read each `threshold` before you copy it. In Lost Pixel, a value below 1 is a
part of the image, and 1 or more is [a number of
pixels](https://docs.lost-pixel.com/user-docs/recipes/general-recipes/thresholds).
Playwright has two options for this: `maxDiffPixelRatio` and `maxDiffPixels`.
Its own `threshold` is something else, the allowed colour difference of one
pixel.

## Part 4: who says yes

The open-source tool updated baselines through a command or a CI job, and a
person merged the pull request. Nearly every tool can do that.

The hosted platform also had a page where a reviewer approved or rejected each
image. This is the part that limits your choice:

- **Your reviewers do not use git.** Choose a hosted review service. Several
  exist, and
  [our comparison of the category](../compare-visual-review.md) describes them.
- **Your reviewers are developers.** `toHaveScreenshot` with images in git is
  the smallest replacement, and adds no new company to depend on.
- **You want approval in the pull request, on your own storage.**
  Variance Authority can
  [accept by a tick in the comment](../placement.md#who-accepts-a-change), or
  through a review service that you host.

## What changes if you choose the last one

A mask becomes [an ignore rule](../ignores.md#by-place--a-selector) with a
reason, and a threshold has no equivalent. A small difference is reported until
somebody accepts it, ignores it, or removes its cause. Expect to spend the first
days on fonts, clocks and animations that a threshold used to hide.

In return, a difference comes with
[the component and file it came from](../attribution.md#which-component), if you
use React. You run the browsers and the storage yourself, as you did with the
open-source tool. If your thresholds are high and your team is happy with them,
Playwright is the closer replacement.
