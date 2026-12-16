---
"@variance-authority/sense": minor
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`ask uses --name` and `ask symbol --name` on a Rust item that `#[napi]` or `#[wasm_bindgen]` exports to JavaScript now name the export as JavaScript reads it and say that its JavaScript callers are not counted, where they used to say that nothing in the workspace imports it. The source index records the export on each declaration, as `jsExport` in `SourceSymbol`, so the first `variance index` after the upgrade builds a new one.
