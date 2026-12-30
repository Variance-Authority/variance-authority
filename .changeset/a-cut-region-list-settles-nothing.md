---
'@variance-authority/report': patch
'@variance-authority/cli': patch
'@variance-authority/mcp': patch
---

A subject whose region list the run cut short no longer counts as settled by a shape, since `variance accept --shape` refuses it. The HTML report, the pull request comment, `variance ask changes` and `variance adjudicate` leave it out of the count, and offer the command only when the shape settles another subject. The first three say that the run did not record every region there. A `Change` from `clusterChanges` lists such subjects in `cut`, and those where something else moved in `mixed`; `NOT_WHOLE` holds the words for both reasons.
