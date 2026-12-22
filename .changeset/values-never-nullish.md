---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

The "Values" section of `variance grow --function` no longer asks for `undefined` or `null` of a value the source never makes one: the result of `Object.keys`, a local that only ever holds an object literal. For `Object.getPrototypeOf(o)` it asks for `null` and not `undefined`. Before, it could ask for both of any value a guard tests. Where the file leaves it open, or a story noted the class, both are still asked for.
