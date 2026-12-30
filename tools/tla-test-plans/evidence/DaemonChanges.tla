------------------------- MODULE DaemonChanges -------------------------
\* Promises: ../source-index.md
\* Part: the list of changed files that `variance daemon` gives a run, so that the run need not
\*   scan the checkout for them itself.
\* Question: does the list hold every file that differed from the commit when the run asked, and
\*   does a run that cannot have such a list get none?
\* If wrong: a run takes an edited file for unchanged, and skips the test that fails on it.
\* Leaves out: whether the index holds the edits, which no list waits for and which is
\*   DaemonQuestion.tla's; a file git ignores, which no list holds; a batch so long that git
\*   reads the whole checkout for it; an unheard edit that leaves a file's size and times as they
\*   were, which git does not see either; and a new file nobody was told of, which only the full
\*   check that is due every ten minutes finds.
\* Held by: `tracking` in `packages/cli/src/commands/daemon.ts`, through `daemon-changes.tla.test.ts`
\*   beside it. `daemon-watch.ts` finds unheard edits.
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

\* `checked-once-asked` is the right one: git is asked once the question came, about every file that
\*   may differ or whose times moved unheard, and its answer is given at once. The wrong ones:
\*   `starts-clean`: a daemon that has just started takes the checkout for unchanged.
\*   `silence-is-clean`: a file nobody was told of is taken for unchanged. A write through a memory
\*      map is told only when the map is closed, and Watchman may never tell of it.
\*   `found-is-read`: the times are read while git reads, and a file found moved is taken for one git read.
\*   `seen-once-read`: the stamp is taken after git read the file, and an edit in between is lost.
\*   `loss-is-nothing`: the system says that it lost events, and git is asked about the known files.
\*   `rule-is-one-file`: an edited ignore rule is one file, and not all the files it speaks of.
\*   `commits-unseen`: a commit writes no file of the checkout, and nobody compares git's own state.
\*   `heard-meanwhile-is-checked`: a file heard of while git was reading is taken for read.
\*   `failed-is-clean`: git could not answer, and that is taken for no change.
\*   `list-withheld`: git read the files, and the run is told nothing and reads them again.
\*   `answered-before-git`: the list is what the daemon knew before the question, and nobody asks git.
CONSTANTS Policy, Changes
VARIABLES edits, stamp, differs, events, git, seen, may, check, asked, was, wasnt, said, list, steps, whole, spent
vars == <<edits, stamp, differs, events, git, seen, may, check, asked, was, wasnt, said, list, steps, whole, spent>>

Paths == {"a", "b"}
Unknown == Paths \cup {"all"}
\* One thing goes wrong in a history, and `Changes` changes are made.
Once(what) == spent.once = {}
Spend(what) == spent' = [spent EXCEPT !.once = @ \cup {what}]
\* `was` and `wasnt` are the files that differed, and did not, at some moment since the question.
Toggle(path) == /\ differs' = IF path \in differs THEN differs \ {path} ELSE differs \cup {path}
                /\ was' = IF asked /\ path \notin differs THEN was \cup {path} ELSE was
                /\ wasnt' = IF asked /\ path \in differs THEN wasnt \cup {path} ELSE wasnt
Change == spent.changes < Changes /\ spent' = [spent EXCEPT !.changes = @ + 1]
NoCheck == [on |-> "no", asks |-> FALSE, names |-> {}, swept |-> TRUE, moved |-> {}]
Took(step) == steps' = Append(steps, step)

\* `edits` counts the writes of `a`, whose size and times tell them apart, and `stamp` is the last one the
\*   daemon saw. `may` is every file that may differ, with "all" beside them when nothing is known.
Init == /\ differs \in {{}, {"a"}, {"b"}} /\ events = <<>> /\ git = FALSE
        /\ seen = IF Policy = "starts-clean" THEN {} ELSE {"all"}
        /\ may = IF Policy = "starts-clean" THEN {} ELSE Unknown
        /\ check = NoCheck /\ asked = FALSE /\ was = {}
        /\ wasnt = {} /\ said = "nothing" /\ list = {}
        /\ steps = <<>> /\ whole = 0 /\ spent = [changes |-> 0, once |-> {}]
        /\ edits = Cardinality(differs \cap {"a"}) /\ stamp = 0

\* The world.
Edit == /\ Change /\ Toggle("a") /\ edits' = edits + 1 /\ UNCHANGED stamp /\ events' = Append(events, "a")
        /\ UNCHANGED <<git, seen, may, check, asked, said, list, steps, whole>>
