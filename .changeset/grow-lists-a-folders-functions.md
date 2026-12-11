---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --file <folder>` answers about every function under a folder, a package or the project (`.`): longest first, then by file and line, the first 20 unless `--limit` says how many. Each row gives the function's lines, how many cases of its own package and of other packages ran it, what its stories say it was handed, and how many breaks a kept `proves` verdict judged in it and how many survived. Below the list it counts the functions no story reached, naming the test files whose stories would read the most of them, and the files no `proves` verdict judged, each with a `variance proves` command; `grow` runs nothing. A folder that holds no file a recorded run loaded is refused as a folder, where before it was refused as a file the run never loaded. `grow --file <file>` answers as it did. Sense exports `keptStrength`, which reads the kept `proves` verdicts of a set of files, and `scopeAnswer`, which orders an area's functions.
