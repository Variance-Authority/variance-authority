---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`// variance-disable` and `// variance-enable` around statements leave them out of the recording, so a loop that runs for every character costs what it costs unrecorded: 1.5 ns a character against 5.7 ns recorded and about 420 ns in a story. Above a file's first statement, `variance-disable` leaves out the whole file. A change inside still selects every test that entered the code around, or every test that loaded the file when the lines stand at its top level, and `variance covering` and `variance grow` name the lines as left out; `variance grow` over a folder and `variance view` give a left-out function no grade. A function made between the comments by one test and called by another, which `isolate: false` allows, is not charged to the second. A comment that has no partner, or stands inside a statement, leaves nothing out, and both commands say why.
