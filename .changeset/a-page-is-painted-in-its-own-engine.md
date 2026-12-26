---
"@variance-authority/playwright-test": minor
---

A page is painted in the engine the test opened it in. Before, a project with
`browserName: 'webkit'` or a device such as `devices['iPhone 15']` read the page
in WebKit, painted it in Chromium, and filed the baseline as `-chromium`.

Under the default path, a WebKit project's baselines are now named `-webkit`, so
the first run reports those subjects as `new`. Under a path without `{engine}`
the file stays, and the first run compares it and names the engine as the cause.
Review and accept them once. Chromium projects keep their baselines. Firefox
takes the same path, and no test runs it.
