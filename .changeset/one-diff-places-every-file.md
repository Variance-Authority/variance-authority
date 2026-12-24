---
"@variance-authority/sense": minor
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`ask grep --test` and `ask symbol --line` place their files' lines at a recording's commit from one `git diff`, where they started one for each file. `ask orient --budget` asks once for the files around each line and once for its case. Placing lines in 800 files took 9.2 s and takes 0.09 s. Only a few hundred names fit on one command line, so more files take a few diffs. Lines between two edits no longer read as edited under git's `diff.interHunkContext` setting.

`linesThen` from `@variance-authority/sense/journeys` takes a list of files with their lines, and returns one answer to a file in that order. It took one file.
