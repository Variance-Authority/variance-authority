# Watchman

## What it is

A file-watching server the adopter already runs over the checkout, for an
editor, a bundler or Jest. It keeps a clock per watch and answers which files
moved since any clock it handed out.

## Good at

Saying that nothing moved. An update that held the tree it was made against
asks once and, on an empty answer, lists nothing with git. Saying what moved:
after a branch switch, a reset or a commit, only the files it names are
compared, and the held listing answers for the rest.

## Bad at

Saying what git sees. It reports paths, not whether git tracks or ignores
them, and nothing about git's own inputs outside the watch: the configuration,
the excludes file, HEAD.

## How it breaks

A restarted server has no history back to an old clock and says so as a fresh
instance; `ignore_vcs` hides the directories it names at the watched root;
no server listens; a watch still crawling, or catching up after a switch,
fails a sync bounded to about a second. Each is no answer, and the update lists with git as it would
without Watchman. `ignore_dirs` is not one of them: what the watch ignores is
out of the source, whatever git lists there.

## How you talk to it

Its JSON protocol over the server's socket: `watch-list`, `get-config`,
`clock`, a `since` query, and for `variance daemon` a `subscribe` with
`flush-subscriptions` before each question. The socket comes from `$WATCHMAN_SOCK` or
`watchman --no-spawn get-sockname`. Nothing starts a server or adds a watch.

## Their chart

—
