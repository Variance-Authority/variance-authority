---
"@variance-authority/png": patch
---

`diffImage` draws only the picture it returns. Before, when rows were removed between the two images, it also drew and encoded the change sheet and threw it away, so a Playwright screenshot that stopped for review took longer to write.
