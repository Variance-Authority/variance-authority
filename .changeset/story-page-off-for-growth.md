---
'@variance-authority/sense': patch
---

`VARIANCE_AUTHORITY_STORY_PAGE=off` turns a story's page watch off in a run recorded in Node, so a run that measures how cost grows keeps no `dom` or `page` lines. The watch reads the document a test changes, and under jsdom 26 those reads made a test's own inserts quadratic, which `--growth` read as hidden cost in the code.
