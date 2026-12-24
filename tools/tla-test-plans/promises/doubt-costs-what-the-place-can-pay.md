# Doubt costs what the place can pay

In CI, a doubt runs every test it is about. In the local loop, a doubt runs
nothing extra, and it is named.

Because: [CI is the last to look, and the local loop runs after every edit](../../../docs/context/adr/0102-a-doubt-on-a-local-seam-runs-only-what-evidence-reaches.md).

Broken when: one unclear file makes the local loop run the whole suite. Or CI
skips a test that it knows nothing about.

Rests on: [nothing is lost silently](nothing-lost-silently.md)
