---
"@variance-authority/cli": minor
---

`variance ask describe --subject <id> --element <name>` prints what the baseline and the run each recorded of one element of a changed subject: computed styles, the sheet and selector behind each, the custom properties they used, attributes, role, name and text. An element is named by its component, tag, role, accessible name, text, attribute value or path, and is one row on both sides when it only changed position. `--limit` and `--offset` page through every element. A run now leaves the baseline's record beside the report, so the answer stays the same after the change is accepted. The `variance-authority` skill explains how to read the rows and what they cannot tell. A question a report's answer refuses is now said in one line, without a stack trace.
