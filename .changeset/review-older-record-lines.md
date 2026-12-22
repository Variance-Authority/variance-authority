---
'@variance-authority/cli': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched as changed and tested, and could miss the function that was edited.

When the text the record ran over can no longer be found, the review names no function of that file and says so.
