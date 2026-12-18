---
'@variance-authority/sense': minor
'@variance-authority/cli': patch
---

Which files are product source is one rule, the native addon's. `defaultInclude` asks it, and so does every count of the source, so a runner seam now leaves a declaration file (`*.d.ts`) out as the coverage of the source already did. `productSources` answers many paths in one call. Without the addon, `defaultInclude` throws, as placing probes already did, and `variance coverage` reports its source count as missed.
