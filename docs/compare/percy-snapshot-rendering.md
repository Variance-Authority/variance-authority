# Why a Percy snapshot looks different from your browser

A page can have the right font in your test and a fallback font in its Percy
snapshot, because Percy does not upload a picture from your test. It uploads the
page's DOM and its assets, and renders them again in its own browsers. This page
follows a snapshot through those steps, to find where a font, an image or a
hover state can be lost on the way.

Written in December 2026 from public sources. Percy and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What happens between your test and the image

Percy documents
[the SDK workflow](https://www.browserstack.com/docs/percy/integrate/percy-sdk-workflow),
and in short it has four steps:

1. **In your test's browser**, the SDK turns the DOM into text. It includes what
   HTML alone would lose, such as form values, styles added by script, and
   canvas elements, which become images.
2. **On your CI machine**, Percy opens that text in a Chromium of its own and
   notes every file the page requests. This is asset discovery.
3. The DOM and the files are uploaded.
4. **In Percy's infrastructure**, each browser you enabled renders the page and
   takes the screenshot.

So the browser that showed you the right font never makes the image. That is why
adding Safari does not make your CI job longer, and it is also why a page that
looked correct in the test can look wrong in the review. A font file has to be
found in the second step to be there for the fourth.

## Which step lost the font

A fallback font therefore points to discovery, and other differences point to
other steps in the same way:

| What you see | The likely step |
|---|---|
| A fallback font, or an empty image | Discovery. The file was not requested, or only your machine can open it |
| An image far down the page is missing | Discovery. The page loads it on scroll |
| A menu that opens on hover is closed | The DOM. Hover belongs to the pointer and is not in the markup |
| An empty `iframe` | The DOM. The frame is on another origin, which the SDK cannot read |
| Text a little wider or narrower | The final render. Another operating system draws the font |

For the first two rows you can watch discovery itself. Run the test command
through `npx percy exec --debug -- <command>`, which performs discovery and
prints each request without creating a build, and look for your font among them.
The [list of common issues](https://www.browserstack.com/docs/percy/troubleshoot/percy-common-faqs)
has the setting for each case.

The last row is also about a font, but it is not a defect. Percy's
[cross-browser page](https://www.browserstack.com/docs/percy/project-settings/cross-browser)
explains that Chrome, Firefox and Edge render on Linux, with the fonts of that
system, so the image to compare with is an earlier Percy image, not your screen.

## If the machine that draws the font were yours

Rendering a stored document later is a good design, because one capture can be
painted many times, and Variance Authority has a similar step: a
[render document](../compare-visual-review.md#32-capture-material-rendering-placement-and-which-engine-paints),
which is painted on your machine or on a render server you host.

The practical difference is who owns the last step. Here you choose the
renderer's operating system and install its fonts. The baseline records the
engine, platform, scale and fonts that painted it, so when a later image comes
from a different machine, the report names the field that changed next to the
pixels.

The cost is that the renderer becomes your work. Chromium, Firefox and WebKit
can paint, but you install and update them, and Firefox and WebKit text matches
only when the same machine or container paints both images. Owning the renderer
does not bring the missing files along either: a document that still loads files
from your server needs that server while it is painted. And hover is lost here
for the same reason as in Percy, unless the picture is
[taken in the test's own page](../replacing.md#alongside-expectpagetohavescreenshot).

## When Percy's browsers are the reason to stay

The last step is better left with Percy in these cases:

- **You need Safari or Edge themselves.** WebKit on a Linux machine is not
  Safari, and Variance Authority has no managed browsers to offer.
- **You need a named operating system.** Percy can capture on one through
  BrowserStack Automate.
- **Nobody on your team wants to own a render server**, its fonts and its
  updates.

As for the fallback font, it is no reason to change tools, because a different
renderer would need the same file. Repair discovery first. If the text is then
still a little wider than on your screen, the likely reason is no longer a
missing file but another operating system drawing the font.
