---
'@variance-authority/sense': patch
---

Recording stories under jsdom no longer slows the page. The story page watch read each added node's `childNodes`, and jsdom rebuilds a list it handed out on every later insert, so a recorded test that appended rows ran quadratically and `--growth` marked hidden cost only the recorder had added. Under jsdom the page watch is now off, and a story there carries no `dom` or `page` lines, until jsdom counts a stale list without rebuilding it.
