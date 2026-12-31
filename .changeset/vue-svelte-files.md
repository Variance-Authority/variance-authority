---
"@variance-authority/sense": minor
"@variance-authority/help": patch
"@variance-authority/cli": minor
---

The index reads Vue and Svelte single-file components. What a `.vue` or `.svelte` file imports in its script blocks, and what its style blocks import, is now in the graph, so `ask uses` lists the component at its own line, `reach` walks through it, and a change to a module it imports selects the tests that load it. The template is not read: a component used only in markup, without an import, is not listed.

A stylesheet's `@use '~name/file'` that resolves to nothing is recorded as asking for the package `name`, where it was `~name`.
