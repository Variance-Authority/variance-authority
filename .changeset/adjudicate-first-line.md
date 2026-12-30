---
"@variance-authority/report": patch
---

The first line of `variance adjudicate` names what the run found. It says "Every declared edit landed" only when the run saw every declared edit, and it mentions an undeclared change only when there is one. An edit the run could not check, an edit that changed more subjects than declared, and a changed subject that no claim could be checked against each have their own words. The verdict, the exit code and the lines below are the same.