\* The same, and no event ever comes.
Silent == /\ Change /\ Toggle("a") /\ edits' = edits + 1 /\ UNCHANGED stamp
          /\ UNCHANGED <<events, git, seen, may, check, asked, said, list, steps, whole>>
\* A rule beside `b` is edited, and `b` itself is not.
Rule == /\ Change /\ Toggle("b") /\ events' = Append(events, "rule")
        /\ UNCHANGED <<edits, stamp, git, seen, may, check, asked, said, list, steps, whole>>
\* A commit or a reset: another commit to differ from, and no file written.
Commit == /\ Change /\ Toggle("b") /\ git' = TRUE
          /\ UNCHANGED <<edits, stamp, events, seen, may, check, asked, said, list, steps, whole>>
Lose == /\ Once("loss") /\ events # <<>> /\ Spend("loss")
        /\ events' = <<"all">> \o SelectSeq(events, LAMBDA event : event = "asked")
        /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, asked, was, wasnt, said, list, steps, whole>>
Ask == /\ ~asked /\ asked' = TRUE /\ was' = differs /\ wasnt' = Paths \ differs /\ events' = Append(events, "asked")
       /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, said, list, steps, whole, spent>>

\* The daemon.
HearMove == /\ events # <<>> /\ Head(events) # "asked"
            /\ events' = Tail(events)
            /\ seen' = seen \cup ({Head(events)} \ IF Policy = "loss-is-nothing" THEN {"all"} ELSE {})
            /\ Took("heard-" \o Head(events))
            /\ UNCHANGED <<edits, stamp, differs, git, may, check, asked, was, wasnt, said, list, whole, spent>>

\* One look at a time: what was heard joins what may differ, and git is asked when there is a
\* question, or when nobody knows what moved.
Look(asks) ==
  /\ check.on = "no"
  /\ IF asks THEN events # <<>> /\ Head(events) = "asked" /\ events' = Tail(events)
             ELSE (seen # {} \/ git) /\ UNCHANGED events
  /\ LET compared == git /\ Policy # "commits-unseen"
         told == seen \cup IF compared THEN {"all"} ELSE {}
         now == IF "all" \in told THEN Unknown
                ELSE may \cup (told \cap Paths) \cup IF "rule" \in told /\ Policy # "rule-is-one-file" THEN {"b"} ELSE {}
         asksGit == asks \/ "all" \in told
     IN /\ git' = FALSE /\ may' = now
        /\ stamp' = IF told \cap {"a", "all"} # {} /\ Policy # "seen-once-read" THEN edits ELSE stamp
        \* A question has the times of every tracked file read too, unless all were just taken.
        /\ check' = IF asksGit THEN [on |-> "asked", asks |-> asks, names |-> now \cap Paths,
                                    swept |-> ~asks \/ "all" \in told, moved |-> {}] ELSE NoCheck
        /\ seen' = IF Policy = "heard-meanwhile-is-checked" /\ asksGit THEN told ELSE {}
        /\ steps' = steps \o (IF git THEN <<"commit">> ELSE <<>>) \o <<IF asks THEN "asked" ELSE "look">>
        /\ whole' = whole + IF asksGit /\ "all" \in now THEN 1 ELSE 0
  /\ UNCHANGED <<edits, differs, asked, was, wasnt, said, list, spent>>

\* The times are read beside git, before or after it read the files. `b` differs by its rule or its commit.
Sweep == /\ check.on # "no" /\ ~check.swept
         /\ LET moved == IF Policy # "silence-is-clean" /\ stamp # edits THEN {"a"} ELSE {}
            IN /\ check' = [check EXCEPT !.swept = TRUE, !.moved = moved]
               /\ stamp' = IF moved = {} THEN stamp ELSE edits
         /\ UNCHANGED <<edits, differs, events, git, seen, may, asked, was, wasnt, said, list, steps, whole, spent>>

\* Git reads the files, and its answer arrives later: a file may move in between.
Read == /\ check.on = "asked" /\ check' = [check EXCEPT !.on = "read", !.names = differs \cap @]
        /\ Took(CASE differs = {} -> "differs-" [] differs = Paths -> "differs-ab"
                  [] differs = {"a"} -> "differs-a" [] OTHER -> "differs-b")
        /\ UNCHANGED <<edits, stamp, differs, events, git, seen, may, asked, was, wasnt, said, list, whole, spent>>
