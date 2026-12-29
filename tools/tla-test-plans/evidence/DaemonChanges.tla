------------------------- MODULE DaemonChanges -------------------------
\* Promises: ../source-index.md
\* Part: the list of changed files that `variance daemon` gives a run, so that the run need not
\*   scan the checkout for them itself.
\* Question: does the list hold every file that differed from the commit when the run asked, and
\*   does a run that cannot have such a list get none?
\* If wrong: a run takes an edited file for unchanged, and skips the test that fails on it.
\* Leaves out: whether the index holds the edits, which is DaemonQuestion.tla's; a file git ignores,
\*   which no list holds and whose writes take none back; more changed files than the
\*   daemon keeps; the full check that is due every ten minutes; and an unheard edit that leaves a
\*   file's size and times as they were, which git does not see either.
\* Held by: `tracking` in `packages/cli/src/commands/daemon.ts`, through `daemon-changes.tla.test.ts`
\*   beside it. `daemon-watch.ts` finds unheard edits, and drops what the index update writes.
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

\* `checked-once-asked` is the right one: git is asked once the question came, about every file that
\*   may differ or whose times moved unheard, and its answer is given unless something was heard to
\*   move since. The wrong ones:
\*   `starts-clean`: a daemon that has just started takes the checkout for unchanged.
\*   `silence-is-clean`: a file nobody was told of is taken for unchanged. A write through a memory
\*      map is told only when the map is closed, and Watchman may never tell of it.
\*   `seen-once-read`: the stamp is taken after git read the file, and an edit in between is lost.
\*   `loss-is-nothing`: the system says that it lost events, and git is asked about the known files.
\*   `rule-is-one-file`: an edited ignore rule is one file, and not all the files it speaks of.
\*   `commits-unseen`: a commit writes no file of the checkout, and nobody compares git's own state.
\*   `heard-meanwhile-is-checked`: a file heard of while git was reading is taken for read.
\*   `failed-is-clean`: git could not answer, and that is taken for no change.
\*   `kept-whatever-moved`: the list waits for the index, and is given though a file moved meanwhile.
\*   `commits-unseen-at-the-end`: the same list, and it was a commit that moved it.
\*   `own-writes-are-edits`: the index update's own files take the list back, so there never is one.
CONSTANTS Policy, Changes
VARIABLES edits, stamp, differs, events, git, seen, may, check, asked, was, kind, held, sound, wasnt, said, list, steps, whole, spent
vars == <<edits, stamp, differs, events, git, seen, may, check, asked, was, kind, held, sound, wasnt, said, list, steps, whole, spent>>

Paths == {"a", "b"}
Unknown == Paths \cup {"all"}
\* One thing goes wrong in a history, or the daemon hears its own writes, and `Changes` changes are made.
Once(what) == spent.once = {}
Spend(what) == spent' = [spent EXCEPT !.once = @ \cup {what}]
\* `was` and `wasnt` are the files that differed, and did not, at some moment since the question.
Toggle(path) == /\ differs' = IF path \in differs THEN differs \ {path} ELSE differs \cup {path}
                /\ was' = IF asked /\ path \notin differs THEN was \cup {path} ELSE was
                /\ wasnt' = IF asked /\ path \in differs THEN wasnt \cup {path} ELSE wasnt
Change == spent.changes < Changes /\ spent' = [spent EXCEPT !.changes = @ + 1]
NoCheck == [on |-> "no", asks |-> FALSE, names |-> {}]
Took(step) == steps' = Append(steps, step)

\* `edits` counts the writes of `a`, whose size and times tell them apart, and `stamp` is the last one the
\*   daemon saw. `may` is every file that may differ, with "all" beside them when nothing is known.
Init == /\ differs \in {{}, {"a"}, {"b"}} /\ events = <<>> /\ git = FALSE
        /\ seen = IF Policy = "starts-clean" THEN {} ELSE {"all"}
        /\ may = IF Policy = "starts-clean" THEN {} ELSE Unknown
        /\ check = NoCheck /\ asked = FALSE /\ was = {} /\ kind \in {"at once", "with the index"}
        /\ held = "no" /\ sound = FALSE /\ wasnt = {} /\ said = "nothing" /\ list = {}
        /\ steps = <<>> /\ whole = 0 /\ spent = [changes |-> 0, once |-> {}]
        /\ edits = Cardinality(differs \cap {"a"}) /\ stamp = 0

\* The world.
Edit == /\ Change /\ Toggle("a") /\ edits' = edits + 1 /\ UNCHANGED stamp /\ events' = Append(events, "a")
        /\ UNCHANGED <<git, seen, may, check, asked, kind, held, sound, said, list, steps, whole>>
