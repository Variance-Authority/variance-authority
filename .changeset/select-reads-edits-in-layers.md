---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance select` answers without starting Node after a run over an edit you
have not committed. The next edit is compared with the text that run held, as
before, and the answer is the same. On a four-test fixture it takes about 130 ms
where it took 300 ms.

`variance covering` no longer places a line as unchanged in a file whose text
differs from the recorded one when git writes no lines for the difference, as
for binary contents. It says it does not know.
