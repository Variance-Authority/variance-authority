------------------------- MODULE DaemonQuestion -------------------------
\* Promises: ../source-index.md
\* Part: `variance daemon`, which updates the index while a developer edits, and lets a
\*   question about the code wait until the index is current.
\* Question: when the daemon lets a question go as current, does the index hold every edit made
\*   before it was asked, and is no question held longer than that takes?
\* If wrong: an agent edits a file, asks who uses a function, and is answered from before its
\*   edit with no word that it may be so.
\* Leaves out: which paths count as an edit, how long the pauses are, and a question whose
\*   caller stops waiting. An event the system loses without saying so is not here either.
\* Held by: `machine` in `packages/cli/src/commands/daemon.ts`, through `daemon.tla.test.ts`
\*   beside it. That edits and questions come in order is the watcher's, and is held by
\*   `daemon.integration.test.ts` in a real checkout.
EXTENDS Naturals, Sequences, TLC, Json

\* `each-by-its-version` is the right one: a question is let go by a successful update that began
\*   once the edits before it were heard. The wrong ones:
\*   `any-update-will-do`: an update that was running already lets go a question about a later edit.
\*   `clean-when-done`: an update that ends leaves the index clean, whatever was heard meanwhile.
\*   `waits-for-quiet`: a question also waits for edits made after it.
\*   `failed-is-done`: a failed update lets its question go as current.
\*   `failed-is-forgotten`: a failed update leaves the index clean for the next question.
\*   `loss-is-nothing`: the system says that it lost events, and nothing is done about it.
\*   `asks-aside`: the question comes by another way than the edits, and may come before them.
\*   `never-again`: a question that a running update cannot answer is left waiting.
CONSTANT Policy
VARIABLES tree, events, lost, heard, dirty, due, running, began, shown, asked, at, waiting, said, steps, begun
vars == <<tree, events, lost, heard, dirty, due, running, began, shown, asked, at, waiting, said, steps, begun>>

Edits == 2
Failures == 1

\* What the daemon has heard of: the last version, and how many times it was told that something
\* moved. 0 is none. It starts knowing nothing of the checkout, which is the same as an edit that it
\* has just heard of.
None == [version |-> 0, moves |-> 0]
Init == /\ tree = 1 /\ events = <<[kind |-> "moved", version |-> 1]>> /\ lost = FALSE
        /\ heard = None /\ dirty = FALSE /\ due = FALSE /\ running = FALSE /\ began = None
        \* What the last good update showed: all that was heard before it began.
        /\ shown = None
        /\ asked = 0 /\ at = [moves |-> 0, begun |-> 0] /\ waiting = "no" /\ said = "nothing"
        /\ steps = <<>> /\ begun = 0

Edit == /\ tree <= Edits
        /\ tree' = tree + 1
        /\ events' = Append(events, [kind |-> "moved", version |-> tree + 1])
        /\ UNCHANGED <<lost, heard, dirty, due, running, began, shown, asked, at, waiting, said, steps, begun>>

Ask == /\ asked = 0
       /\ asked' = tree
       /\ LET question == [kind |-> "asked", version |-> tree]
          IN events' = IF Policy = "asks-aside" THEN <<question>> \o events ELSE Append(events, question)
       /\ UNCHANGED <<tree, lost, heard, dirty, due, running, began, shown, at, waiting, said, steps, begun>>

\* The system drops what it had not told yet, and says so. A question is a file, so it is found again.
Lose == /\ ~lost /\ events # <<>>
        /\ lost' = TRUE
        /\ events' = <<[kind |-> "lost", version |-> tree]>>
                     \o SelectSeq(events, LAMBDA event : event.kind = "asked")
        /\ UNCHANGED <<tree, heard, dirty, due, running, began, shown, asked, at, waiting, said, steps, begun>>

Took(step, starts) == /\ steps' = Append(steps, step)
                      /\ begun' = begun + (IF starts THEN 1 ELSE 0)
Begin == /\ running' = TRUE /\ began' = heard /\ due' = FALSE
         /\ dirty' = (Policy = "clean-when-done")

HearMove == /\ events # <<>> /\ Head(events).kind # "asked"
            /\ events' = Tail(events)
            /\ heard' = [version |-> Head(events).version, moves |-> heard.moves + 1]
            /\ LET counts == ~(Policy = "loss-is-nothing" /\ Head(events).kind = "lost")
               IN dirty' = (dirty \/ counts) /\ due' = (due \/ counts)
            /\ Took("moved", FALSE)
            /\ UNCHANGED <<tree, lost, running, began, shown, asked, at, waiting, said>>

