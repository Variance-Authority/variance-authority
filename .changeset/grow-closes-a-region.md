---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --closes <id> --test <file>:<name> --cites <file>:<line>`, asked of the same area as `grow`, says whether a test written against an unguarded region closes it, read from the record alone: nothing runs. It is `accepted`, with the id and `grow`'s counts before the test and after it, or `rejected` with one reason. The reasons are that the record holds no such case, it cites no line or one outside its own `it`, the record does not show it entering the region, it belongs to another package, a red test passed on the code as it is, the record does not say how it ended (unknown), or any other test did not pass an attempt (unstable), over the attempts of the one run the record holds. A rejected test exits `1`; an id no region of the area has exits `2`. The cited line is the agent's claim, and the answer says so.

`growCloses` in `@variance-authority/sense/test-selection` makes that decision, with `growCounts` and `GROW_KINDS`, and `recordedEnds` in `@variance-authority/sense` reads how a recorded case's attempts ended.
