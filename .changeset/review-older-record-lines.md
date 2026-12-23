---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched, and could miss the function that was edited.

`variance review` and `variance covering --file <path> --function <name>` now give a function an edit touched the same lines: its own, and not those of a function written against its first or last line. Before, `--function` could give a branch no case took the lines of the new function. A function the edit renamed or deleted is given no lines, and no edited function is given any while the file does not parse or in a language whose functions the reader does not cut, such as Java or Kotlin. `covering --file` without `--function` lists the same ranges as before. When a file holds two functions of the asked name and an edit leaves either without lines, whether the function differs from the one that ran is said to be not known, and is no longer answered from the other.

`variance review` says beside the file, in every format, which recorded function it left out and why: an edit reached it and its lines are not known, it can no longer be found, a comment leaves it out of the recording and an edit reached it, or the text the record ran over is gone. The handover's summary counts such files instead of saying that no function changed.

`@variance-authority/sense/change` exports `placeRegions` and `placedModule`, which put a file's recorded regions at their lines in its text now. A mapped `Placement` holds that text and the hunks that lead to it, as `edit`.
