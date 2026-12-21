---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance story --amplifiers` nests a recursion as it ran: a story records where each call returned, so a scan under a recursive walk is named on the function that called it, not on the frame above. A recorded story is larger.
