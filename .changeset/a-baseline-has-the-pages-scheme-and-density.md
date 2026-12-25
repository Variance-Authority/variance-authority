---
"@variance-authority/playwright-test": minor
"@variance-authority/dom": minor
"@variance-authority/vitest-browser": patch
---

A baseline is painted in the colour scheme and at the pixel density of the page
the test holds, whether they came from the project, from `test.use`, from a
context the test opened or from `page.emulateMedia`. Before, only the project's
`use` was read, so a spec that set `devices['Pixel 7']` or a dark scheme itself
left a light baseline at 1x. The density is the one the device declares: `2.63`,
where a window answers `2.630000114440918`.

`colorScheme` and `deviceScaleFactor` are no longer fields of the run descriptor
`createVariance` and `observe` take: the page answers for both.

`@variance-authority/dom` exports `viewportOf(document)`, the viewport a
document is laid out in, read from its own window.
