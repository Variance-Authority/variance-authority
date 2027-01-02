---
"@variance-authority/png": minor
---

Pixels are compared in Rust, compiled to a 7 KB WebAssembly module that Node and a browser both load. Counting and masking changed pixels takes 3.5 to 6 times less time on tall pages, and drawing the difference image about 4 times less; decoding, and pairing the rows of pages that moved, take what they did. Every count, mask and picture is the same as before, and there is still no addon to install. A page that compares images under a Content Security Policy now needs `'wasm-unsafe-eval'` in `script-src`.
