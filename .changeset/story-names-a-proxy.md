---
"@variance-authority/sense": patch
---

A story names a proxy a function was handed, or a module holds, as `proxy`, and runs none of its traps to do so. It used to ask the proxy for its prototype, which ran a `getPrototypeOf` trap: the trap's own visits went on the tape, and what the trap was handed went on the stop of the function whose arguments were being read, as if that function had said it. This holds where the runtime tells a proxy apart, which Node does; a browser page still asks.
