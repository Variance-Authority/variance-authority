# `grep`

Use it when there is no name to ask for: a local variable, a string literal, an
error message, a comment. It needs `--from` or `--to`, and searches the files
that start point names and reaches along the imports, and the modules a test
loads for real beside its mocks, so say the file or folder
you are working in, or a top folder at the widest. The root is no start point.
A file outside the source is never searched, and a path that holds only such
files is refused as not found: run `rg` on it. The query is a ripgrep regular expression: to match a literal, escape each of
`\.+*?()|[]{}^$` with a backslash, as `--query 'a\(b'` matches `a(b`.
Binary files contribute no text matches; BOM-encoded text is decoded by
ripgrep's search engine before matching.

The answer opens with how many lines matched in how many files. Lines come
grouped by how many imports away from the start point their file is, then by
path and line. A file with one matching line is `path:line: text`; a file with
several is its path, then each line indented as `line: text`. The area it
searched follows as a trailing `note:` line. The imports are the
ones `variance index` resolved, so the answer names its generation; it is asked
again of the checkout as it is when a file of the area it was asked about
changed since. A file
written since, under a folder it starts from or importing into its area, waits
for the next `variance index`.

20 matching lines or fewer are all listed. Past that the answer lists, nearest first, every
line of the files the start point names where those are 20 or fewer, and never
fewer than the first 10, then says where all of them are: at most 10 rows, each a folder or
a file with how many lines match under it, most lines first. Where the matching
files are not all equally far from the start point, a row also says how many
imports away its nearest file is. The rows count every matching line once: a
folder with most of the lines and more parts than there are rows gets a row for
each of its widest parts, and one row, `the rest of <folder>`, for the others.
Below them it names the `--limit` that lists every line and, where one start
point was given and `variance ask discover` reads it and the pattern as `grep`
does, the `discover` question that lists the files of the first row that is not
a rest. Say `--limit` and it lists that many lines and
counts the rest; say `--offset` alone and it lists 20. Its last line then names
the `--offset` of the next page.

```
$ variance ask grep --query spell --from packages/help/src/index.ts
781 matching lines in 243 files, the first 10, nearest first:
1 import away:
packages/help/src/snapshot.ts
  32: * spelled from there; any other is read into `index` from its own directory.
  279: * `@variance-authority/core/format` spells.
…
All 781, by path, most lines first:
packages/sense/native/ — 302 lines in 101 files, nearest 5 imports away
packages/help/src/ — 244 lines in 31 files, nearest 1 import away
packages/sense/src/ — 142 lines in 71 files, nearest 2 imports away
packages/mcp/src/ — 59 lines in 19 files, nearest 2 imports away
…
note: In 1090 file(s) reachable from `packages/help/src/index.ts` along the imports, at any depth — 1 named by the path itself. 4 file(s) in it import something the scan could not resolve, so what lies behind those is not enumerated.
`variance ask discover --from packages/help/src/index.ts --path '^packages/sense/native/' --text spell`: the 101 matching files under `packages/sense/native/`
`--limit` 781: every line, nearest first
```

A query that is a name — ASCII letters and digits, `_`, `-` and spaces,
nothing else — and that no line holds as written is read again folded: a line's
ASCII letters and digits alone, case aside, so `loaduser`, `LoadUser`,
`load_user` and `LOAD-USER` all reach `LoadUser(id)`, and the words a space
splits stand on one line in that order. A character past ASCII breaks a word
there, so `abécd` is not `abcd`. A word of five letters or more also matches
one letter off — a letter changed, dropped or added, or two neighbours
swapped, each counted as one — so `loaduser` reaches `loadUsr` too. The answer
then says how many lines match the name folded, how many of them only one
letter off, and that none matches as written; the lines are listed and paged as
above, a `note:` line says what folded means, and no `discover` question is
offered, since `discover` reads its text as written. A pattern, or a name some
line holds as written, is answered as above.

