---
'@variance-authority/cli': patch
'@variance-authority/help': patch
'@variance-authority/sense': patch
---

An application whose `package.json` has no `name` is a package of the code map

It is called by its folder, as `./apps/web`, or `.` at the checkout's root, so
`variance ask orient --roles` sorts its files where it counted none. A root with
no name that lists workspaces, npm's or pnpm's, is still no package. A nested
manifest that gives no name and has no scripts, dependencies or workspaces, such
as `{"type": "module"}`, still belongs to the package above it.

Stored answers are published again once, so `ask uses` names those folders too.
