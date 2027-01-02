---
'@variance-authority/dom': patch
'@variance-authority/playwright-test': patch
'@variance-authority/storybook-collector': patch
'@variance-authority/route-collector': patch
'@variance-authority/presentation': patch
'@variance-authority/core': patch
'@variance-authority/session': patch
---

A page whose styles declare many custom properties is captured faster. The browser lists every custom property in scope on every element, and a capture used to carry them all, although tokens are read from the rules that matched. A capture no longer carries them, and lists the property names once instead of once per element. Snapshots do not change, so no baseline needs to be accepted again.

On the Vite guide the capture is 9 million characters instead of 29, and on Wikipedia's article on software testing 39 million instead of 93. A page without custom properties gains only the faster listing.
