---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance grow` names an observability hole: an unguarded function that returns no value and writes module state, or calls the global clock (`Date.now()`, `new Date()`, `performance.now()`), random source (`Math.random()`, `crypto.getRandomValues()`, `crypto.randomUUID()`) or `fetch` without handing the result to a call. No test can see what such a function does, so it is listed under "Observability holes" with no move, never as a test to write, and each line names the move that would expose it: return the value it writes, or take the clock, the random source or `fetch` as a function argument. A parameter, local or import of that name is not the global. The JSON lists these rows under `holes`, each with its `unobserved` effects, and the count line counts them apart. The addon's `regionEffects` reads only the asked files, from the text on disk; the source index is unchanged.
