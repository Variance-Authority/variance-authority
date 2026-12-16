---
'@variance-authority/cli': minor
'@variance-authority/help': minor
'@variance-authority/sense': minor
---

`variance ask orient --roles` names the routes an application declares in code

In a package that depends on `react-router`, `react-router-dom` or
`@tanstack/react-router`, each page is named with the address its route table
gives and the line that declares it. Paths held in a constant are followed
across one import. A file is named as a page only where the code says which
component is the page; any other route of the table is listed with its line and
the reason. `"conventions": { "react-router": false }` or
`"tanstack-router": false` in the root `variance.config.json` turns one off.
