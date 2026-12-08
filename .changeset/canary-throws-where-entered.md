---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` makes its canary throw first thing in each function around a region a planned break stands in, instead of as the file loads. A Vitest test file now loads as written, each case stops inside its own run, and the canary vouches for the survivors it used to say nothing about. A test that still passes under the throw, because it expects a throw or the code it calls catches one, no longer refuses the ask: the canary says nothing, so no survivor is vouched for, and every break is judged all the same.
