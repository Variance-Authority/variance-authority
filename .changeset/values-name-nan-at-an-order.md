---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance grow --function` lists `NaN` among the classes no case handed at a guard that orders a number against a numeric literal, such as `if (n <= 0)`, though it goes the way a handed number went: `NaN` fails the comparison and its opposite both, so a branch written for the opposite takes it. The line reads `not handed, unordered at line 150 (n <= 0): NaN`, and the entry in `--format json` carries `unordered: true`. A guard anywhere in the function that sends `NaN` where no handed number went is named instead, without `unordered`. A comparison of a length or of a string lists no `NaN`.