\* The same, and no event ever comes.
Silent == /\ Change /\ Toggle("a") /\ edits' = edits + 1 /\ UNCHANGED stamp
          /\ UNCHANGED <<events, git, seen, may, check, asked, kind, held, sound, said, list, steps, whole>>
\* A rule beside `b` is edited, and `b` itself is not.
Rule == /\ Change /\ Toggle("b") /\ events' = Append(events, "rule")
        /\ UNCHANGED <<edits, stamp, git, seen, may, check, asked, kind, held, sound, said, list, steps, whole>>
\* A commit or a reset: another commit to differ from, and no file written.
Commit == /\ Change /\ Toggle("b") /\ git' = TRUE
          /\ UNCHANGED <<edits, stamp, events, seen, may, check, asked, kind, held, sound, said, list, steps, whole>>
Lose == /\ Once("loss") /\ events # <<>> /\ Spend("loss")
        /\ events' = <<"all">> \o SelectSeq(events, LAMBDA event : event = "asked")
        /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, asked, was, kind, held, sound, wasnt, said, list, steps, whole>>
OwnWrite == /\ held # "no" /\ Once("own") /\ Spend("own") /\ events' = Append(events, "own")
            /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, asked, was, kind, held, sound, wasnt, said, list, steps, whole>>
Ask == /\ ~asked /\ asked' = TRUE /\ was' = differs /\ wasnt' = Paths \ differs /\ events' = Append(events, "asked")
       /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, kind, held, sound, said, list, steps, whole, spent>>

\* The daemon. What it hears of ends what git said before, and `sound` is that truth.
HearMove == /\ events # <<>> /\ Head(events) \notin {"asked", "own"}
            /\ events' = Tail(events)
            /\ seen' = seen \cup ({Head(events)} \ IF Policy = "loss-is-nothing" THEN {"all"} ELSE {})
            /\ sound' = FALSE
            /\ held' = IF held = "list" /\ Policy # "kept-whatever-moved" THEN "none" ELSE held
            /\ Took("heard-" \o Head(events))
            /\ UNCHANGED <<edits, stamp, differs, git, may, check, asked, was, kind, wasnt, said, list, whole, spent>>
HearOwn == /\ events # <<>> /\ Head(events) = "own" /\ events' = Tail(events)
           /\ held' = IF held = "list" /\ Policy = "own-writes-are-edits" THEN "none" ELSE held
           /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, asked, was, kind, sound, wasnt, said, list, steps, whole, spent>>

