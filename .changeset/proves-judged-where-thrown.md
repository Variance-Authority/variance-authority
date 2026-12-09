---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` reads a test that failed under a break by where its error was thrown, not by the error's name. A throw in the asked test file, in a helper the record does not probe, or in a library alone with no frame in the checkout, such as a property runner that throws a plain `Error` when its check fails, now reads `proven`. A throw in a file the record probes, the source crashing on what the break gave, still reads `noticed by code`. `RunEnd` gains `sources`, the probed files the asked tests entered.
