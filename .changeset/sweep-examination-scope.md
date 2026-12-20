---
"@variance-authority/cli": patch
"@variance-authority/history": patch
"@variance-authority/mcp": patch
"@variance-authority/server": patch
"@variance-authority/tribunal": patch
---

Flakiness rates and recency use sweeps with a recorded outcome for the requested subject. Earlier runs with unknown scope can still contribute occurrence counts.

Upgrade the history service before recording scoped sweeps. For Tribunal on D1, apply migration `0023_sweep-examination-scope.sql` before deploying the Worker. Older services can acknowledge writes without preserving the scope.
