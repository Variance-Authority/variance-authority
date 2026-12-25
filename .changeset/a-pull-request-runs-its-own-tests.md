---
"@variance-authority/cli": patch
---

`variance select` runs the tests your own change needs when the record is behind your merge base. Before, it also ran every test the mainline's commits since that record reach, so a pull request that edits one page could run a whole suite. Those tests are left to the mainline, and the output says how many and between which commits. A file the mainline changed still counts where your change meets it: both changed it, or it imports what you changed, a package you updated included. A change of yours to a `before` file still runs every test, and the mainline's own run leaves nothing out. A merge queue's selection follows the same rule.
