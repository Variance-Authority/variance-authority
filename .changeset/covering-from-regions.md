---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance covering` answers from the recorded regions alone, for a file, a line, a function or a change. Code between `variance-disable` and `variance-enable` is in no region of its own, so the tests that entered the code around it answer for it, as `select` already runs them. `covering` no longer says such code is left out, and its JSON has no `leftOut`. Before, an edit that joined such a function to the one below it made `covering` say that the tested function was left out. `variance grow --file` still names the lines a comment leaves out, and a comment without its other half.

`variance covering --since` says that a changed region ran only while its module loaded, counts it apart, and names the tests that loaded it, or says that they are not listed or that nothing names them. Before, it said that no case covered the region.

`variance covering --file <path>`, with `--function <name>` or without, gives a function an edit touched its own lines, and not those of a function written against its first or last line. Before, it could give a branch no case took the lines of the new function, and list the new function's lines under the edited one's cases. A function the edit renamed or deleted is given no lines, and no edited function is given any while the file does not parse or in a language whose functions the reader does not cut, such as Java or Kotlin. `covering --file` lists the lines of a function it cannot place under `unknown`, with why, and under no case, and `--line` and `--function` do the same for such a line and for a part no case ran. A part no case ran keeps its own lines when the edit splits the line it shared with another. A line written against the first or last line of a part that closes on no line of its own, such as the rest of a body after an early return, is in that part. Code an edit carried unchanged from one function into another is not known, whether the file, the function or the line is asked. A function written since the run is no longer listed as code the module ran while loading. When a file holds two functions of the asked name and an edit leaves either without lines, whether the function differs from the one that ran is said to be not known.

`variance covering --file <path> --format refs` names the lines written since the run, as the other formats do. Before, it left them out.

`variance coverage`, `variance grow` and `covering`'s comparison with another record read a region as the same one when an edit only wrote a line against its first or last line. Before, they read it as one region deleted and another written.

`@variance-authority/sense/change` exports `placeRegions`, with its answer's type `PlacedRegions`, and `placedModule`, which put a file's recorded regions at their lines in its text now. A mapped `Placement` holds that text and the hunks that lead to it, as `edit`. `@variance-authority/sense/cases` exports `regionAddresses`, the address a record names each region of a module by. `@variance-authority/sense/grow-area` no longer exports `meetsLeftOut`.
