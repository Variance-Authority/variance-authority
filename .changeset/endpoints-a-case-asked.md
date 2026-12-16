---
"@variance-authority/playwright-test": minor
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

A recorded Playwright case keeps the endpoints its pages asked of the application's own origin by `fetch` or XHR, and who answered each: the test's mock, the browser's cache or the server. `variance story --name <case>` lists them when no story was recorded. The method and the path are kept; the origin, query, hash, headers and body never are. A retried case keeps the endpoints of the last attempt that opened a browser context. Only Chromium tells a mock: in WebKit and Firefox it is listed as not known. The list changes no selection, and a record written before this reads as holding none.
