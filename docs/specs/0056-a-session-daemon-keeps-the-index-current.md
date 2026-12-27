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
- It asks git what the change amounts to, and carries that to the step that owns
  each published state. It does not update anything itself.
- A question waits until the published generation includes every change made
  before the question was asked, and then reads that generation. It does not
  update anything either.
- A burst of changes, however large, costs one update, or two when it began
  during one.

## 2. It notices through a watcher

- **Watchman**, where it already watches the checkout, by the test in
  [spec 0107](0107-the-index-asks-watchman-what-moved.md) §4. The daemon
  subscribes to it. A push only continues the published generation: when the
  subscription drops, the server restarts or a push says `is_fresh_instance`,
  the daemon reconnects and asks `since` the published generation's clock, and
  takes 0107's git source when Watchman cannot vouch for that clock. It never
  resumes from the last batch it was pushed.
- **Its own watcher** otherwise: FSEvents on macOS, inotify on Linux,
  `ReadDirectoryChangesW` on Windows. inotify needs one watch per directory and
  the system limits how many, so on Linux the daemon watches only directories
  git does not ignore. When the limit is reached it names the limit, stops, and
  leaves questions as they are with no daemon.

In both cases it also watches the few files under the git directory that change
the answer without a write in the checkout: `HEAD`, the ref it names,
`packed-refs`, `index` and `info/exclude`. In a linked worktree they lie outside
the checkout, and Watchman reports nothing under `.git` in any.

Git's builtin fsmonitor is not a source. A round trip to it cost 12.6 ms, but it
is off by default, off under an agent's usual sandbox, and absent on Linux, so a
second watcher would be needed wherever the daemon matters most. The daemon never
writes `core.fsmonitor` or `core.untrackedCache`, never starts Watchman and never
adds a watch to it.

An event is a hint that a path moved, never what it moved to. When a watcher
reports that it lost events, the hints are void and the next update takes the git
source.

## 3. It connects the change to git

The watcher says that something moved. Git says what the checkout now is, and
the update already starts from that: a base commit, plus the paths that differ
from it (spec 0107 §2).

- **A path git ignores is dropped on arrival.** `yarn install` and a build write
  tens of thousands of files that no index reads. They start no update and count
  towards no limit.
- **A moved `HEAD` is one change, not thousands.** A branch switch, a pull, a
  rebase or a reset moves `HEAD`. The daemon drops the paths it collected and
  has the update take the git source: `diff-tree` between the generation's base
  commit and `HEAD`, plus what `status` reports. A switch there and back
  before an update starts leaves nothing to read again.
- **While git is writing, nothing starts.** Git holds `index.lock` for as long
  as a checkout, reset or merge writes the tree, and an update begun then would
  publish a tree that never existed. The daemon waits for the lock to go. A lock
  a crashed git left behind is told by its age with no write in the checkout
  since; it stops holding updates back, and the daemon names it.

For each batch the daemon commands the owning step:

- **The source index.** `updateSourceIndex` takes the changed paths as the delta
  since its generation (spec 0107 §2). It hashes only those paths, and reads
  again only the records whose digest or shape moved.
- **Friends.** Any other step that publishes state derived from the checkout
  registers the same way: a name, the paths it owns, and the call that updates
  it. The daemon routes a path to every step that owns it, and runs the steps in
  the order they are registered.


## 4. A flood is throttled

An agent edits one file at a time; a codemod, a generator or a branch switch
writes thousands. Following each write would keep the machine busy on
generations nobody reads.

- **One update at a time.** What arrives while it runs is held and becomes the
  next batch. An update is never cancelled halfway: the log appends a whole
  segment or none.
- **The pending list is bounded.** Past the bound the daemon stops collecting
  paths and keeps one fact: ask git. The bound is where handing the paths over
  costs more than git's answer, measured when this is built.
- **It rests in proportion to the work.** With no question waiting, the daemon
  waits for writes to pause, and after an update that took *t* it starts no
  other for 9 × *t*. So it spends at most a tenth of the time updating, on a
  small repository and a large one, with no setting. An edit after a rest is
  absorbed at once.
- **A flood nobody asked about runs small.** Its files are read on one core.
- **A question lifts the rest and the one-core limit**, and nothing else. It
  does not start a second update or interrupt git. Every question waiting is
  answered by the same next update.

## 5. A question waits for its marker