Checked(good) ==
  /\ check.on = "read" /\ check.swept /\ (good \/ Once("failure"))
  /\ IF good THEN UNCHANGED spent ELSE Spend("failure")
  /\ LET found == IF good THEN check.names ELSE {}
         moved == IF Policy = "found-is-read" THEN {} ELSE check.moved
         now == IF good THEN found \cup moved ELSE IF Policy = "failed-is-clean" THEN {} ELSE Unknown
         \* What moved unheard is read by git after it was seen to move, beside all that may differ.
         again == moved # {}
     IN /\ may' = now
        /\ check' = IF again THEN [on |-> "asked", asks |-> TRUE, names |-> now \cap Paths, swept |-> TRUE, moved |-> {}]
                    ELSE NoCheck
        \* What git found stays in `may`, so its stamp may be a later one.
        /\ stamp' = IF good /\ ("a" \in found \/ Policy = "seen-once-read") THEN edits ELSE stamp
        /\ seen' = IF Policy = "heard-meanwhile-is-checked" THEN {} ELSE seen
        /\ steps' = steps \o <<IF good THEN "checked" ELSE "failed">> \o IF again THEN <<"found-a">> ELSE <<>>
        /\ whole' = whole + IF again /\ "all" \in now THEN 1 ELSE 0
        \* The question's own answer waits for nothing more: not for the index, nor for what moves next.
        /\ IF check.asks /\ ~again THEN list' = found /\ said' = (IF good /\ Policy # "list-withheld" THEN "list" ELSE "none") ELSE UNCHANGED <<said, list>>
  /\ UNCHANGED <<edits, differs, events, git, asked, was, wasnt>>

\* The wrong one: what the daemon holds when the question comes is given, and git is not asked.
Early == /\ Policy = "answered-before-git" /\ check.on = "no" /\ events # <<>> /\ Head(events) = "asked"
         /\ list' = (may \cup seen) \cap Paths /\ said' = "list" /\ events' = Tail(events) /\ Took("early")
         /\ UNCHANGED <<edits, stamp, differs, git, seen, may, check, asked, was, wasnt, whole, spent>>

\* The history ends with the answer.
Next == /\ said = "nothing"
        /\ \/ Edit \/ Silent \/ Rule \/ Commit \/ Lose \/ Ask \/ HearMove
           \/ Look(TRUE) \/ Look(FALSE) \/ Sweep \/ Read \/ Checked(TRUE) \/ Checked(FALSE) \/ Early

Finding(path, outcome) == [subject |-> path, scope |-> "when asked", question |-> "differs", outcome |-> outcome]
pending == asked /\ said = "nothing"
published == said # "nothing"
requested == IF asked THEN {<<path, "when asked", "differs">> : path \in Paths} ELSE {}
\* What was so when the run asked, or at a moment since: a file edited after the question may be told
\* as it was before or after that edit. A failed git read supports nothing.
Outcomes(path) == (IF path \in was THEN {"yes"} ELSE {}) \cup (IF path \in wasnt THEN {"no"} ELSE {})
readings == IF said = "list" THEN UNION {{Finding(path, outcome) : outcome \in Outcomes(path)} : path \in Paths} ELSE {}
\* Keeps: ../promises/an-answer-is-read-from-one-version.md
claims == IF said = "list" THEN {Finding(path, IF path \in list THEN "yes" ELSE "no") : path \in Paths} ELSE {}
\* Keeps: ../promises/nobody-looked-is-said.md
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == IF said = "none" THEN requested ELSE {}
\* Keeps: ../promises/answer-what-can-be-answered.md
Listed == said = "none" => "failure" \in spent.once

\* The proof takes two histories that lead to one state as one: no step and no law reads `steps` or `whole`.
State == <<edits, stamp, differs, events, git, seen, may, check, asked, was, wasnt, said, list, spent>>
\* One history for each order of what the daemon hears.
\* The replay takes the short ones, with one change; the proof has two, and no bound on the steps.
Told == published /\ Len(steps) <= 8 /\ events = <<>> /\ "loss" \notin spent.once
RECURSIVE Spelled(_)
Spelled(all) == IF Len(all) = 1 THEN all[1] ELSE all[1] \o " " \o Spelled(Tail(all))
\* What the world did unheard tells no two of them apart once the answer is given.
History == IF Told THEN <<steps, said, list, whole>> ELSE vars
Export == IF Told THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [steps |-> Spelled(steps)],
   answers |-> [said |-> said, list |-> IF said = "list" THEN list ELSE {}, whole |-> whole]])) ELSE TRUE
=========================================================================
