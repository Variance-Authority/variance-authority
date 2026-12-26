# Evidence belongs to the text it was made from

What a run showed speaks for the text it ran over, and for no other. A test that
failed or did not finish runs until it passes. When the text moved because of
somebody else's commit, the evidence is gone for the pull request too, but the
new run is [the main branch's to make](a-pull-request-runs-its-own-tests.md).

Because: people edit, undo, commit, switch branch and pull between two runs, and
none of these steps runs a test.

Broken when: an edit breaks a test, the edit is committed, and the next run
skips the test and says that all is well.

Decided in:
[ADR 0062](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md),
[spec 0027](../../../docs/specs/0027-a-test-is-selected-by-what-it-executed.md), for the test that failed.

Rests on: [skip only on evidence](skip-only-on-evidence.md)
