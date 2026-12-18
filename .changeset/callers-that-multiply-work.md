---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance story --amplifiers` names the callers that call one function many times each time they run, read across the newest story of every test the flags match, marked rows first, then the most visits beyond one call, the first 20 rows. A mark claims visits grow faster than calls, a log-log slope of 1.5 or more. A row is `quadratic` where one test runs it at three call counts or more, the most at least four times the fewest, and its visits rise with that slope; it is `growing` where, within one run of the caller of eight calls or more, the calls cost more the later they come and climb as a ramp, not as one step, with the stories it grew in. A row of the runner is never `quadratic`. A row whose calls and costs rise together only across different tests is `unproven`, a state and not a mark, and names one or two tests to run at three sizes or more. A call made as a function's last act is charged to the caller below it, and the row names that function as `through` it `or directly`. Each row names the tests where it did the most work. The addon reads the stories in parallel and hands back only the rows. `@variance-authority/sense/story` exports `readAmplifiers`.

`variance story --growth` reads a call's visits from the same walk of the story's stack as `--amplifiers`, so a call ends when its function returns rather than when it is entered again, and both answers say the same thing about how a call is read.
