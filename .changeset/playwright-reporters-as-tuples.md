---
"@variance-authority/playwright-test": patch
---

`withTestSelection` hands Playwright every reporter as a tuple, so a configuration that sets no `reporter`, or names one as a string such as `'dot'`, no longer stops with "config.reporter[0] must be a tuple".
