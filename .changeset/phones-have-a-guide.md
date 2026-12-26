---
"@variance-authority/playwright": minor
"@variance-authority/playwright-test": patch
"@variance-authority/observe": patch
---

`createHarness` takes `isMobile` and `hasTouch`, so a collector can open its page
as a phone: the viewport meta tag is obeyed and `(pointer: coarse)` matches. The
browser is still Chromium, with its desktop user agent.

The READMEs link the new guide to mobile visual regression testing: one
Playwright test for desktops and phones, a baseline for each device, and a
script that compares native app screenshots.
