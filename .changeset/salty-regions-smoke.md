---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

Recording stories under jsdom no longer slows the page. The story page watch read each added node's `childNodes` to name it by its text, and jsdom rebuilds a list it handed out on every later insert, so a recorded test that appended rows ran quadratically and `--growth` marked hidden cost only the recorder had added. Under jsdom a node is now named by its tag and attributes. `"support": { "jsdom-node-count": true }` in the root `variance.config.json`, or `VARIANCE_AUTHORITY_SUPPORT=jsdom-node-count`, keeps the text.
