# Spec 0056 — A session daemon keeps the index current

**Missing:** something that runs the index update when a file changes, and lets
a question wait until the update that covers it is published. Today a reader
answers from the last `variance index`. A file that imports `foo`, added after
that publish, is missing from `variance ask uses --name foo`, and from
`docs_uses` over MCP, where nothing says it may be
([#3171](https://github.com/Variance-Authority/variance-authority/issues/3171)).
Where Watchman cannot answer, an update has to look at the whole checkout to find
out that nothing moved: 1.45–1.56 s on seven copies of Material UI (288,197 paths,
194,544 records, [journal 0072](../context/journal/0072-the-no-op-update-was-three-defects.md),
September 2026), and about 6 s reported on Kibana in an agent's sandbox, which
keeps a command from reaching Watchman (#3171). An agent edits and asks in a tight
loop, so it pays that on every question or reads an old index.

## 1. The promise

An agent's session will run one daemon per checkout. While it runs:

- **A question waits** until the published index includes every change made
  before it was asked, and then reads that index. When that cannot be vouched
  for, the answer says later changes may be missing (§4).
- **The daemon decides only when to update.** It runs the update `variance index`
  runs, and hands it nothing. What moved, what git ignores and how a change
  relates to the commit are that update's to find out, as they are today.
- **A branch switch or a mass edit does not set off a flood.** However many files
  it writes, it costs one update or two, unless it outlasts the rest of §3.

## 2. What wakes it, and how that connects to git

The daemon keeps one fact: something may have moved since the last update began.
Two things set it:

- **Watchman**, where it already watches the checkout, by the test in
  [spec 0107](0107-the-index-asks-watchman-what-moved.md) §4. The daemon
  subscribes, and a push means only that something moved. The subscription leaves
  out our own cache, or each update would wake the next.
- **A question** (§4), with Watchman or without.

Without Watchman nothing tells the daemon about an edit. It does not guess and
does not poll: a question starts the update, and waits for the whole of it. The
answer is as current, and slower. The daemon's first line says that Watchman would
start that work at the edit instead. On Windows the update has no Watchman client
yet, so a daemon there works as it does without Watchman.

The update then relates the change to git, the same way for every caller:

- It asks Watchman what moved since the clock the published index carries, or git
  when Watchman does not answer (spec 0107 §3). So when Watchman stops during a
  session, only the early start is lost, and no answer is wrong for it. The daemon
  tries to subscribe again.
- It compares `HEAD`, git's index and git's configuration with what they were at
  the last publish. A commit, a branch switch or `git restore` is seen there.
- It drops the paths git ignores. An install wakes the daemon under Watchman, and
  its update publishes nothing.

After the source index, the daemon has the questions store, `<index>.help.bin`,
made from it by the call that makes it today, `publishWorkspaceFromIndex`, since a
name question reads both. It makes none of the other things
`variance index` makes afterwards: a journey, the code map and the dependency
lexicon are not what finds a name in the workspace. An answer that reads one of
them says so (§4).

The daemon watches one folder, that of the markers (§4), which is ours. It never
watches the checkout's files or git's, never writes `core.fsmonitor` or
`core.untrackedCache`, never starts Watchman and never adds a watch to it.

## 3. A flood is throttled

A codemod, a generator or a branch switch writes thousands of files. Following
each write would keep the machine busy on indexes nobody reads.

- **One update at a time**, across the repository's worktrees, by the turn
  `variance index` already takes. What moves meanwhile is left for the next.
- **It waits for a pause, which Watchman finds.** Watchman pushes once the writes
  have paused, and holds the push while git's `index.lock` is there. So a branch
  switch or a codemod is one push at its end, and the daemon needs no pause or limit
  of its own. Both were checked on Watchman 2026.10.26 on macOS. Writes that never
  pause bring no push: the index is then updated by the next question. In a linked
  worktree, whose lock lies outside the checkout, Watchman does push during a
  switch, and the rest below is what bounds it.
- **It rests in proportion to the work.** After an update that took *t*, the
  questions store included, it starts no other for 9 × *t*. So it spends at most a
  tenth of the time updating one checkout, on a small repository and a large one,
  with no setting.
- **A question lifts the rest**, and nothing else. It does not start a second
  update. All questions waiting when an update starts are answered by it.
- **A failed update is not repeated by itself.** The fact in §2 stays set, and the
  next push or question tries again.

## 4. A question waits for its marker

1. A reader looks for the daemon: the process named beside the daemon's lock, still
   alive. It never takes the lock to find out, because a daemon starting then would
   take the reader for another daemon. No daemon: it answers from the last publish,
   as today.
2. It writes a marker, an empty file of its own, into a folder in the checkout's
   cache.
3. The daemon sees the marker and starts an update. A marker that arrives while
   one runs is not covered by it, and needs the next.
4. When the source index and the questions store made from it are both current,
   the daemon records which markers that covers, and whether the answer is certain
   (below). An update that finds nothing to publish covers them too.
5. The reader reads the index and removes its marker, which it does however its
   wait ends. The daemon removes any older than the limit below.

Later writes do not extend the wait, so a generator that never stops cannot hold a
question. After a second the reader says on stderr what it waits for: the running
update, or the checkout whose update holds the turn.

**It never waits without end.** It answers from the last publish and says later
changes may be missing when:

- the daemon dies, or the marker cannot be written;
- the update for its marker failed, with the reason;
- 30 seconds have passed. They also bound the wait `variance ask` has today for the
  follow-ups of another `variance index`, which has no limit. A marker whose event
  was lost ends here too, unless an update meanwhile finds it: the daemon lists the
  folder when it starts and after each update. An update that takes longer than the
  limit costs each question asked during it the whole 30 seconds.

**The warning goes only when the answer is certain.** It stays when:

- **Git was writing.** `index.lock` is there when the update ends, or `HEAD` or
  git's index moved while it ran. The update may have read half of a branch switch.
  The question does not wait for git: under `git commit -a` git holds the lock until
  the `pre-commit` hook ends, and a question asked in that hook would wait for its
  own parent.
- **A file-system monitor vouched**, Watchman or git's own. A write may be reported
  after the marker that followed it: FSEvents promises no order (spec 0107 §3). Such
  an answer keeps the warning on each system until criterion 5 passes there. The
  next update absorbs a write reported late.
- **The answer read something else**: the code map, a journey or the dependency
  lexicon, which the daemon does not make (§2). `ask orient` with no file reads the
  code map, and `docs_stack` the lexicon. The warning then names what was read and
  that `variance index` brings it up to date.

Where git looked at the files itself, it looked after the marker, and nothing is
late.

**Files, not a socket**, so that a command in a sandbox that can read and write the
cache can take part. The reader does not run the update itself, because in a
sandbox it cannot reach Watchman, and because many questions share one update.

Over MCP the wait replaces today's check, which looks again only at the files an
answer named. With no daemon that check stays.

## 5. Started and stopped with the agent

- **Started by what somebody installed for their agent**: a session-start hook, or
  the MCP server where there is no hook. The setup page of each says that it
  starts a process. Each runs `variance daemon`, as a person can by hand. It
  is a command of its own: `variance index` ends once it has published, and
  `variance watch` holds a live run. `variance ask` never starts the daemon.
  A hook runs outside the sandbox the agent's commands run in, where Watchman can
  be reached, and where the check that takes about 6 s on Kibana took about 1.0 s
  ([#1365](https://github.com/Variance-Authority/variance-authority/issues/1365)).
- **It starts with one update**, after it has subscribed, so that a write during
  the update is not lost.
- **Stopped with the last session.** Whoever starts it passes the pid of the
  session: the agent for a hook, the server for MCP, the shell by hand. A second
  start on the same checkout prints the running daemon's pid and exits 0 once that
  daemon has accepted its session. When that daemon is just ending, the second start
  takes the lock and becomes the daemon. The daemon exits when the last session has ended. It does not
  guess from idle time.
- **One per checkout**, by a lock of the index turn's kind on a file of its own,
  which the system releases when the daemon dies. A worktree is a checkout of its
  own. Where the file system refuses the lock, no daemon starts.
- **Not in CI**, which runs `variance index` once and has no session.
- **At the session's priority.** Whatever starts it never uses `nice`, a background
  QoS, or a launchd `ProcessType` of `Background`. Under `taskpolicy -c background`
  the addon reads 10–30× slower, and the process can neither raise itself out of
  that clamp nor reliably detect it (journal 0073).

## 6. What the user sees

The daemon prints who tells it about changes, and then the line `variance index`
prints for each update that published something:

```
variance daemon: Watchman watches this checkout, pid 41210
source index updated: 194,544 files, 3 read again
```

With no daemon, `variance ask` prints what it prints today, byte for byte, and an
MCP answer gains the line `variance ask` already prints, that later changes may be
missing. With one, the line goes where §4 lets it.

The lock, the markers and the pid live next to the published index, under the same
cache key.

## 7. What earlier decisions said

- [ADR-0040](../context/adr/0040-git-already-named-every-files-content.md)
  rejected watching the file system, and the chart's "Not ours" table gives what
  moved to Watchman where the adopter runs it, and to git. Both stand: the update
  asks those two, and there is no watcher over the checkout's files.
- [ADR-0069](../context/adr/0069-every-answer-has-an-owner.md) calls starting a
  daemon nobody asked for an overreach on an owner's configuration. This one is
  started by a hook or a server the owner installed, ends with their session, and
  writes nothing to git's or Watchman's configuration.
- [#1581](https://github.com/Variance-Authority/variance-authority/issues/1581)
  made `ask` stop updating the index, because that took 6.4–7.0 s inside a question
  on Kibana. `ask` still does not update it. It waits only where a daemon runs, and
  under Watchman the work usually started at the edit.

## 8. What will discharge this spec

1. With Watchman, on the seven-Material-UI corpus, one edited file is published
   within 250 ms of the write, Watchman's pause left out, by a new row in
   `packages/sense/scripts/published-index.mjs`. The figure above is older than the
   update's Watchman client, so today's is measured first. What it misses is the
   work of spec 0107 §2, and no other criterion waits for that.
2. With nothing moving, the daemon uses under 1% of one core.
3. After an edit, an add, a delete, a rename, a checkout, `git restore` of an indexed
   edit and a new directory with files already in it, a question's index equals the
   one `variance index` publishes over the same tree, with Watchman and without.
4. A question asked right after a write includes it, a new declaration and a new
   importer both, from the CLI and over MCP, with the cache inside the checkout and
   outside it, with Watchman and without. It returns while another process keeps
   writing. It also does so when `variance select` published the source index first
   and left the questions store behind.
5. With Watchman on macOS and on Linux each, on a busy machine, a question
   asked right after another program wrote 10,000 files includes them all, over
   enough runs to say how rare a miss is. The warning goes from a system only when
   no run there missed one.
6. With Watchman and no question asked, a branch switch over thousands of files and
   a codemod each publish at most twice when they end within the rest of §3, and an
   install that writes only ignored files publishes nothing.
7. With Watchman and no question asked, in a checkout and in a linked worktree,
   updates take at most a tenth of the time through a rebase of many commits and
   under writes that pause and start again.
8. A question answers from the last publish and says later changes may be missing
   when the daemon is killed while it waits, when the update fails, and when 30
   seconds pass. One asked from a `pre-commit` hook under `git commit -a`, or during a
   branch switch, returns without waiting for git and says the same. After a package
   is added, an answer that reads the code map or the dependency lexicon keeps the
   warning, where an answer about a name may drop it.
9. When Watchman stops during a session, the next question still includes every
   change made before it.
10. Ending the last session ends the daemon within one second and removes its files.
    Ending one of two leaves it running, and a session that starts while the last one
    ends has a daemon.
11. With no daemon, `variance ask` prints byte for byte what it printed before this
    spec, and `docs_uses` differs only by the added line.
12. On Kibana, in an agent's sandbox, with Watchman, a question with nothing changed
    and one after a one-line edit are each answered sooner with the daemon than by
    running `variance index` first. The same two are recorded without Watchman.

## 9. Out of scope

- A hook that tells the daemon about an edit the agent just made. It would be a
  head start and never the source of truth: `sed`, `git checkout`, a generator and
  the person's own editor go past it.
- Holding an index in the daemon's memory.
- Starting the daemon from `variance ask`.
- `variance select`, `covering` and `reach`. The same marker can serve them, and
  `select` brings the source index up to date itself today.
- A watcher of our own over the checkout's files. It would take the wait of §2 away
  from a large checkout without Watchman. The chart gives that question to a
  neighbour, so it is a scope decision of its own.
