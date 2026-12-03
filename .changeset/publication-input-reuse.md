---
"@variance-authority/sense": patch
"@variance-authority/help": patch
---

Keep derived index publications across metadata-only source updates and compaction, while continuing to check documentation and publication-specific inputs. The dependency catalogue is kept the same way: a manifest, declaration or README touched with its bytes unchanged no longer rebuilds it, and a refresh with nothing moved asks git nothing.
