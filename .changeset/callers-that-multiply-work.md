---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance story --amplifiers` names the callers that call one function many times each time they run, read across the newest story of every test the flags match, marked rows first, then the most visits beyond one call, 20 rows or as many as `--limit` says. A row whose calls each time and visits each call rise together across three whole stories or more is marked `quadratic`; a row whose calls, within one story of eight calls or more, cost more the later they come is marked `growing`, with the stories it grew in. Each row names the tests where it did the most work. The addon reads the stories in parallel and hands back only the rows. `@variance-authority/sense/story` exports `readAmplifiers`.
