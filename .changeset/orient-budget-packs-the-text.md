---
'@variance-authority/cli': minor
'@variance-authority/help': minor
'@variance-authority/mcp': minor
'@variance-authority/sense': minor
---

`ask orient --files <path>:<line> --budget <tokens>` answers with the text around the line

With `--budget`, `orient --files` packs the text to read before an edit at each
line in place of the map: the declaration holding it, its observed callers and
callees, most cases first, then the case with the smallest recorded journey
through it, each as `<path>:<start>-<end>` and its lines, within the budget in
tokens estimated as characters over four. What does not fit is named with its
lines and the tokens it would cost; a declaration larger than the budget is cut
around the asked line, or named when that line alone is larger, and a file
changed since it was indexed or recorded, the case's test file included, gets
no text.
Sense's journeys give each call's last line, and `caseBody` reads the lines of
the `it` declaring a case. The mcp tools' `countOf` reads a whole-number input
under any name, as `limitOf` reads `limit`.
