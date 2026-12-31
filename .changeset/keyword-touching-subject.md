---
'@variance-authority/sense': patch
---

A module in which a keyword touches the expression after it, as in minified `else/a/.test(b)&&c()` or `typeof/a/.exec(b)`, now runs when it is recorded. Before, it failed to load with a `SyntaxError` or threw a `ReferenceError` naming `else__vaP` or `typeof__vaP`. The production builds Vue publishes for a browser failed to load this way when recorded in `entries` mode.
