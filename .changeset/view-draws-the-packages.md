---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance view` draws a Map of the checkout: every package by layer, with a line to each package it imports, coloured by area, layer, what its files are for, or how much of it a test entered. A checkout of more than 120 packages is drawn as areas that open on their packages, and a package opens on its folders and the imports between them. A checkout with a source index and no recording gets a page with the Map alone, where the command used to refuse. `packageFolders` in `@variance-authority/sense` reads each package as its folders, with their files counted by role. `nearestDirectories` says which of some directories each path is under, by the rule a package owns its files by.

`variance view` also opens a record that holds attempts again: the page read that part in a form it is no longer stored in, and showed "The record could not be opened" in place of every tab. Attempts are now listed by case.
