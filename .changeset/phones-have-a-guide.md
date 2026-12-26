---
"@variance-authority/playwright-test": minor
"@variance-authority/observe": patch
---

The READMEs link the new guide to mobile visual regression testing: one
Playwright test for desktops and phones, a baseline for each device, and a
script that compares native app screenshots.

`@variance-authority/playwright-test` exports `acquireFrom(page, locator, request)`,
which reads an element through the page agent, for a collector that opens its
own Playwright pages.
