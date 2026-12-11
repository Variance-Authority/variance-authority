---
"@variance-authority/playwright-test": patch
---

`withTestSelection` no longer stops a configuration that sets no `reporter`, or names one as a string such as `'dot'`, with "config.reporter[0] must be a tuple". With no `reporter` it runs Playwright's own default, `dot` on CI and `list` elsewhere, where it ran `list` before; a string runs as `[[name]]`; an array of reporters passes through as the configuration wrote it. The `reporter` it accepts is Playwright's shape: one name, or an array of `[name, options?]` tuples.
