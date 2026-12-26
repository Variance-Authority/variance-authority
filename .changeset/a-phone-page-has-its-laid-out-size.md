---
"@variance-authority/dom": patch
"@variance-authority/playwright-test": patch
"@variance-authority/vitest-browser": patch
---

`viewportOf` answers the size a page's media queries match. On a phone's page
Chromium's `innerWidth` is something else: 708 on a 412 px screen when the
content is 700 px wide, so a baseline was painted without the page's phone
styles.
