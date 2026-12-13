---
"@variance-authority/sense": patch
---

The Node recorder attributes compiled workspace modules to the authored source
when their source maps embed the matching source text. A `node:test` suite that imports emitted JavaScript
now records named cases on the original TypeScript lines.
