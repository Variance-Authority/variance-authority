---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
"@variance-authority/help": patch
---

`variance ask uses` lists the files that import a name through a file which imports it and exports it as its default, `import capitalize from '@mui/utils/capitalize'; export default capitalize;`. Before, the answer ended at that file and did not say that the files importing it were missing. The source index records the statement as it records `export { capitalize as default }`, for a default, a named and a type-only import. `export default` of a namespace import, of a name in parentheses or with a cast, `export =` and `module.exports =` are still not followed. The source index format moves to 71, so the next command builds the index again.