Where a signature can be read, a name is looked for only in the files that
may hold it, as written or folded alike: a file's signature, the three-letter
runs of its folded lines, rules out a file that cannot. A pattern, a name with
fewer than three ASCII letters and digits, or a name asked folded whose every
word has fewer than three of them, or five or six, asks nothing of a signature,
and is read in every file.

On Unix, under a Watchman watch that has caught up, a query reads the
[grep index](https://variance-authority.dev/docs/source-index#publishing-it)
`variance index` keeps: signatures dated by the watch's clock. A query skips a file the watch reports unchanged since whose signature cannot hold the
name, and passes on every file the watch reports moved and every file with no
signature. A query the watch cannot answer for that clock reads as it does
without a watch; a server that restarted, or a new watch, needs the next
`variance index` before the signatures are used again.

Git's object store opens for a question the first time a reading has a few
thousand files left, counted after the watch's signatures, and serves every
reading of the question after it; until then every file a query passes on is
read from the worktree. With it open, a file git's index records unchanged is
ruled out where the signature `variance index` keeps by its git blob, beside its
parses, cannot hold the name, and is read out of the store otherwise, at most 64
KiB and the length of its blob; every other file is read from the worktree.
Where an attributes file names `ident`, no signature kept by blob rules a file
out, and a blob holding `$Id` is read from the worktree. Where git's filters or
encodings rewrite a file on checkout, or its objects cannot be read directly,
the store stays closed and every file is read from the worktree.

```
$ variance ask grep --query loaduser --from src/body.ts
3 lines in 1 file match `loaduser` folded, 1 of them one letter off; none matches as written. Nearest first:
0 imports away:
src/body.ts
  2: LoadUser(id);
  3: const loadUsr = id;
  4: load_user_by_id(id);
note: In 1 file(s) reachable from `src/body.ts` along the imports, at any depth — 1 named by the path itself.
note: folded, a name is its ASCII letters and digits with case aside, so `LoadUser`, `load_user` and `LOAD-USER` are one; one letter off is a letter changed, dropped or added, or two neighbours swapped, in a word of five letters or more.
```

One start point that answers nothing is answered from the nearest folder
around it that holds a match. The name is read as written in the start point and
then in every folder around it, nearest first, and only where none of them
holds it as written is it read folded, in the same order: a line written
exactly anywhere in that walk is the answer, however near a folded one stands.
The first line says the path is not found, or that the
files it reaches hold no match, and then names the folder; the lines that match
follow. It carries no `note:` line on the area, only one on the files whose
imports the scan could not resolve. Past 20 lines it collapses as
above, and the last line is the whole question that lists every line,
start point and all. The exit code stays 2 for a path that is not found, and is 0 where
the files it reaches hold no match. The folder always holds the path and is
never the root, and none is searched for a path with a `.` or `..` folder in it
or a `*` other than a last `/*`. Where no folder around the path has a match, for
several start points, or with `--limit` or `--offset`, the answer says only that
nothing was found; the last three still walk the folders around each start
point as written, so a name one of them holds is not read folded.

```
$ variance ask grep --query 'fn area_line' --from packages/sense/native/src/text_cut.rs
No match in the 1 file reachable from `packages/sense/native/src/text_cut.rs`. 1 matching line in 1 file reachable from `packages/sense/native/src/`, nearest first:
0 imports away:
packages/sense/native/src/help_grep_answer.rs:319: pub(crate) fn area_line(scope: &Scope) -> String {
```

With `--test`, 20 lines are listed and the rest counted. The answer opens
with how many lines match in how many of the files the test entered, then lists
them under `Ran:`, `Not taken:` and `Written since the recording, so no test has
run it:`, in the same row grammar. A line not taken carries, indented under it,
the branch or function it sits in, which the test did not enter. The files the
recording did not instrument, and anything that bounds the reading, follow as
trailing `note:` lines; the three lists are paged as one.
