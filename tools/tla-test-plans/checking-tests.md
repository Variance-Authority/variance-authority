# Checking tests

Says what tests protect, by breaking the code on purpose, and proposes the test
that is missing.

Keeps:

- [entering is not checking](promises/entering-is-not-checking.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [nobody looked is said](promises/nobody-looked-is-said.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)
- [wait only for a shared place](promises/wait-only-for-a-shared-place.md)

Here:

- "the text" is the code with the break in it. A test that asked another run's
  server saw another text, and its answer does not count
- "nobody looked" is that no test ran over the code as it is now, or that no run
  could show whether the break was noticed
- "a shared place" is a port, or anything else that two runs would both write
- what this part does not keep yet is in the gap column of
  [the edges](../../.agents/references/variance-pyramid.md#the-edges)
