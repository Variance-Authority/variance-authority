---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

`variance ask uses` and `docs_uses` name the use lines that no recorded case ran. A row ends with `no case ran line 7`, or with `line 7 is a hole` where a case that could have reached the line stopped first, as `variance covering --line` answers for the same line. So do the rows of a member's uses, such as `Port.send`, and of the JavaScript uses of a Rust export. A line that ran, in a case or as its file loaded, carries no mark. Where a line could not be looked up, the answer closes with the reason. There, and where it marks a line, it also names each recording that did not read. A line written since its file was recorded is one of them, and so is a line of a file no recording holds.

`variance covering --format refs` no longer calls a line `unwalked` in a function that a `variance-disable` comment leaves out of the recording.
