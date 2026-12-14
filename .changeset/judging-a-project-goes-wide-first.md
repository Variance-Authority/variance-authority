---
"@variance-authority/cli": patch
---

The `variance-testing` skill judges a project's tests in one order, wide before deep: every declared package and layer is a row, a weak test is named by its file and case, a `survived` row whose test loads built output is not judged, and the report says what is strong, what to do first and what was not judged.
