---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`story --growth` no longer marks a linear loop as a round whose time grows while its visits stay flat when one stretch of its largest run was stalled, as a preemption or a collection on a loaded machine stalls it. A round's time is now the median pace over the loop's stretches. Before, it was the loop's whole span averaged over its rounds.
