# Spec 0056 — A session daemon keeps the index current

**Missing:** something that notices a change while an agent works, has the
owning step absorb it, and lets a question wait until it has. Today the
published source index is only as current as the last `variance index`, and a
reader answers from the last publish. A file that imports `foo`, added after
that publish, is missing from `variance ask uses --name foo`, and from
`docs_uses` over MCP, where nothing says it may be
([#3171](https://github.com/Variance-Authority/variance-authority/issues/3171)).
An update has to find out for itself what moved. It lists the tree, asks `git
status`, and walks all 194,544 held records. On seven copies of Material UI
(288,197 paths) that costs 1.45–1.56 s when nothing moved. An agent edits and
asks in a tight loop, so it either pays that on every question or reads a stale
generation.

## 1. The promise

An agent's session will run one daemon per checkout. While it runs:

- It learns that something changed at the moment of the change, and not when a
  question arrives.
- It decides when to update. The existing update, `updateSourceIndex`, decides
  from what, and relates the change to git. The daemon holds no index.
- A question waits until the published generation includes every change made
  before the question was asked, and then reads that generation. When that cannot
  be vouched for, the answer says later changes may be missing (§5). A question
  does not update anything either.
- A branch switch or a mass edit costs one update, or two when it began during
  one, however many files it wrote.

## 2. It notices through a watcher

- **Watchman**, where it already watches the checkout, by the test in
  [spec 0107](0107-the-index-asks-watchman-what-moved.md) §4. The daemon
  subscribes to it, and a push only wakes it. The update then asks Watchman what
  moved since the published generation, as it does with no daemon.
- **Its own watcher** otherwise, from one borrowed library: FSEvents on macOS,
  inotify on Linux, `ReadDirectoryChangesW` on Windows. It names the paths that
  moved. inotify needs one watch per directory and the system limits how many, so
  on Linux the daemon watches only directories git does not ignore. A directory that appears is watched first and listed
  second, and every file in it joins the batch: what was written before the watch
  existed raised no event. The same holds for a directory moved in, on every
  system. When the limit is reached, or the system refuses a watcher, as a
  sandbox may, the daemon names the reason, stops, and leaves questions as they
  are with no daemon.

In both cases it also watches two places apart from the checkout's own files. One
is the folder of markers (§5), by name, because the cache it sits in is ignored by
git or outside the checkout. The other is the files git reads for the
generation's answer, by the list the update records with it (spec 0107 §3), and
`index.lock`. They lie outside a linked worktree, and Watchman reports none of
those under `.git`.

Git's builtin fsmonitor is not a source for the daemon. A round trip to it cost
12.6 ms, but it does not run on Linux, so a watcher of our own is needed anyway,
and its protocol is internal to git. One watcher that behaves the same on three
systems is less to hold than two. Spec 0107 §5 keeps it as a source for an update
that runs with no daemon. The daemon never writes `core.fsmonitor` or
`core.untrackedCache`, never starts Watchman and never adds a watch to it.

An event is a hint that a path moved, never what it moved to. When a watcher
reports that it lost events, the hints are void and the daemon hands the update no
paths.

## 3. It connects the change to git

A generation is a base commit plus the paths that differ from it (spec 0107 §2).
`updateSourceIndex` takes the paths that may have moved, or none, in which case
it finds out from git or Watchman itself. That input is spec 0107's and is not
built yet; it comes first.

- **A path git ignores is dropped on arrival.** `yarn install` and a build write
  tens of thousands of files that no index reads. They start no update and count
  towards no limit.
- **A moved `HEAD` is one change, not thousands.** A branch switch, a pull, a
  rebase or a reset moves `HEAD`. The daemon drops the paths it collected, and
  the update reads the difference between two commits instead. A switch there and
  back before an update starts leaves nothing to read again.
- **Git's own files are checked, not awaited.** Their events may be late or never
  come, so at every marker the daemon compares the stats the generation
  recorded. When one moved, something is pending, and the update takes what 0107
  says for it. When `index` moved, that includes every path the generation holds
  as different from its base, so `git restore` of an indexed edit is seen though
  `HEAD` stayed.
- **Nothing is published while git is writing.** Git holds `index.lock` while a
  checkout, reset or merge writes the tree. No update starts while the lock is
  there. An update that was already running checks again right before it
  appends: when the lock is there or `HEAD` moved since it started, it discards
  its work, and the next one starts after git is done. The daemon never decides
  that a lock is stale. It names one that stays with nothing being written, and
  git itself refuses to work until somebody removes it.
- **A commit in the middle of a rebase is a checkout like any other.** With no
  question waiting, the pause of §4 passes over them.

## 4. A flood is throttled

An agent edits one file at a time; a codemod, a generator or a branch switch
writes thousands. Following each write would keep the machine busy on
generations nobody reads.

- **One update at a time.** The turn `variance index` already takes keeps it so
  across the repository's worktrees. What arrives while it runs is held and
  becomes the next batch. The log appends a whole segment or none.
- **The pending list is bounded.** Past the bound the daemon stops collecting
  paths and keeps one fact: something moved. The update then asks git. The bound
  is where handing the paths over costs more than git's answer, measured when
  this is built.
- **It rests in proportion to the work.** With no question waiting, the daemon
  waits for a short pause in the writes, and for writes that never pause no
  longer than a set limit; both are measured when this is built. After an update
  that took *t*, discarded ones included, it starts no other for 9 × *t*. So it
  spends at most a tenth of the time updating, on a small repository and a large
  one, with no setting. An edit after a rest is absorbed after the pause.
- **A flood nobody asked about runs small.** Its files are read on one core.
- **A question lifts the rest and the one-core limit**, and nothing else. It
  does not start a second update, speed up one already running or interrupt git.
  Every question waiting is answered by the same next update, so many questions
  during a flood cost what one does.

## 5. A question waits for its marker

1. A reader checks the daemon's lock, a file of its own beside the index turn's,
   which the system releases when the daemon dies. No lock: it answers from the
   last publish, as today.
2. It writes a marker, an empty file of its own, into the checkout's cache.
3. The daemon sees the marker, checks git's own files (§3), closes the batch there
   and has it absorbed. With Watchman it first asks for a synced clock, so
   Watchman has seen what it saw.
4. The daemon publishes, and records beside the generation which markers it
   covers. With nothing pending and no update running, it records the marker at
   once.
5. The reader sees its marker covered, removes it, and reads the generation.

The daemon lists the folder of markers when it starts and after lost events, so
a marker whose event was lost is still seen.

- **It waits for the marker, not for quiet.** Later writes go to the next batch,
  so a generator that never stops cannot hold a question.
- **It waits only for the source index.** A journey, a code map or a follow-up
  still being computed holds no question about a name.
- **It waits out a branch switch.** An answer about the branch that was left is
  wrong, however fast. After a second the reader says on stderr what it waits
  for: `waiting for the index: 4,200 files changed`, or which checkout's update
  holds the turn.
- **It never waits without end.** It stops waiting, answers from the last publish
  and says later changes may be missing when:
  - the daemon's lock goes, or the marker cannot be written;
  - the daemon records that the update for its marker failed, with the reason;
  - `index.lock` is there and nothing has been written for a second. Under `git
    commit -a` git holds the lock while the `pre-commit` hook runs, and a question
    asked from that hook would otherwise wait for its own parent;
  - 30 seconds have passed.
- **Files, not a socket**, so that a command in a sandbox which reads and writes
  the cache can take part.

Over MCP the marker replaces the check that runs today, which looks again only at
the files an answer named. With no daemon that check stays.

**On macOS the warning stays until a measurement removes it.** FSEvents does not
promise that a write is delivered before a later marker. What §3 checks is safe.
For other writes the daemon settles as spec 0107 §3 does (20 ms), and a write that
arrives later still is absorbed by the next update. Until criterion 5 shows that
no answer misses one, a question that waited on macOS still says later changes may
be missing.

## 6. Started and stopped with the agent

- **Started by what somebody installed for their agent**: a session-start hook,
  or the MCP server where there is no hook. The setup page of each says that it
  starts a process. By hand it is `variance index --watch`. `variance ask` never
  starts it. A hook runs outside the sandbox the agent's commands run in, which a
  watcher needs.
- **It starts with one full check**, since nothing vouches for what moved while
  it was not running. A question asked meanwhile waits for that check.
- **Stopped with the last session.** A second start on the same checkout adds
  its session to the running daemon, prints its pid and exits 0. A session is the
  process that outlives the start: the agent for a hook, the server for MCP,
  the terminal's shell by hand. The daemon exits when the last session it
  knows has ended. It does not guess from idle time.
- **One per checkout.** A worktree is a checkout of its own.
- **Not in CI.** CI runs `variance index` once. It has no session to watch.
- **At the session's priority.** Whatever starts it, whether a skill, a hook or
  a launcher we ship, starts it at the priority of the process that asked. It
  never uses `nice`, a background QoS, or a launchd `ProcessType` of
  `Background`. Under `taskpolicy -c background` the addon reads 10–30× slower,
  and the process can neither raise itself out of that clamp nor reliably detect
  it (journal 0073). So the launcher is the only place this can be decided.

An after-edit hook may later hand the daemon the paths an agent just wrote. That
is a head start and never the source of truth: `sed`, `git checkout`, a generator
and the person's own editor go past it.

## 7. What the user sees

Every update is one line on the daemon's own output, naming what moved and what
the update reported:

```
variance index: watching this checkout with FSEvents, 194,544 files, pid 41210
src/Button.tsx and 2 more → source index updated: 194,544 files, 3 read again
HEAD moved, 4,200 files differ → source index updated: 194,610 files, 4,200 read again
```

A reader whose marker was covered no longer says later changes may be missing,
except on macOS as §5 says. With no daemon, `variance ask` prints what it prints
today, byte for byte, and an MCP answer gains the line `variance ask` already
prints, that later changes may be missing. The lock, the markers and the pid live
next to the published generation, under the same cache key.

## 8. What earlier decisions said

- [ADR-0040](../context/adr/0040-git-already-named-every-files-content.md)
  rejected watching the file system for CI, where no process came before and an
  answer would depend on what one saw. The daemon does not run in CI. Its events
  name the paths of an ordinary edit, git answers for the rest, and criterion 3
  holds the result to what `variance index` builds. The change that builds the
  watcher amends the ADR and the chart's "Not ours" row, which gives what moved to
  Watchman where the adopter runs it: elsewhere it becomes ours.
- [ADR-0069](../context/adr/0069-every-answer-has-an-owner.md) calls
  starting a daemon nobody asked for an overreach on an owner's configuration. This
  one is started by a hook or a server the owner installed, ends with their session, and writes nothing to git's or
  Watchman's configuration.

## 9. What will discharge this spec

On the seven-Material-UI corpus, measured by
`packages/sense/scripts/published-index.mjs` with a new row per case:

1. One edited file, after a rest, is published within 250 ms of the write,
   measured from the write to the new manifest. This holds for a daemon started
   by the shipped hook or MCP server, not only for one started from a terminal.
2. With nothing moving, the daemon uses under 1% of one core.
3. A generation the daemon published equals the one `variance index` publishes
   over the same tree. This holds across the edit, add, delete, rename, checkout
   and collapsed-directory cases in `packages/sense/src/native.test.ts`, a new
   directory with files already in it, a directory moved in, `git restore` of an
   indexed edit, and a change to `core.excludesFile`.
4. A question asked right after a write includes it, from the CLI and over MCP,
   with the cache inside the checkout and outside it. It returns while another
   process keeps writing.
5. On macOS, on a busy machine, a question asked right after another program
   wrote 10,000 files includes them all, over enough runs to say how rare a miss
   is. The warning goes only when no run missed one.
6. With no question asked, a branch switch over thousands of files, a rebase of
   many commits and a codemod each publish at most twice, and an install that
   writes only ignored files publishes none. No generation is published while git
   holds `index.lock`, a switch that begins during an update included.
7. Under writes that never stop, with no question asked, updates do happen, and
   take at most a tenth of the time.
8. A question answers from the last publish and says later changes may be missing
   when the daemon is killed while it waits, when the update fails, and when it is
   asked from a `pre-commit` hook under `git commit -a`.
9. Lost events lead to a full update that says why. A reached inotify limit is
   named, and no question is answered as current after it.
10. Ending the last session ends the daemon within one second and removes its
    files. Ending one of two leaves it running.
11. With no daemon running, `variance ask` prints byte for byte what it printed
    before this spec, and `docs_uses` differs only by the added line.
12. In an agent's sandbox, a question with nothing changed costs the marker's
    round trip, measured on Kibana.

## 10. Out of scope

- The agent's after-edit hooks (§6). They land after the daemon and its marker.
- Holding an index in the daemon's memory. Reading a generation in place, instead
  of decoding every segment, is the reader's work and lands on its own.
- Starting the daemon from `variance ask`.
- `variance select`, `covering` and `reach`. The same marker can serve them, and
  `select` brings the index up to date itself today.
