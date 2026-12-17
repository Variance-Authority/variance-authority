---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`// variance-disable` and `// variance-enable` around statements leave them out of the recording, so a loop that runs for every character costs what it costs unrecorded: 1.5 ns a character against 5.7 ns recorded and about 420 ns in a story. Above a file's first statement, `variance-disable` leaves out the whole file. A change inside still selects every test that entered the code around, and `variance covering` and `variance grow` name the lines as left out. A comment that has no partner, or stands inside a statement, leaves nothing out, and both commands say why.
