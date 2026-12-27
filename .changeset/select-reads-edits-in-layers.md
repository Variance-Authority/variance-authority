---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance select` answers without starting Node after a run over an edit you
have not committed. The next edit is compared with the text that run held, as
before, and the answer is the same.
