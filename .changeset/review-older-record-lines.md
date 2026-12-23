---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched, and could miss the function that was edited.

`variance review` and `variance covering --file <path>`, with `--function <name>` or without, now give a function an edit touched the same lines: its own, and not those of a function written against its first or last line. Before, `covering` could give a branch no case took the lines of the new function, and list the new function's lines under the edited one's cases. A function the edit renamed or deleted is given no lines, and no edited function is given any while the file does not parse or in a language whose functions the reader does not cut, such as Java or Kotlin. `covering --file` lists the lines of a function it cannot place under `unknown`, with why, and under no case, and with `--function` does the same for a part no case ran. It no longer lists a function written since the run as code the module ran while loading. When a file holds two functions of the asked name and an edit leaves either without lines, whether the function differs from the one that ran is said to be not known, and is no longer answered from the other.

`variance review` says beside the file, in every format, which recorded functions it left out and why, the first few by name and the rest by count: an edit reached it and its lines are not known, it can no longer be found, a comment leaves it out of the recording and an edit reached it, or the text the record ran over is gone. It says too when an edit rewrote a part of a function that no case ran, and the handover no longer counts that function as reached. The handover's summary counts such files instead of saying that no function changed.

`@variance-authority/sense/change` exports `placeRegions` and `placedModule`, which put a file's recorded regions at their lines in its text now. A mapped `Placement` holds that text and the hunks that lead to it, as `edit`.
