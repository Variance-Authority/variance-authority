---
"@variance-authority/playwright-test": minor
---

A page is painted in the engine the test opened it in. Before, a project with
`browserName: 'webkit'` or a device such as `devices['iPhone 15']` read the page
in WebKit, painted it in Chromium, and filed the baseline as `-chromium`.

A WebKit project's first run compares the new image with the baseline Chromium
painted, and names the engine as the cause of what moved. Review and accept once.
Under the default path the accepted baseline is named `-webkit`, and the
`-chromium` one stays on disk: delete it only when no Chromium project uses it.
Chromium projects keep their baselines. Firefox takes the same path, and no test
runs it.
