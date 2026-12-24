# Evidence belongs to the text it was made from

What a run showed speaks for the text it ran over, and for no other. A test that
failed or did not finish runs until it passes.

Because: people edit, undo, commit, switch branch and pull between two runs, and
none of these steps runs a test.

Broken when: an edit breaks a test, the edit is committed, and the next run
skips the test and says that all is well.

Rests on: [skip only on evidence](skip-only-on-evidence.md)
