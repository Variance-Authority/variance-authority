---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance story --amplifiers` names the callers that call one function many times each time they run, read across the newest story of every test the flags match, marked rows first, then the most visits beyond one call, the first 20 rows. A row whose calls each time and visits each call both rise at every size of one test, across three sizes or more, is marked `quadratic`; a row whose calls, within one run of the caller of eight calls or more, cost more the later they come is marked `growing`, with the stories it grew in. Calls that never make more visits than the function has regions mark nothing, and a row of the runner is `quadratic` only where it is also `growing`. A row whose calls and costs rise together only across different tests is `unproven`, a state and not a mark: the first five such rows name one or two tests to run at three sizes or more. Each row names the tests where it did the most work. The addon reads the stories in parallel and hands back only the rows. `@variance-authority/sense/story` exports `readAmplifiers`.
