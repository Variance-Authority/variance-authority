---
"@variance-authority/sense": patch
---

A story names a proxy a function was handed, or a module holds, as `proxy`, and runs none of its traps to do so. Naming it used to run its `getPrototypeOf` trap, so the story taped the trap's visits, noted what the trap was handed on the stop of the function being read, and recorded a presence the run without a story did not. A browser page, which cannot tell a proxy apart, still runs the trap.
