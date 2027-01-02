---
"@variance-authority/png": minor
---

Pixels are compared in Rust, compiled to a 7 KB WebAssembly module that Node and a browser both load. On ten pairs of full documentation pages, counting and masking changed pixels took 3.7 to 7 times less time, and drawing the difference image as well 3.5 to 4.6 times less; generated pages, where more pixels differ, gained about half that. Decoding, and pairing the rows of pages that moved, take what they did. Comparing was already a small part of a visual test, next to rendering the page and taking its screenshot, and it still pairs the rows that moved before it compares them, so content pushed down a page is not marked as changed. Every count, mask and picture is the same as before, and there is still no addon to install. Image data that is not four bytes a pixel is now refused with an error. A page that compares images under a Content Security Policy now needs `'wasm-unsafe-eval'` in `script-src`.
