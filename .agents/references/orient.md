# Orient

Phase 2 of [`AGENTS.md`](../../AGENTS.md). Find the code the task lands in, and
the party that already knows each answer the change needs.

## Look around

**Ask before you grep.** [`AGENTS.md`](../../AGENTS.md#ask-before-you-grep)
holds the rule and its commands; the `variance-authority` skill has the rest.

**The coordinate.** A source file carries `// compass: <address>` at its top.
The address resolves in the chart and locates the implementation; it does not
define the boundary. "Why is this code shaped this way?" follows the coordinate
first, and a reason specific to this implementation lives with the code, not in
the chart. When chart and code disagree, classify before changing either side:
semantic change, implementation remapping, or implementation violation.

**The tests that stand on it.** Before an edit, ask the recording which tests
entered the code you are about to change:

```bash
yarn variance covering --file <path> --function <name>
yarn variance covering --file <path> --line <a>-<b>
```

Add `--hops` to either when the order of the candidates is useful: it ranks test
files by import distance, and costs a scan of the tree. [Change](change.md) says
how to choose among them.

After the edit, `yarn variance select --suite <slice>` answers the same
question for the diff. [Pre-verify](pre-verify.md) says how that selection is made.

**What a record holds.** A record is read through a command — `covering`,
`select`, `story`, `share` — never through a decoder in `packages/`, whose error
names its own premise rather than what the record lacks. A claim about the
shared record is checked before anything is built on it: `yarn variance share
--format github` prints `commit-<suite>=`, the mainline record that suite
reads, empty when there is none, and `based-<suite>=true` when the record laid
carries its cases.

**What moved on `main`.** `git fetch` and `git log HEAD..origin/main`. A fix
that landed after your branch point may already answer the task, or change the
code under it.

**What you count.** A report that counts the tree measures `origin/main`,
fetched at the start, in a worktree with its own install and build. The primary
checkout's HEAD is whatever was last pulled: sites already fixed, lines moved,
`variance` answering from an older build.

## Every answer has an owner

Computing an answer yourself is a defect (ADR-0069). Before writing a loop, name
the party that already knows: git owns what files exist, what they contain and
what moved; the manifest and the configuration own what a specifier means; the
parser owns what a module declares; the recording owns what ran. Six rules
follow, and none of them needs a measurement to apply.

- **Carry, never recompute.** A value an upstream stage produced is propagated,
  not derived again at the far end. When both ends of a join derive a key, the
  two drift apart without an error: carry it from where it was made and join on
  exact identity, or refuse the join.
- **When one thing comes to hold two kinds, who still asks the whole?** A rule
  that was the file's becomes the part's, and every reader that picks it by the
  file is now guessing. List those readers with `ask uses` before the first
  edit, and give them the part's answer. A component's script asks as a module
  and its style as a stylesheet: the resolver took the rule from each request,
  while the watched names and the missing imports took it from the file.
  Then list who joins on the value the rule makes, which no reader of the rule
  shows: the record dropped a stylesheet's `~`, the parse kept it, and the
  reader that matched one to the other lost the request without an error.
  Hand that reader the value, not the rule. The first repair gave both ends one
  function, and the reader still had to rebuild its arguments from stored rows:
  it had no list of builtins, so it counted Node's `buffer` as the package. When
  a reader decodes what an earlier step held, ask what the earlier step dropped.
- **Holding an answer and not using it is a bug.** `scan_graph_with_tree`
  computed every file's object name, spelled an identity out of it, and then
  opened all of them off the disk. Before a reader works a fact out from a
  second record, ask whether the first one already says it. A comparison of two
  case indexes read the runs record to guess which cases were not known to have
  run, while the index marked each of them.
- **Settle the question before the read.** A read made before the fact that
  decides what to ask is made again once the fact is known. When a diff reads
  one record twice, or has a second route for what the first read could not
  answer, ask which fact arrived late, and move it ahead of the read. `review`
  read its cases by the tree's lines, then learned the record had run another
  text, and read them whole.
- **Never override an owner's configuration.** Sense passed
  `core.fsmonitor=false` to every `status` call, which is the control row of a
  benchmark script pasted into the shipped path. It made the watcher
  `docs/performance.md` tells readers to enable unreachable.
- **Fall back, never fake.** When the owner cannot answer, compute it and say
  so. `read_blob` drops to `open_and_parse` on every failure path, and that valve
  is what makes the other three safe to apply without hedging.

Three owners are mistaken most often. Under test the runner's alias table says
what an import meant, so a file missing from a row is not an untested file: an
alias may have answered for it. What changed is the source index's answer:
compare the digests already held, read a file's text only where they differ, and
never run `git diff --name-only` per commit or hash files. The index's digest is
the git blob name (`git:`), never compared with `v1:`, and a record without it
reads as not known. File finding by flat name is git's, which no Node reader
beats; sense answers what git cannot, a name reachable from an entry.

A consumer reads published layers and one update step writes them, so nothing
rebuilds from scratch. A layer missing in CI fails loudly; locally it is built.

The design question is *whose answer are we ignoring*, and it is answered by
reading. Neither defect above would have survived it being asked, and neither
was caught by three journals of measurements.
