---
"@variance-authority/png": minor
---

The rows of two screenshots are paired in Rust, in the WebAssembly module that compares their pixels. At the size of one screen pairing took about a sixth of the time on a generated page, and less than a third on real ones, so counting what changed between two screens whose content moved takes about a quarter to a half less, decoding included. Which rows pair, and every count, mask and picture, are the same as before. The module is now 52 KB.
