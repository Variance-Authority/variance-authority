# Spec 0056 — A session daemon keeps the index current

**Built:** `variance daemon`, in `packages/cli/src/commands/daemon*.ts`, and the
wait of a question, in `packages/sense/native/src/cli_daemon.rs`.
`variance serve` runs it with an agent's session unless the root config sets
`daemon: false`, in `packages/cli/src/commands/serve-connection.ts`.

## 1. The promise

An agent edits and asks in a tight loop. While a daemon keeps the checkout, an
answer holds every edit made before its question, and nobody tells the daemon
what changed. Without a daemon a question answers at once from the last
published index, as before.

## 2. Freshness is a contract, not a guess

- **A question asks to be sure, not to update.** When nothing moved since the
  last update began, and that update made what the question reads, it is
  answered at once. Otherwise it waits for one update.
- **The question follows the edits.** It is a file beside the index, in the
  folder of its kind: for the index, or for a test run's changed files. Without
  Watchman it is seen by the watcher that sees the edits. Under Watchman the
  daemon first asks what moved, and Watchman catches up before it answers.
- **Lost events are told, not guessed.** When the operating system says it
  dropped events, the watch is set anew and everything counts as moved. A
  checkout that cannot be watched at all, such as one past Linux's limit on
  watches, is said once on stderr, and every question then costs an update.
- **Git is compared, not heard.** `HEAD`, git's index and the other files git
  reads before it says what is in the checkout, such as `info/exclude`, are
  compared before every question, because `git add` moves what is indexed and
  writes no source file.
- **Installed packages count, though git ignores them.** The lexicon holds what
  they declare. Everything in `node_modules` counts by its path, but its own dot
  folders, such as `.cache` and `.vite`, which tools and test runners write while
  they run. For any other ignored file the lexicon is asked whether something it
  read has moved, so a package linked from an ignored folder of the checkout
  counts too.
- **A cache outside the checkout** is watched by the same stream on macOS and
  Linux, so a question there still comes after the edits before it. On Windows,
  or on another disk, every question costs an update.
- **A link that leaves the checkout** is not followed: an edit behind it is not
  heard.
- **It covers everything `variance index` publishes.** An update is
  `variance index --wait`: the source index, the code map, the journeys, the
  dependency lexicon and the questions, all before the question is let go. While
  a test runner was the last to ask, an update is the source index alone, and
  the next ordinary question makes the rest.
- **When it cannot be kept, the answer says so.** The daemon died, the update
  failed, or 30 seconds passed: the answer comes from the last published index
  and the reason goes to stderr. A test run waits 2 seconds for the changed
  files and then has git read the checkout, as it does where no daemon runs.

## 3. The states

    idle --change--> dirty --quiet and rested, or asked--> running --> idle or dirty

One update runs at a time. The path in an event decides whether an update is due
and which files git is asked about for a test run, never what the update reads:
it asks git or Watchman for that ([spec 0107](0107-the-index-asks-watchman-what-moved.md)),
so a branch switch and one edit are the same event. That is why a watcher is
safe here where [ADR-0040](../context/adr/0040-git-already-named-every-files-content.md)
rejected one: no answer is built from what a process happened to see alone,
and CI runs no daemon. A list for a test run is git's reading, taken after the
question, and any doubt about what was heard withdraws it. An update nobody asked for
waits for 300 ms of quiet, for git's locks, and for nine times the length of the
update before it, which holds background work to a tenth of the time.

## 4. Where changes come from

Watchman, where it already watches the checkout; no server is started and no
watch is added. Otherwise the daemon's own watcher, in Rust over
the `notify` crate, because most
checkouts have no Watchman. Git's own monitor does not stand in for it: it is
asked and never tells, so every question would still pay for the asking. On a
Kibana checkout where nothing changed, `git status` alone takes 0.71 s with the
monitor on and 0.86 s with it off, against 0.17 s for a whole question to the
daemon. It is also asked over a socket, which an agent's sandbox may close: git
then reports an error and reads the checkout, in 0.90 s.

A file written through a memory map makes no event for either watcher until it is
closed, though git would see it. So while git reads what was heard, the daemon
compares the times and size of every tracked file with those it holds in memory,
which takes 0.08 s on Kibana, and has git read what moved unheard. A test run and
a source question both wait for this; an ordinary question does not, and can miss
such an edit until the file is closed or one of those two asks.

```mermaid
sequenceDiagram
  participant R as Test run
  participant D as Daemon
  participant O as Watcher
  participant G as git
  R->>R: stamp git's index file
  R->>O: leave an empty question file
  O->>D: edits, then the question, in order
  D->>D: stamp the files heard of
  par
    D->>G: status of the files heard of or known to differ
  and
    D->>D: compare every tracked file with its last stamp
  end
  opt some file moved unheard
    D->>G: status again, with those files
  end
  D->>R: write the list in the question file
  R->>R: use it if git's index file kept its stamp
  D->>D: update the source index, when it is behind
```

When Watchman goes away the daemon says so and carries on with its own.
Large checkouts are better served by Watchman: on Linux the daemon's watcher
needs one watch for each folder.

## 5. Why files and not a socket

A sandboxed agent may write its checkout, and may not open a socket or see the
daemon's process. So a question is a file, and the daemon proves it runs by
holding a file locked, which the kernel lets go however the daemon ends.

## 6. What discharges this

Measured on macOS, without Watchman, on a checkout of 125,911 files unless said
otherwise. Linux runs the same tests in CI. Windows was never run.

| Asked | Found |
| --- | --- |
| A question after an edit holds it | 60 random adds, deletes and moves in a small repository, each followed at once by a question: none stale, 0.30 s at the median, 0.35 s at most |
| An idle daemon costs under 1% of a core | 0.15% over a minute |
| Nothing moved | 0.13 to 0.16 s for a question |
| An importer added or removed | 2.1 to 2.2 s, and the answer names it or no longer does |
| 20,000 files added, then removed | 4.2 s and 5.3 s |
| An edit, a delete, a branch switch and a lost cache end in the right answer | `daemon.integration.test.ts` |
| Without a daemon nothing changes | a question answers at once from the last index |

One thing is left open on purpose: a daemon started by hand outlives the process that started
it. An agent's shell that starts it in the background exits at once.

## 7. Out of scope

- A second way to update an index: the daemon only schedules `variance index`.
- Holding an index in the daemon's memory.
- Starting the daemon from a question, or where the config turns it off.
