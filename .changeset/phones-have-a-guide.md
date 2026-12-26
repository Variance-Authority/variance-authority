---
"@variance-authority/route-collector": minor
"@variance-authority/playwright": minor
"@variance-authority/playwright-test": patch
"@variance-authority/observe": patch
---

`routeCollector` takes `isMobile` and `hasTouch`, so it can open its routes as a
phone does: the viewport meta tag is obeyed and `(pointer: coarse)` matches. The
browser is still Chromium, with its desktop user agent. `createHarness` takes the
same two options.

The READMEs link the new guide to mobile visual regression testing: one
Playwright test for desktops and phones, a baseline for each device, and a
script that compares native app screenshots.
