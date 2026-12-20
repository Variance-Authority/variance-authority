---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

Recording stories under jsdom no longer slows the page. The story page watch read each added node's `childNodes` to name it by its text, and jsdom rebuilds a list it handed out on every later insert, so a recorded test that appended rows ran quadratically and `--growth` marked hidden cost only the recorder had added. Under jsdom 31 and older a node is now named by its tag and attributes. The new root `kind` setting switches a recording's features per suite kind: `"kind": { "unit": { "story": { "node-count": true } } }` keeps the text for unit suites, and `VARIANCE_AUTHORITY_FEATURES=story.node-count=on` or `=off` decides one run.
