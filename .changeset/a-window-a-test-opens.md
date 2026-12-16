---
"@variance-authority/playwright-test": patch
---

A recorded test that opens a new window, by a link with `target="_blank"` or by
`window.open('/path')`, passes as it does without recording, and what the window
ran is in its record. The recorder used to fail such a test with Playwright's
"Frame for this navigation request is not available".
