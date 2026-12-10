---
"@variance-authority/cli": patch
---

The `variance-testing` skill now judges a project's tests in a fixed order. It starts from the layers and which of them have a record. Then it fills a table of every declared package and every layer, including those no suite runs. It chooses places across packages from the outermost layer before it goes deeper in any one. A row that reads `survived` is repeated by hand, in the file the test loads, before it is reported. Where `proves` judged nothing, the fine break is made by hand at the chosen places. A weak test is named by its file and its case. The report also says what is strong, what to do first, and what was not judged. Measuring changes no tracked file.
