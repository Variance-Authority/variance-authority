---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`janus` rolls back a file the change added or deleted

`variance janus --file` used to refuse a file only one side held, so a commit
that added or deleted a module could not be rolled back. Now a file the
checkout deleted is served at its base text, so `fs`, `require` and `import`
find it, read it, stat it and list it in its folder. A file the checkout added
is hidden, so a lookup, a listing or an open of it finds nothing and a
`require` passes over it to what the base would have found. Jest 30 and Vite 8
resolve imports below both, so under them a deleted module is named unread. A served
deletion that no process read fails the run, like any other unread served file.
The run names each file one side lacks, and says for a hidden one whether any
process looked it up. A file neither side holds is still refused, and so is a
deleted file whose folder was deleted with it.
