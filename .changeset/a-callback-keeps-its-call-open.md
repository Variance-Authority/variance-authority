---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance story --growth` charges the work of a callback written inside a function to that function's call when the function called another one first and visits nothing of its own afterwards, as `const lines = sourceLines(); return lines.map(…)` does; it charged that call nothing. `--amplifiers` reads the function called first as that function's callee, not the runner's. A callback stored and run after its function's caller went on, or after the function was called again, is still charged to no earlier call.
