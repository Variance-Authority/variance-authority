---
'@variance-authority/cli': minor
'@variance-authority/help': minor
'@variance-authority/sense': minor
---

`variance ask orient --roles` names the routes of a Next.js application

In a package that depends on `next` or `vinext`, each page and route handler is
named with its address and the layouts that wrap it, and a layout with the
pages under it. The addresses are read from the Next.js file convention, which
`"conventions": { "next": false }` in the root `variance.config.json` turns off.
