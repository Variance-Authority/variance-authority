---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` no longer stops the canary at a deadline measured on a warm run. The canary is the first run on changed text, so it pays a fresh process's start-up and a cold transform of the files it changed, which the run with nothing broken did not; on a loaded machine or a TypeScript suite that start took longer than five times that run, and the answer said the canary's run was still going at the deadline, vouching for no survivor. The canary now runs under the bound the unbroken run has, and each break given a run of its own may take five times the slower of the unbroken run and the canary's, at least two seconds, so a break run that only started cold is judged by its run rather than called hung.
