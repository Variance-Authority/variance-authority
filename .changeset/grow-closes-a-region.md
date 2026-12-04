---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --closes <id> --test <file>:<name> --cites <file>:<line>`, asked of the same area as `grow`, says whether a test written against an unguarded region closes it, read from the record alone: nothing runs. It is `accepted`, with the id and `grow`'s counts before the test and after it, or `rejected` with one reason. The reasons are that the record holds no such case, it cites no line, or its body cannot be placed (a data-driven case), or it cites one outside its own `it`, the record does not show it entering the region, it belongs to another package, a red test passed an attempt on the code as it is, the record kept no end that says how it ended (unknown), or any other test failed an attempt (unstable): any end but passed or skipped fails, `timedOut` and `interrupted` among them, and one known failing attempt is unstable whatever another suite kept. An id another own test already enters is a region to read, and is refused, exit `2`. The attempts are read from the recorded run of each suite that shows the test entering the region, never from another suite's run of it. A rejected test exits `1`; an id no region of the area has exits `2`. The cited line is the agent's claim, and the answer says so.

`growCloses` in `@variance-authority/sense/test-selection` makes that decision, with `growCounts` and `GROW_KINDS`, and `recordedEnds` in `@variance-authority/sense` reads how a recorded case's kept attempts ended.
