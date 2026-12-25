# Every file has one place

When a run is split, each selected file runs in exactly one part. A part that
cannot tell which files are its own does not guess, and says so.

Because: each part works alone on its own machine, so no part can see that a
file was left out.

Broken when: one shard splits the files by time and the others by count. A file
falls between them, runs nowhere, and the build is green.

Decided in:
[spec 0098](../../../docs/specs/0098-the-runner-is-handed-its-selection.md), for the one
list that every part slices. Nowhere yet for the part that cannot tell which
files are its own.

Rests on: [nothing is lost silently](nothing-lost-silently.md)