\* Whether the running update answers a question that comes now: it does when nothing was heard
\* since it began.
Joins == CASE Policy = "any-update-will-do" -> TRUE
           [] Policy = "waits-for-quiet" -> FALSE
           [] OTHER -> heard.moves = began.moves

HearQuestion == /\ events # <<>> /\ Head(events).kind = "asked"
                /\ events' = Tail(events)
                /\ at' = [moves |-> heard.moves, begun |-> begun]
                /\ UNCHANGED <<tree, lost, heard, shown, asked>>
                /\ CASE running -> /\ waiting' = IF Joins THEN "for this" ELSE "for the next"
                                   /\ UNCHANGED <<dirty, due, running, began, said>>
                                   /\ Took("asked", FALSE)
                     [] ~running /\ dirty -> /\ waiting' = "for this" /\ Begin /\ UNCHANGED said
                                             /\ Took("asked", TRUE)
                     [] OTHER -> /\ said' = "current"
                                 /\ UNCHANGED <<dirty, due, running, began, waiting>>
                                 /\ Took("asked", FALSE)

\* The pause is over, and nobody asked.
Rested == /\ ~running /\ dirty /\ due
          /\ Begin
          /\ Took("rested", TRUE)
          /\ UNCHANGED <<tree, events, lost, heard, shown, asked, at, waiting, said>>

Failed == Len(SelectSeq(steps, LAMBDA step : step = "failed"))

End(good) ==
  /\ running /\ (good \/ Failed < Failures)
  /\ shown' = IF good THEN began ELSE shown
  /\ LET left == CASE Policy = "clean-when-done" -> ~good
                   [] Policy = "failed-is-forgotten" -> dirty
                   [] OTHER -> dirty \/ ~good
         answer == CASE waiting = "no" -> "nothing"
                     [] good /\ (waiting = "for this" \/ (Policy = "waits-for-quiet" /\ ~dirty)) -> "current"
                     [] ~good /\ waiting = "for this" -> IF Policy = "failed-is-done" THEN "current" ELSE "failed"
                     [] OTHER -> "nothing"
         again == waiting # "no" /\ answer = "nothing" /\ Policy # "never-again"
     IN /\ said' = answer
        /\ UNCHANGED <<tree, events, lost, heard, asked, at>>
        /\ IF again THEN Begin /\ waiting' = "for this"
           ELSE /\ running' = FALSE /\ dirty' = left /\ UNCHANGED <<began, due>>
                /\ waiting' = IF answer = "nothing" THEN waiting ELSE "no"
        /\ Took(IF good THEN "updated" ELSE "failed", again)

\* The history ends with the answer: what is shown later does not change what was shown then.
Next == /\ said = "nothing"
        /\ Edit \/ Ask \/ Lose \/ HearMove \/ HearQuestion \/ Rested \/ End(TRUE) \/ End(FALSE)

\* The question is about the version it was asked at, and that is known from when it was asked.
Finding == [subject |-> "index", scope |-> asked, question |-> "holds the edits", outcome |-> "yes"]
pending == asked # 0 /\ said = "nothing"
published == said # "nothing"
requested == IF asked = 0 THEN {} ELSE {<<"index", asked, "holds the edits">>}
\* An update shows what it was told of before it began. Once events were lost, an update from before
\* the loss shows nothing: nobody knows what moved.
Shown == asked <= shown.version /\ at.moves <= shown.moves
readings == IF asked # 0 /\ Shown THEN {Finding} ELSE {}
\* Keeps: ../promises/an-answer-is-read-from-one-version.md
claims == IF said = "current" THEN {Finding} ELSE {}
\* Keeps: ../promises/nobody-looked-is-said.md
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == IF said = "failed" THEN requested ELSE {}

Heard == \A event \in {events[place] : place \in DOMAIN events} : event.kind # "asked"
\* A question that was heard and is not answered waits for an update that runs.
\* Keeps: ../promises/answer-what-can-be-answered.md
Attended == pending /\ Heard => waiting # "no" /\ running
\* It is let go as soon as an update shows its edits, and one update is begun for it at most: when
\* that one fails, the question is told so.
\* Keeps: ../promises/answer-what-can-be-answered.md
Prompt == waiting # "no" => ~Shown /\ begun <= at.begun + 1

\* One history for each order of what the daemon hears: it hears a loss as one more edit, and nothing
\* of what is still on its way.
Told == published /\ ~lost /\ events = <<>>
RECURSIVE Spelled(_)
Spelled(list) == IF Len(list) = 1 THEN list[1] ELSE list[1] \o " " \o Spelled(Tail(list))
Export == IF Told THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [steps |-> Spelled(steps)], answers |-> [said |-> said, updates |-> begun]])) ELSE TRUE
=========================================================================
