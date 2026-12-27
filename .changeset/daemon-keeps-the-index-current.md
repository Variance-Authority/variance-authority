---
"@variance-authority/cli": minor
"@variance-authority/help": minor
"@variance-authority/mcp": minor
"@variance-authority/sense": minor
---

`variance daemon` keeps the source index current while files change. While it runs, a question from `variance ask` or an MCP server waits until the index covers every change made before it, so an answer right after an edit or a branch switch is right without running `variance index`. It listens to Watchman where Watchman already watches the checkout, and to the operating system's file events otherwise. With no daemon running, questions answer as before.

An update under a Watchman watch no longer slows down when thousands of files change at once.

`variance index --wait` exits `2` when it could not write the questions, the dependency lexicon or the code map, which `variance ask` answers from. It printed the reason and exited `0` before. When a run without `--wait` could not write one of them, the next command that reads them now says why and exits `2`.

`snapshotLine`, which words the line that dates an answer, is now exported by `@variance-authority/sense/source-index` and no longer by `@variance-authority/help`.
