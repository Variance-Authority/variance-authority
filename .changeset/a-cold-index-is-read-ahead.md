---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

On macOS, the first `variance ask symbol`, `ask uses` or `ask search` after the
source index has left memory answers sooner: the system is asked for the whole
index at once. On Kibana, 115,177 files on Apple silicon, a cold `ask symbol`
went from 573 ms to 324 ms. Linux is asked the same way, and was not measured.
Windows is unchanged.
