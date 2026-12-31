# The source index

Answers what the code declares and who uses it, from a file built out of the
checkout, while the checkout is being edited.

Keeps:

- [an answer is read from one version](promises/an-answer-is-read-from-one-version.md)
- [nobody looked is said](promises/nobody-looked-is-said.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)

Here:

- "a version" is the checkout after one more edit
- "no older than the question" is that the index holds every edit made before
  the question was asked. An edit made after it may be missing
- "nobody looked" is that the update made for the question failed. The answer
  still comes, from the index as it was, and says that it may be old
- a run that asks for the changed files gets the whole list or none. Without one
  it scans the checkout itself. The list misses only a new file whose event was
  lost, until the look at the whole checkout every ten minutes