1. A reader checks the daemon's lock, which the system releases when the daemon
   dies. No lock: it answers from the last publish, as today.
2. It writes a marker, an empty file of its own, into the checkout's cache.
3. The daemon sees the marker, closes the batch there, and has it absorbed. With
   Watchman it first asks for a synced clock, so Watchman has seen what it saw.
4. The daemon publishes, and records beside the generation which markers it
   covers. With nothing pending, it records the marker at once.
5. The reader sees its marker covered, removes it, and reads the generation.

- **It waits for the marker, not for quiet.** Later writes go to the next batch,
  so a generator that never stops cannot hold a question.
- **It waits only for the source index.** A journey, a code map or a follow-up
  still being computed holds no question about a name.
- **It waits out a branch switch.** An answer about the branch that was left is
  wrong, however fast. After a second the reader says on stderr what it waits
  for: `waiting for the index: 4,200 files changed`.
- **It never waits for a dead daemon.** The lock is checked while waiting. When it
  goes, the reader answers from the last publish and says later changes may be
  missing. So does a reader that cannot write a marker.
- **Files, not a socket**, so that a command in a sandbox which reads and writes
  the cache can take part.

On macOS, FSEvents does not promise that a write is delivered before a later
marker. What git wrote is safe, since §3 reads it from git. For other writes the
daemon settles as spec 0107 §3 does (20 ms); a bulk write that arrives later
still is absorbed by the next update, not lost.

## 6. Started and stopped with the agent

- **Started by what somebody installed for their agent**: a session-start hook,
  or the MCP server where there is no hook. By hand it is `variance index
  --watch`. `variance ask` never starts it. A hook runs outside the sandbox the
  agent's commands run in, which a watcher needs.
- **It starts with one full check**, since nothing vouches for what moved while
  it was not running. A question asked meanwhile waits for that check.
- **Stopped with the last session.** A second start on the same checkout adds
  its session to the running daemon, prints its pid and exits 0. The daemon
  exits when the last session it knows has ended, and on `variance index --watch
  --stop`. It does not guess from idle time.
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

Every update the daemon commands is one line on its own output, naming what moved
and what the step reported:

```
variance index: watching this checkout with FSEvents, 194,544 files, pid 41210
src/Button.tsx and 2 more → source index updated: 194,544 files, 3 read again
HEAD moved, 4,200 files differ → source index updated: 194,610 files, 4,200 read again
```

A reader that waited for its marker no longer says later changes may be missing.
A reader with no daemon running prints what it prints today, byte for byte. The
lock, the markers and the pid live next to the published generation, under the
same cache key.

## 8. What earlier decisions said

- [ADR-0040](../context/adr/0040-git-already-named-every-files-content.md) rejected watching the file system for CI, where no
  process came before and an answer would depend on what one saw. The daemon does
  not run in CI. Its events only say when to ask, git says what moved, and
  criterion 3 holds the result to what `variance index` builds.
- [ADR-0069](../context/adr/0069-every-answer-has-an-owner.md) calls starting a daemon nobody asked for an
  overreach on an owner's configuration. This one is started by a hook or a server
  the owner installed, ends with their session, and writes nothing to git's or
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
   and collapsed-directory cases in `packages/sense/src/native.test.ts`.
4. A question asked right after a write includes it, from the CLI and over MCP.
   It returns while another process keeps writing.
5. A branch switch over thousands of files, a rebase of many commits and a
   codemod each publish at most twice, and no generation is published while git
   holds `index.lock`. An install that writes only ignored files publishes none.
6. Under writes that never stop, with no question asked, updates take at most a
   tenth of the time.
7. Killing the daemon while a question waits: the question answers from the last
   publish and says later changes may be missing.
8. Lost events lead to a full update that says why. A reached inotify limit is
   named, and no question is answered as current after it.
9. Ending the last session ends the daemon within one second and removes its
   files. Ending one of two leaves it running.
10. With no daemon running, every reader's output is byte-identical to its output
    before this spec.
11. In an agent's sandbox, a question with nothing changed costs the marker's
    round trip, measured on Kibana.

## 10. Out of scope

- The agent's after-edit hooks (§6). They land after the daemon and its marker.
- Holding an index in the daemon's memory. Reading a generation in place, instead
  of decoding every segment, is the reader's work and lands on its own.
- Starting the daemon from `variance ask`.
- `variance select`, `covering` and `reach`. The same marker can serve them, and
  `select` brings the index up to date itself today.
