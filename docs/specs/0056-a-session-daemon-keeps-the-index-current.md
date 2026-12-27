# Spec 0056 — A session daemon keeps the index current

**Missing:** something that runs the index update when a file changes, and lets
a question wait until the update that covers it is published. Today a reader
answers from the last `variance index`. A file that imports `foo`, added after
that publish, is missing from `variance ask uses --name foo`, and from
`docs_uses` over MCP, where nothing says it may be
([#3171](https://github.com/Variance-Authority/variance-authority/issues/3171)).
An update has to look at the whole checkout to find out that nothing moved:
1.45–1.56 s on seven copies of Material UI (288,197 paths, 194,544 records,
[journal 0072](../context/journal/0072-the-no-op-update-was-three-defects.md)),
and about 6 s reported on Kibana in an agent's sandbox (#3171). An agent edits
and asks in a tight loop, so it pays that on every question or reads an old
index.

## 1. The promise

An agent's session will run one daemon per checkout. While it runs:

- **A question waits** until the published index includes every change made
  before it was asked, and then reads that index. When that cannot be vouched
  for, the answer says later changes may be missing (§4).
- **The daemon decides only when to update.** It runs the update `variance index`
  runs, and hands it nothing. What moved, what git ignores and how a change
  relates to the commit are that update's to find out, as they are today.
- **A branch switch or a mass edit does not set off a flood.** However many files
  it writes, it costs one update, or two when it began during one. One that
  outlasts the limits of §3 costs more, each followed by a rest.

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
start that work at the edit instead.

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
made from it, since a name question reads both. It makes none of the other things
`variance index` makes afterwards: a journey, the code map and the dependency
lexicon hold no question about a name.

The daemon watches one folder, that of the markers (§4), which is ours. It never
watches the checkout's files or git's, never writes `core.fsmonitor` or
`core.untrackedCache`, never starts Watchman and never adds a watch to it.

## 3. A flood is throttled

A codemod, a generator or a branch switch writes thousands of files. Following
each write would keep the machine busy on indexes nobody reads.

- **One update at a time**, across the repository's worktrees, by the turn
  `variance index` already takes. What moves meanwhile is left for the next.
- **It waits for a pause.** With no question waiting, an update starts after a
  short pause in the writes, and after a set limit when they never pause. Both are
  measured when this is built.
- **It rests in proportion to the work.** After an update that took *t*, the
  questions store included, it starts no other for 9 × *t*. So it spends at most a
  tenth of the time updating, on a small repository and a large one, with no
  setting.
- **It starts nothing while git writes.** Git holds `index.lock` while a checkout,
  reset or merge writes the tree. When an update is due and the lock is there, the
  daemon looks again a few times a second until it is gone. It never decides that
  a lock is stale. A git command that begins during an update is the same risk
  `variance index` has, and is not made different here.
- **A question lifts the pause and the rest**, and nothing else. It does not start
  a second update or go past `index.lock`. All questions waiting when an update
  starts are answered by it.
- **A failed update is not repeated by itself.** The fact in §2 stays set, and the
  next push or question tries again.

## 4. A question waits for its marker

1. A reader checks the daemon's lock, which is the index turn's kind on a file of
   its own: the system releases it when the daemon dies. No lock: it answers from
   the last publish, as today.
2. It writes a marker, an empty file of its own, into a folder in the checkout's
   cache.
3. The daemon sees the marker and starts an update. A marker that arrives while
   one runs is not covered by it, and needs the next.
4. When the source index and the questions store made from it are both current,
   the daemon records which markers that covers, and whether a file-system monitor
   vouched for the answer. An update that finds nothing to publish covers them too.
5. The reader reads the index and removes its marker, which it does however its
   wait ends. The daemon removes any older than the limit below.

Later writes do not extend the wait, so a generator that never stops cannot hold a
question. After a second the reader says on stderr what it waits for: the running
update, the checkout whose update holds the turn, or git's lock.

**It never waits without end.** It answers from the last publish and says later
changes may be missing when:

- the daemon's lock goes, or the marker cannot be written;
- the update for its marker failed, with the reason;
- `GIT_INDEX_FILE` is set. Git sets it for a `pre-commit` hook, and under `git
  commit -a` holds `index.lock` until that hook ends, so a question asked there
  would wait for its own parent. It does not wait at all;
- 30 seconds have passed. The line names git's lock when that is what stood in the
  way. A marker whose event was lost ends here too, unless an update meanwhile
  finds it: the daemon lists the folder when it starts and after each update.

**Whether the warning goes depends on who answered.** Where git looked at the
files itself, it looked after the marker, and the warning goes. Where Watchman or
git's own monitor vouched, a write may be reported after the marker that followed
it: FSEvents promises no order (spec 0107 §3). Such an answer keeps the warning on
each system until criterion 5 passes there. The next update absorbs a write
reported late.

**Files, not a socket**, so that a command in a sandbox that can read and write the
cache can take part. The reader does not run the update itself, because in a
sandbox it cannot reach Watchman, and because many questions share one update.

Over MCP the wait replaces today's check, which looks again only at the files an
answer named. With no daemon that check stays.

## 5. Started and stopped with the agent

- **Started by what somebody installed for their agent**: a session-start hook, or
  the MCP server where there is no hook. The setup page of each says that it
  starts a process. By hand it is `variance index --watch`. `variance ask` never
  starts it. A hook runs outside the sandbox the agent's commands run in, where
  Watchman can be reached, and where the check that takes about 6 s on Kibana took
  about 1.0 s ([#1365](https://github.com/Variance-Authority/variance-authority/issues/1365)).
- **It starts with one update**, after it has subscribed, so that a write during
  the update is not lost.
- **Stopped with the last session.** Whoever starts it passes the pid of the
  session: the agent for a hook, the server for MCP, the shell by hand. A second
  start on the same checkout adds its session to the running daemon, prints its
  pid and exits 0. The daemon exits when the last session has ended. It does not
  guess from idle time.
- **One per checkout.** A worktree is a checkout of its own.
- **Not in CI**, which runs `variance index` once and has no session.
- **At the session's priority.** Whatever starts it never uses `nice`, a background
  QoS, or a launchd `ProcessType` of `Background`. Under `taskpolicy -c background`
  the addon reads 10–30× slower, and the process can neither raise itself out of
  that clamp nor reliably detect it (journal 0073).

## 6. What the user sees

The daemon prints who tells it about changes, and then the line `variance index`
prints for each update that published something:

```
variance index: Watchman watches this checkout, pid 41210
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
   within 250 ms of the write, the pause of §3 left out, by a new row in
   `packages/sense/scripts/published-index.mjs`. Today's update takes over a second
   there with nothing moved, so this waits for spec 0107 §2. The daemon does not:
   every other criterion can pass on today's update.
2. With nothing moving, the daemon uses under 1% of one core.
3. After an edit, an add, a delete, a rename, a checkout, `git restore` of an indexed
   edit and a new directory with files already in it, a question's index equals the
   one `variance index` publishes over the same tree, with Watchman and without.
4. A question asked right after a write includes it, a new declaration and a new
   importer both, from the CLI and over MCP, with the cache inside the checkout and
   outside it, with Watchman and without. It returns while another process keeps
   writing. It also does so when `variance select` published the source index first
   and left the questions store behind.
5. With Watchman on macOS, Linux and Windows each, on a busy machine, a question
   asked right after another program wrote 10,000 files includes them all, over
   enough runs to say how rare a miss is. The warning goes from a system only when
   no run there missed one.
6. With Watchman and no question asked, a branch switch over thousands of files, a
   rebase of many commits and a codemod each publish at most twice when they end
   within the limits of §3, an install that writes only ignored files publishes
   nothing, and no update starts while `index.lock` is there.
7. With Watchman, under writes that never stop and with no question asked, updates
   do happen, and take at most a tenth of the time.
8. A question answers from the last publish and says later changes may be missing
   when the daemon is killed while it waits, when the update fails, when 30 seconds
   pass, and at once when asked from a `pre-commit` hook under `git commit -a`.
9. When Watchman stops during a session, the next question still includes every
   change made before it.
10. Ending the last session ends the daemon within one second and removes its files.
    Ending one of two leaves it running.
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
