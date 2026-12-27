# Spec 0056 — A session daemon keeps the index current

**Built:** `variance daemon`, in `packages/cli/src/commands/daemon*.ts`, and the
wait of a question, in `packages/sense/native/src/cli_daemon.rs`.
**Missing:** anything that starts the daemon with an agent's session.

## 1. The promise

An agent edits and asks in a tight loop. While a daemon keeps the checkout, an
answer holds every edit made before its question, and nobody tells the daemon
what changed. Without a daemon a question answers at once from the last
published index, as before.

## 2. Freshness is a contract, not a guess

- **A question asks to be sure, not to update.** When nothing moved since the
  last update began, it is answered at once. Otherwise it waits for one update.
- **The question follows the edits.** It is a file beside the index. Under
  `fs.watch` it is seen by the watcher that sees the edits. Under Watchman the
  daemon first asks what moved, and Watchman catches up before it answers.
- **What it rests on.** `fs.watch` is only as good as the order in which the
  operating system tells of changes. Two losses are known and covered: after
  more than 1,000 events in a second the checkout counts as changed until the
  daemon hears a file it wrote itself, and a question that was never heard
  within two seconds counts as lost events.
- **Git is compared, not heard.** `HEAD`, git's index and the other files git
  reads before it says what is in the checkout, such as `info/exclude`, are
  compared before every question, because `git add` moves what is indexed and
  writes no source file.
- **Installed packages count, though git ignores them.** The lexicon holds what
  they declare.
- **A cache outside the checkout** is not reached by the watch of the checkout.
  Under `fs.watch` every question then costs an update.
- **A link that leaves the checkout** is not followed: an edit behind it is not
  heard.
- **It covers everything `variance index` publishes.** An update is
  `variance index --wait`: the source index, the code map, the journeys, the
  dependency lexicon and the questions, all before the question is let go.
- **When it cannot be kept, the answer says so.** The daemon died, the update
  failed, or 30 seconds passed: the answer comes from the last published index
  and the reason goes to stderr.

## 3. The states

    idle --change--> dirty --quiet and rested, or asked--> running --> idle or dirty

One update runs at a time. An event says when to update and never what moved:
the update asks git or Watchman for that ([spec 0107](0107-the-index-asks-watchman-what-moved.md)),
so a branch switch and one edit are the same event. That is why a watcher is
safe here where [ADR-0040](../context/adr/0040-git-already-named-every-files-content.md)
rejected one: no answer is built from what a process happened to see, and CI
runs no daemon. An update nobody asked for
waits for 300 ms of quiet, for git's locks, and for nine times the length of the
update before it, which holds background work to a tenth of the time.

## 4. Where changes come from

Watchman, where it already watches the checkout; no server is started and no
watch is added. Otherwise the daemon's own recursive `fs.watch`, because most
checkouts have no Watchman, and git's own monitor is usually off in an agent's
sandbox. When Watchman goes away the daemon says so and carries on with `fs.watch`.

## 5. Why files and not a socket

A sandboxed agent may write its checkout, and may not open a socket or see the
daemon's process. So a question is a file, and the daemon proves it runs by
holding a file locked, which the kernel lets go however the daemon ends.

## 6. Out of scope

- A second way to update an index: the daemon only schedules `variance index`.
- Holding an index in the daemon's memory.
- Starting the daemon from a question.
