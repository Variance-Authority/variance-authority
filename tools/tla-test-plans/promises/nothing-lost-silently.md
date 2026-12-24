# Nothing is lost silently

A test that can fail is run or named, and a changed file that nobody can answer
for is named.

Because: a developer can act on a gap they are told about. One they are not told
about looks like a green run.

Broken when: a changed file reaches a test, and the answer mentions neither.

Rests on: [skip only on evidence](skip-only-on-evidence.md)