\* One look at a time: what was heard joins what may differ, and git is asked when there is a
\* question, or when nobody knows what moved.
Look(asks) ==
  /\ check.on = "no"
  /\ IF asks THEN events # <<>> /\ Head(events) = "asked" /\ events' = Tail(events)
             ELSE (seen # {} \/ git) /\ UNCHANGED events
  /\ LET compared == git /\ Policy # "commits-unseen"
         \* A question has the times of every tracked file read. `b` differs by its rule or its commit.
         silent == IF asks /\ Policy # "silence-is-clean" /\ stamp # edits THEN {"a"} ELSE {}
         told == seen \cup silent \cup IF compared THEN {"all"} ELSE {}
         now == IF "all" \in told THEN Unknown
                ELSE may \cup (told \cap Paths) \cup IF "rule" \in told /\ Policy # "rule-is-one-file" THEN {"b"} ELSE {}
         asksGit == asks \/ "all" \in told
     IN /\ git' = FALSE /\ may' = now
        /\ stamp' = IF "a" \in told /\ Policy # "seen-once-read" THEN edits ELSE stamp
        /\ check' = IF asksGit THEN [on |-> "asked", asks |-> asks, names |-> now \cap Paths] ELSE NoCheck
        /\ seen' = IF Policy = "heard-meanwhile-is-checked" /\ asksGit THEN told ELSE {}
        /\ sound' = asks
        /\ held' = IF git /\ held = "list" /\ Policy # "commits-unseen" THEN "none" ELSE held
        /\ steps' = steps \o (IF git THEN <<"commit">> ELSE <<>>) \o (IF silent # {} THEN <<"stat-a">> ELSE <<>>)
                   \o <<IF asks THEN "asked" ELSE "look">>
        /\ whole' = whole + IF asksGit /\ "all" \in now THEN 1 ELSE 0
  /\ UNCHANGED <<edits, differs, asked, was, kind, wasnt, said, list, spent>>

Answer(what) == said' = what
\* Git reads the files, and its answer arrives later: a file may move in between.
Read == /\ check.on = "asked" /\ check' = [check EXCEPT !.on = "read", !.names = differs \cap @]
        /\ Took(CASE differs = {} -> "differs-" [] differs = Paths -> "differs-ab"
                  [] differs = {"a"} -> "differs-a" [] OTHER -> "differs-b")
        /\ UNCHANGED <<edits, stamp, differs, events, git, seen, may, asked, was, kind, held, sound, wasnt, said, list, whole, spent>>
Checked(good) ==
  /\ check.on = "read" /\ (good \/ Once("failure"))
  /\ IF good THEN UNCHANGED spent ELSE Spend("failure")
  /\ LET found == check.names
         gives == good /\ (sound \/ Policy = "kept-whatever-moved")
     IN /\ may' = IF good THEN found ELSE IF Policy = "failed-is-clean" THEN {} ELSE Unknown
        /\ check' = NoCheck
        \* What git found stays in `may`, so its stamp may be a later one.
        /\ stamp' = IF good /\ ("a" \in found \/ Policy = "seen-once-read") THEN edits ELSE stamp
        /\ seen' = IF Policy = "heard-meanwhile-is-checked" THEN {} ELSE seen
        /\ Took(IF good THEN "checked" ELSE "failed")
        /\ IF ~check.asks THEN UNCHANGED <<held, sound, said, list>>
           ELSE /\ list' = found /\ sound' = (good /\ sound)
                /\ IF kind = "at once" THEN Answer(IF gives THEN "list" ELSE "none") /\ UNCHANGED held
                   ELSE held' = (IF gives THEN "list" ELSE "none") /\ UNCHANGED said
  /\ UNCHANGED <<edits, differs, events, git, asked, was, wasnt, kind, whole>>

\* The index holds the edits, and the list that waited for it is given.
Indexed == /\ held # "no"
           /\ LET compared == git /\ Policy # "commits-unseen-at-the-end"
              IN Answer(IF compared THEN "none" ELSE held)
           /\ sound' = (sound /\ ~git)
           /\ steps' = steps \o (IF git THEN <<"commit">> ELSE <<>>) \o <<"indexed">>
           /\ UNCHANGED <<edits, stamp, differs, events, git, seen, may, check, asked, was, kind, held, wasnt, list, whole, spent>>

\* The history ends with the answer.
Next == /\ said = "nothing"
        /\ \/ Edit \/ Silent \/ Rule \/ Commit \/ Lose \/ OwnWrite \/ Ask \/ HearMove \/ HearOwn
           \/ Look(TRUE) \/ Look(FALSE) \/ Read \/ Checked(TRUE) \/ Checked(FALSE) \/ Indexed

Finding(path, outcome) == [subject |-> path, scope |-> "when asked", question |-> "differs", outcome |-> outcome]
pending == asked /\ said = "nothing"
published == said # "nothing"
requested == IF asked THEN {<<path, "when asked", "differs">> : path \in Paths} ELSE {}
\* Git read the checkout for the question, and nothing was heard to move since. A file edited after
\* the question may be told as it was at any moment since.
Outcomes(path) == (IF path \in was THEN {"yes"} ELSE {}) \cup (IF path \in wasnt THEN {"no"} ELSE {})
readings == IF published /\ sound THEN UNION {{Finding(path, outcome) : outcome \in Outcomes(path)} : path \in Paths} ELSE {}
\* Keeps: ../promises/an-answer-is-read-from-one-version.md
claims == IF said = "list" THEN {Finding(path, IF path \in list THEN "yes" ELSE "no") : path \in Paths} ELSE {}
\* Keeps: ../promises/nobody-looked-is-said.md
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == IF said = "none" THEN requested ELSE {}

\* One history for each order of what the daemon hears. Its own writes never reach the decision.
\* The replay takes the short ones, with one change; the proof has two, and no bound on the steps.
Told == published /\ Len(steps) <= 8 /\ events = <<>> /\ "loss" \notin spent.once /\ "own" \notin spent.once
RECURSIVE Spelled(_)
Spelled(all) == IF Len(all) = 1 THEN all[1] ELSE all[1] \o " " \o Spelled(Tail(all))
\* What the world did unheard tells no two of them apart once the answer is given.
History == IF Told THEN <<kind, steps, said, list, whole>> ELSE vars
Export == IF Told THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [answered |-> kind, steps |-> Spelled(steps)],
   answers |-> [said |-> said, list |-> IF said = "list" THEN list ELSE {}, whole |-> whole]])) ELSE TRUE
=========================================================================
