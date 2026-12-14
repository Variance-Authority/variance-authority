---
"@variance-authority/sense": patch
---

The Node recorder attributes compiled workspace modules to the authored source
their source maps name, as the Vitest and Jest seams do. A `node:test` suite
that imports emitted JavaScript now records named cases on the original
TypeScript lines. On every seam, a build whose map embeds an older text of its
source is recorded under its own name, which the default `include` leaves out.
