---
"@variance-authority/sense": patch
---

`variance ask symbol`, `ask uses`, `ask search` and `ask discover` take each file's package from the packages the code map read at `variance index`, once per question, so a question reads no `package.json` and looks for none above the files it names. When no map answers for the index, because it is missing or was folded for another index, the question is refused and says to run `variance index`; the command line waits for the map `variance index` leaves to finish before it asks, so it is refused only when that map could not be made. Over MCP, a question asked while a new index's map is still being made is refused the same way, where it used to read the manifests itself. A manifest added or edited since the last `variance index` is seen by the next one, as every other answer the index gives is.
