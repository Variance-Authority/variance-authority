---
"@variance-authority/sense": patch
---

`variance ask symbol`, `ask uses`, `ask search` and `ask discover` take each file's package from the packages the code map read at `variance index`, once per question, so a question reads no `package.json` and looks for none above the files it names. A checkout whose map is missing or was folded for another index reads the manifests above its indexed files once per question, where each reader used to read them again. A manifest added or edited since the last `variance index` is seen by the next one, as every other answer the index gives is.
