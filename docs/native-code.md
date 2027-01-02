# Native code

Installing [Variance Authority](README.md) needs no compiler on
[supported platforms](#platforms-and-architectures). Your package manager
downloads prebuilt binaries. The [CLI](cli-reference.md#install)
ships a Node launcher and can install a native executable.

## What installs

On macOS arm64 and glibc Linux x64 or arm64, the CLI's `postinstall` script
replaces the Node launcher with the executable from the optional platform
package when available. The Node launcher stays in place on Windows, when
install scripts are disabled or when the executable is missing. Scanning
source still requires the [scanner addon](#when-a-binary-does-not-arrive).

| Piece | What it does | How it arrives |
|---|---|---|
| [oxc](https://oxc.rs) — `oxc-parser`, `oxc-resolver` | parses and resolves every module in the [source index](source-index.md) | prebuilt `.node` addon, chosen by a per-platform optional dependency of each package |
| the scanner in [`@variance-authority/sense`](../packages/sense) | reads, parses, resolves and records a whole cold checkout without returning a syntax tree to JavaScript, and places the probes in every module a test run records | the same way: one optional dependency per platform, named for the platform it serves |
| `sharp`, through [`@variance-authority/png-sharp`](../packages/png-sharp) | decodes screenshots for the raster comparison, writes the difference images of a run, and encodes the lossless WebP an accept keeps | the same way: `sharp` resolves one prebuilt libvips addon for your platform |
| zstd, SHA-256 | compresses the selection index, digests documents | already in Node, as `node:zlib` and `node:crypto` |
| Chromium | paints pages for browser comparisons | `npx playwright install chromium` when the job needs this browser |

`@variance-authority/cli` depends on `@variance-authority/png-sharp` outright,
so installing the CLI installs `sharp`. What is optional per platform is the
binary underneath it, not the package. If you depend on the comparison packages
directly instead of the CLI, that choice is yours to make:
`@variance-authority/png` alone needs only `Buffer` and WebAssembly, and
reads a kept WebP without an addon. Accepting a baseline needs `sharp`: the
WebP it keeps is encoded natively, on the machine that accepts, and an accept
where `sharp` does not load fails and says so.

Measured on macOS arm64, the compiled addons come to roughly 25 MB — libvips is
15 MB of it, the two oxc bindings are about 1.5 MB each, and the scanner is
3.4 MB. Your package manager unpacks one platform's binaries, not the matrix.
Playwright's Chromium is a few hundred megabytes, far more than all of it
combined, and it is downloaded into Playwright's own cache rather than into
`node_modules`.

Two WebAssembly modules are used. The pixel comparison is 73 KB of Rust inside
`@variance-authority/png`, the same bytes in Node and in a browser. A page that
compares images under a Content Security Policy needs `'wasm-unsafe-eval'` in
its `script-src`. The other is libwebp's decoder, compiled for `@jsquash/webp`,
which reads a kept baseline back whenever the decoder is `pngjs`: the default, and wherever `sharp` does not load. Both run on every platform Node does, so they have no binaries to
miss. Two wasm PNG decoders were measured against the pure-JavaScript one and
both were slower, so captures have no portable-and-fast middle option.

### Platforms and architectures

The third-party addons ship binaries for macOS on arm64 and x64, Linux on x64
and arm64 against both glibc and musl, and Windows on x64 and arm64. oxc also
publishes FreeBSD x64, 32-bit Windows, and Linux on ppc64, riscv64 and s390x.

The scanner ships four: **macOS arm64**, **Linux x64 and arm64 against glibc**,
and **Windows x64**. That covers an Apple Silicon laptop, a GitHub or Bitbucket
Linux runner, a Linux container on an Apple Silicon host, and a Windows
desktop. *When a binary does not arrive* below says what a platform outside
the four can and cannot do.

The Linux scanner needs glibc 2.17 or newer. Node 22 itself needs 2.28 and oxc
needs 2.14, so an image that runs Node already meets it: the scanner adds no
requirement of its own.

`oxc-parser`, `oxc-resolver` and `sharp` each publish a musl build for x64 and
arm64, so on Alpine and other musl images the usual failure — an addon that
resolves to a glibc binary and fails to load — does not apply to these three.
Whether Playwright's Chromium runs on your musl image is Playwright's question,
not this one; check it before you build the image around it.

The Node floor is **22.15**, declared by the CLI. It is that exact version
rather than 22 because `zlib.zstdCompressSync` landed there, and the selection
index is stored in zstd-compressed columns. No upper bound is declared.

### CI images

For source questions, use Node 22.15 or later on a supported platform and
install the project dependencies, including the optional platform packages.
You can build the index and ask about imports without installing a browser.

If the job renders pages with Chromium, run `npx playwright install chromium`
unless the image already includes the browser your Playwright version uses.

One thing your image does decide: pixels made on different machines differ, and
a run names the identity fields that moved between them as the cause of every
such change, so where you paint
is a choice with consequences.
[Placement](placement.md) covers it.

### When a binary does not arrive

Two installs skip optional dependencies: `npm install --omit=optional`, and a
lockfile resolved on one platform and installed on another without that
platform's entries in it. Both leave the JavaScript wrappers in place and the
`.node` files missing, and what that costs is not the same for each addon:

- **Decoding degrades.** The default `decoder: "auto"` catches the failed load
  and uses `pngjs` — the same verdicts, a slower run. `decoder: "sharp"` fails
  the run by name and prints that the addon would not load.
- **Parsing does not degrade.** oxc has no fallback, so a command that builds
  the source index fails rather than building a smaller one.
- **Scanning does not degrade.** The addon lists the files a scan opens and
  parses every source file among them, so a scan on a machine without it fails before it
  opens anything and names why the addon did not load. A machine outside the
  four platforms — an Alpine image, an Intel Mac — scans once you build the
  addon from the checkout with `cargo`. If that build cannot compile the
  tree-sitter grammars, it still reads JavaScript, TypeScript and stylesheets,
  and records every Python, Rust, Java, Kotlin and Swift file as unknown, with
  that reason.
- **Component indexing does not degrade.** The `file:line` index that
  `variance run`, `variance collect` and the Storybook and route collectors
  build from `source.dirs` reads each file through the addon, so on a machine
  without it the index fails at its first file and names why the addon did not
  load. A platform outside the four indexes once you build the addon from the
  checkout with `cargo`.
- **Recording does not degrade.** The probes a test run records through are
  placed by the addon and by nothing else, so a run on a machine without it
  fails at its first module and names the package that did not load. A
  platform outside the four records once you build the addon from the
  checkout with `cargo`.

If you want the binaries, install without `--omit=optional` and resolve your
lockfile so it lists entries for every platform you install on. If you want
the pure-JavaScript decoder on purpose, say so with `decoder` rather than by
withholding an install.

## Choosing the PNG decoder

The PNG decoder is the one piece you choose. It reads the kept WebP baselines
too: `sharp` natively, `pngjs` through libwebp. The same library writes the
report's `diff.png` and `change.png`. `decoder` is a top-level key in
`variance.config.json` and takes three values:

```json
{
  "decoder": "auto"
}
```

- **`auto`** (the default) prefers `sharp` and silently keeps `pngjs` when the
  addon will not load — on a platform its binaries do not cover, or inside a
  bundle that cannot include one. A machine without the binary produces the same
  verdicts more slowly, never no verdicts.
- **`pngjs`** pins the pure-JavaScript decoder, so a run cannot get faster or
  slower because a machine happened to have a binary.
- **`sharp`** fails loudly when the addon is missing, which is what you want on
  a build machine you configured on purpose.

A test requires byte-identical RGBA from both decoders, and from the PNGs each
writes, so this setting changes
what a run costs and never what it decides. What it costs is not marginal:
decoding is 90% of a raster comparison, and libvips decodes on libuv's
threadpool, so images decoded concurrently leave the event loop
entirely. That makes the decoder the largest single lever on how long a red run
takes.

**Parsing has no opt-out, and that is a position rather than an omission.** oxc
is how the source index is built; a platform outside its matrix does not get a
slower index, it gets no index. The matrix above is wide enough that the trade
is worth it, and a fallback parser would be a second implementation of the
thing that decides what your tests touch.
