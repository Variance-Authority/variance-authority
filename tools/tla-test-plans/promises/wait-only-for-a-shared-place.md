# Wait only for a shared place

The first runs of a check wait for each other only where they share a place that
one would overwrite. All the others go at once. A run that is repeated to settle
a doubt may go alone.

Because: a check that takes as long as all its runs one after another is not
asked for.

Broken when: runs that could never disturb each other stand in line, and the
answer is right and late.

Decided in: nowhere yet. The model holds it, and no decision or spec states it.
