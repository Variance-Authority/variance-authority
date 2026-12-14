---
"@variance-authority/cli": minor
---

Under `VARIANCE_AUTHORITY_BUDGET` with no `VARIANCE_AUTHORITY_AT_DISTANCE` asked, a selection runs each changed file's own tests, then the tests that enter the changed regions the own tests left, the one entering the most of what is left first, on a tie one in the changed file's package first, then the nearest and the shortest, as many as fit. A file whose own tests entered every changed region stops at them; a file with no own test reaches its nearest tests, however many imports away. A test within two imports that the record never saw whole runs after them while the budget lasts, since what it enters is unknown. Before, it ran only the own tests, so an edit to a file with none ran nothing. A note counts the changed regions the own tests entered, those the other tests add, and those the budget left unentered. Classic coverage guides the order; it says a test ran the code, not that it checks it. An asked distance keeps the order by hops.
