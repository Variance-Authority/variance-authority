---
'@variance-authority/route-collector': patch
---

A route that the server answers with a status of 400 or above is listed as not observed, and its reason names the status and the address. The error page is not photographed, so `variance accept` cannot store it as a baseline.

Two routes that differ only after the `#` are now each loaded. Before, the second was read from the page the first had left, so its baseline can change once.

A run no longer waits without end when the browser never reports a loaded page as idle, which Chromium on Linux can do. After half a second the collector asks for a background task instead, which runs when the page has no other task queued. A page that still has other tasks queued is waited for, as before.
