---
"@variance-authority/png": minor
"@variance-authority/png-sharp": minor
"@variance-authority/cli": patch
---

`variance run` writes `diff.png` and `change.png` through `sharp` where `sharp` loads, and through `pngjs` where it does not. Writing the difference image of a 1280×21359 page took 805 ms with `pngjs` and takes 98 ms with `sharp`, and the file is less than half the size. The pixels are the same; the bytes of the two files are not.

A `PngDecoder` now has `encode` beside `decode`, and `diffImage` writes through the decoder you pass. `changeImages` returns a promise and takes the encoder as its last argument, `pngjs` by default.
