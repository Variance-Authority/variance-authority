---
'@variance-authority/cli': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched, and could miss the function that was edited.

It takes those lines from the same placement as `variance covering`. Where the change wrote what may be code of a recorded function whose lines the record cannot place, `review` says so beside the file, in every format, with the function's name and why. The same holds for a part of a function, or of a module's top level, that no case ran: the handover no longer counts that function as reached throughout. The handover's summary counts such files instead of saying that no function changed.
