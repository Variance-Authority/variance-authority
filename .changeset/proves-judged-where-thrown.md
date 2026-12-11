---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` reads a test that failed under a break by where its error was thrown, not by whether the error is an assertion's. A throw in the asked test file, in a helper the record does not probe, or in a library alone with no frame in the checkout, such as a property runner that throws a plain `Error` when its check fails, now reads `proven`, unless the language itself threw it. A throw in a file the record probes, the source crashing on what the break gave, still reads `noticed by code`. That holds for a probed file the break alone sends the code into. `RunEnd` gains `sources`, the files the asked tests' recording probes. Verdicts kept from an earlier ask are read as none, so the next ask judges them again.
