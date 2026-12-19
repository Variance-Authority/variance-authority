---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`story --growth` lists a round whose time grows while its visits stay flat

A test's story now reads the clock every 256 visits and at each test's start and end. `variance story --growth` uses those readings to list a loop's round that takes longer the more rounds run while its visits a round stay flat: cost where no probe is, such as an object spread or a builtin. A family's first run in its process is left out, since the engine had not compiled its code yet.
