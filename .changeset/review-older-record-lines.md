---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched as changed and tested, and could miss the function that was edited. A function the change edited keeps its own lines when another was written against its first or last line.

When the record's lines have no place in the working tree, because the text it ran over can no longer be found or its cases were cut from another text than its rows, the review names no function of that file and says so. The handover's summary counts such files instead of saying that no function changed.

`@variance-authority/sense/change` exports `matchedThrough`, which pairs the regions of a file's record with those of its text now, and a mapped `Placement` holds the `hunks` it was mapped through.
