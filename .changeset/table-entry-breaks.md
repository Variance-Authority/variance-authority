---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance proves` removes each entry of an array written inside a function, one
at a time, and names the entries no test noticed. A function that builds its
results from a table, such as a loop over field names, gets a row for each entry
where it had none. Vitest and Jest try these breaks, as they do the others, and
an ask of a function that contains a table repeats its tests once more for each
entry they reach. A `variance grow` step that read as held can become a gap when
`proves` is asked again and an entry survives. A table outside every function,
in a parameter's default, or handed to a call such as `import.meta.glob` gets no
row.

Where the Jest configuration names ts-jest as the transformer, the runs `proves`
starts turn its diagnostics off, so a break that changes a type a test file
infers is judged and no longer leaves every break of that file untried.
