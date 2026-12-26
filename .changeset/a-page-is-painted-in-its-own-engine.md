---
"@variance-authority/playwright-test": minor
---

A page is painted in the engine the test opened it in. Before, a project with
`browserName: 'webkit'` or a device such as `devices['iPhone 15']` read the page
in WebKit, painted it in Chromium, and filed the baseline as `-chromium`.

Baselines of WebKit and Firefox projects are now named `-webkit` and `-firefox`,
so the first run reports those subjects as `new`: accept them and delete the
`-chromium` files the same projects wrote. Chromium projects keep their
baselines.
