---
"@variance-authority/sense": patch
---

Decoding a case record builds the crossings of each set its regions hold once, and every region holding that set reads the same frozen array, rather than one object per case for every region. On this repository's records, `variance coverage` takes about 0.3 s less wall time and peaks about 0.4 GB lower, with the same output. A reader that changed a region's `crossings` array in place now throws instead, since the array is shared.
