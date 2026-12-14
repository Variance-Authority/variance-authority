---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --file <folder>` grades each function from the record: `F` when no case entered it, `E` when its own region was entered, `D` when half its regions were, `C` when every one was, with the one requirement it still misses and the lines no case entered. A module, a folder and the project are graded by the median of the level below, the lower of two middle grades, each with the count of functions at every grade. `--target <grade>` lists only the scopes below that grade, worst first.
