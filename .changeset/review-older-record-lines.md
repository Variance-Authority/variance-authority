---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance review` names the functions a change wrote, at their lines in the working tree, when it reads a record made before the change. Before, it laid the record's old line numbers over the changed file, so lines written above a function named a neighbour the change never touched as changed and tested, and could miss the function that was edited.

When the record's lines have no place in the working tree, because the text it ran over can no longer be found or its cases were cut from another text than its rows, the review names no function of that file and says so. The handover's summary counts such files instead of saying that no function changed.

`variance covering --file` and `variance review` give a function an edit touched the same lines: its own, and not those of a function written against its first or last line. Before, `covering --file` listed such a new function's lines as covered by its neighbour's cases. A function the edit renamed or deleted, or that the file now holds several candidates for, is given no lines of its own. While the file does not parse, or in a language whose functions the reader does not cut, such as Java or Kotlin, no edited function is given any. `variance review` says beside the file, in every format, which function it left out for want of lines, so a short list is not read as a complete one. A recorded function that was deleted, renamed or moved past another can have no place in the file now: the review then says that the record holds it and that it can no longer be found where the record saw it. While the file does not parse, or in a language whose functions the reader does not cut, and the change wrote where the function stood, the review says instead that an edit reached those lines. Neither line says that the function itself was edited.

`variance covering --file` answers `stale`, with `cutApart`, when the record's cases of the file were cut from another text than its rows, and an answer about one `--function` says the same. Before, it printed their old line numbers as places in the file.

The diffs that `review`, `covering`, test selection and the carry of a run's record read are the same under these two git settings as without them. With `diff.interHunkContext` set, a function between two edited ones read as edited, and the record of the cases that ran it was lost when a run landed. With `diff.noprefix` set, an edit between two texts the record holds read as no edit, and a dependency upgraded between the record's commit and the change's base read as not upgraded.

`@variance-authority/sense/change` exports `placeRegions` and `placedModule`, which put a file's recorded regions at their lines in its text now, and a mapped `Placement` holds that text and the hunks that lead to it, as `edit`. `placeInText` is removed: ask `placeInTexts` for the one file. `@variance-authority/sense/cases` exports `placeCases`, which places a case index's lines and says which files it cannot.
