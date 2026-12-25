------------------------- MODULE ProvesServedText -------------------------
\* Promises: ../checking-tests.md
\* Part: checking what tests protect. `variance proves` breaks a piece of code on purpose,
\*   runs the tests that enter it, and says which of them notice. It comes after coverage has
\*   said which tests enter the code, and before somebody trusts a test or writes one.
\* Question: several breaks are tried at once, each in a run of its own. When a test asks a
\*   web server for the code, did it get the text its own run broke, or another run's?
\* If wrong: a test is credited with noticing a break it never saw, or blamed for missing
\*   one, so a developer keeps a useless test or writes one that exists already.
\* Leaves out: how breaks are chosen, tests that enter no broken code, and writing the
\*   missing test (TestGrowth).
\* Held by: `EXTREME` in `packages/sense/src/janus/extreme-policy.ts`, through
\*   `served-text.tla.test.ts` beside it. The replay asks what a run's record means and
\*   whether to run again. It starts no server and no test, and does not hold the law that
\*   runs which share no port go at once.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `a-stop-is-noticed`: a test that stopped noticed the break, whatever stopped it.
\*   `a-read-is-served`: the run read the broken file, so its test was given it.
\*   `a-load-is-served`: the run's server loaded the file, so its test was given it.
\*   `a-sibling-vouches`: another test of the file ran the broken code, so a stop is the
\*     break's, even while other runs are going.
\*   `alone-is-served`: with no other run beside it, a test must have been given its own text.
\*   `never-again`: a break with no answer the first time is not run again.
\*   `quit-at-first-silent`: second runs end at the first that gives no answer.
\*   `one-at-a-time`: every answer is right, but runs that could not collide wait in line.
CONSTANT Policy
VARIABLE state

\* One ask gives each of two breaks a run of its own command, both at once.
\* What a run does about a port for its web server:
\* `none` takes no place of its own. `strict` stops when its port is held.
\* `next` starts on another port, and its test still asks the first one.
Places == {"none", "strict", "next"}
Breaks == 1..2
Nobody == 0
\* A server that was up before the ask, over the checkout's own text.
Foreign == 3

\* How a test ends over a break's text. `silent` ends its run unrecorded.
Ends == {"noticed", "survived", "silent"}
\* Where the code a test asks for runs: in the page it loads, or in its server.
Hosts == {"page", "server"}
\* What runs the broken region: the test, by itself or through what it asks;
\* a hook of its file, for it; or the test and a sibling test of its file, the
\* sibling in the run's own process whoever answers the test.
Runners == {"test", "hook", "sibling"}

\* What one run's record says: `row` is what ran of the broken file, `stopped` is how the test
\* ended, `read` is whether the run read the file from disk.
Unread == [row |-> "unread", stopped |-> "unread", read |-> FALSE]

\* A server up before the ask that holds a strict port stops the unbroken test
\* too, so the ask is refused. One that came up later leaves a stop that no
\* record tells from the break's once a sibling ran the region: a named limit.
Init == \E place \in Places, host \in Hosts, runner \in Runners, foreign \in BOOLEAN, truth \in [Breaks -> Ends] :
  /\ foreign => place # "none"
  /\ runner = "hook" => place = "none"
  /\ runner = "sibling" => place = "next" \/ (place = "strict" /\ ~foreign)
  /\ state = [place |-> place, host |-> host, runner |-> runner, foreign |-> foreign,
              truth |-> truth, phase |-> "new",
              run |-> [each \in Breaks |-> "idle"], served |-> [each \in Breaks |-> Nobody],
              holder |-> IF foreign THEN Foreign ELSE Nobody,
              beside |-> [each \in Breaks |-> Unread], alone |-> [each \in Breaks |-> Unread],
              over |-> {}, together |-> FALSE, quit |-> FALSE]

Running == {each \in Breaks : state.run[each] \in {"started", "placed"}}

\* Somebody asks what the test protects.
Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "beside"]

\* The first runs begin, side by side.
Start == /\ state.phase = "beside"
         /\ LET left == {each \in Breaks : state.run[each] = "idle"}
                go == IF Policy = "one-at-a-time" THEN {CHOOSE each \in left : \A other \in left : each <= other} ELSE left
            IN /\ left # {} /\ Running = {}
               /\ state' = [state EXCEPT !.run = [each \in Breaks |-> IF each \in go THEN "started" ELSE @[each]],
                              !.together = go = Breaks]

\* The port, not the policy, says whose text the test of a run is served.
Place(each) ==
  /\ state.run[each] = "started"
  /\ LET free == state.holder = Nobody
         by == IF state.place = "none" \/ free THEN each
               ELSE IF state.place = "strict" THEN Nobody ELSE state.holder
     IN state' = [state EXCEPT !.run[each] = "placed", !.served[each] = by,
                    !.holder = IF state.place # "none" /\ free THEN each ELSE @]

EndOver(by) == IF by = Foreign THEN "survived" ELSE state.truth[by]

\* Whether the end of a test over its own text tells of the region. A pass of a
\* test that never ran it, a hook did, tells nothing of what the test checks.
Tells(each) == state.truth[each] = "noticed" \/ (state.truth[each] = "survived" /\ state.runner # "hook")

\* What the run's own record holds: what ran of the broken file there, and how
\* the test ended. A server loads its own text even where another one answers.
Recorded(each) ==
  LET by == state.served[each]
      read == state.place = "next" \/ by = each
      unserved == IF state.host = "page" /\ by # Nobody THEN "other"
                  ELSE IF state.runner = "sibling" THEN "ran"
                  ELSE IF state.host = "page" THEN "absent" ELSE "loaded"
  IN IF by # Nobody /\ EndOver(by) = "silent" THEN [row |-> "absent", stopped |-> "unknown", read |-> read]
     ELSE [row |-> IF by # each THEN unserved ELSE IF state.runner = "hook" THEN "ran" ELSE "own",
           stopped |-> IF by = Nobody \/ EndOver(by) = "noticed" THEN "yes" ELSE "no", read |-> read]

\* A run ends and leaves its record; its port is free again.
End(each) ==
  /\ state.run[each] = "placed"
  /\ LET late == state.phase = "alone"
     IN state' = [state EXCEPT !.run[each] = "ended",
                    !.holder = IF @ = each THEN Nobody ELSE @,
                    !.over = IF state.served[each] = each /\ Tells(each) THEN @ \cup {each} ELSE @,
                    !.beside[each] = IF late THEN @ ELSE Recorded(each),
                    !.alone[each] = IF late THEN Recorded(each) ELSE @]

ByStop(end) == IF end.stopped = "yes" THEN "noticed" ELSE "survived"

\* What the policy makes of one run's record. `late` is a second run, with nothing beside it.
\* `own`: the test itself ran the region in the run's own text. `ran`: something
\* of its file did, so a stop is the break's where no other run could cause it.
Says(end, late) ==
  CASE end.stopped \in {"unread", "unknown"} -> "nothing"
    [] Policy = "a-stop-is-noticed" -> IF end.stopped = "no" /\ end.row # "own" THEN "not reached" ELSE ByStop(end)
    [] Policy = "a-read-is-served" -> IF end.read THEN ByStop(end) ELSE "nothing"
    [] Policy = "a-load-is-served" -> IF end.row \in {"own", "ran", "loaded"} THEN ByStop(end) ELSE "nothing"
    [] Policy = "a-sibling-vouches" -> IF end.row = "own" \/ (end.row = "ran" /\ end.stopped = "yes") THEN ByStop(end) ELSE "nothing"
    [] Policy = "alone-is-served" /\ late -> ByStop(end)
    [] OTHER -> IF end.row = "own" \/ (late /\ end.row = "ran" /\ end.stopped = "yes") THEN ByStop(end) ELSE "nothing"

Silent == {each \in Breaks : Says(state.beside[each], FALSE) = "nothing" /\ state.alone[each] = Unread}
Settled == \A each \in Breaks : state.run[each] = "ended"

\* Each break that said nothing beside the other runs again by itself.
Again == /\ state.phase \in {"beside", "alone"}
         /\ Settled /\ Silent # {} /\ ~state.quit
         /\ Policy # "never-again"
         /\ LET each == CHOOSE one \in Silent : \A other \in Silent : one <= other
            IN state' = [state EXCEPT !.phase = "alone", !.run[each] = "started"]

\* A budget for the second runs: stop at the first that stays silent.
Quit == /\ Policy = "quit-at-first-silent"
        /\ state.phase = "alone" /\ Settled /\ ~state.quit
        /\ \E each \in Breaks : state.alone[each] # Unread
        /\ \A each \in Breaks : Says(state.alone[each], TRUE) = "nothing"
        /\ state' = [state EXCEPT !.quit = TRUE]

Said(each) == IF state.alone[each] = Unread THEN Says(state.beside[each], FALSE) ELSE Says(state.alone[each], TRUE)

\* Every break is reported: noticed, survived, or not judged.
Answer == /\ state.phase \in {"beside", "alone"}
          /\ Settled
          /\ Silent = {} \/ state.quit \/ Policy = "never-again"
          /\ state' = [state EXCEPT !.phase = "answered"]

Next == Ask \/ Start \/ Again \/ Quit \/ Answer \/ \E each \in Breaks : Place(each) \/ End(each)

Subject == "one test"
Question(each) == <<Subject, each, "end">>
Finding(each, outcome) == [subject |-> Subject, scope |-> each, question |-> "end", outcome |-> outcome]

requested == IF state.phase = "new" THEN {} ELSE {Question(each) : each \in Breaks}
pending == state.phase \in {"beside", "alone"}
published == state.phase = "answered"

\* Evidence is a run whose test was served that run's own text, and how the
\* world says a test over that text ends.
readings == {Finding(each, state.truth[each]) : each \in state.over}
\* Keeps: ../promises/evidence-belongs-to-its-text.md
claims == IF ~published THEN {} ELSE {Finding(each, Said(each)) : each \in {one \in Breaks : Said(one) # "nothing"}}
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF ~published THEN {} ELSE {Question(each) : each \in {one \in Breaks : Said(one) = "nothing"}}

\* With no server of anybody else's, a collision costs a run, not an answer.
\* Keeps: ../promises/answer-what-can-be-answered.md
CollisionsCostNoAnswer ==
  published /\ ~state.foreign =>
    \A each \in Breaks : Tells(each) => Question(each) \notin gaps
\* Runs that share no place still go at once.
\* Keeps: ../promises/wait-only-for-a-shared-place.md
ApartRunsGoAtOnce == published /\ state.place = "none" => state.together

\* The breaks are alike, so two pairs of ends show every way they meet.
Witnessed == state.truth \in {<<"noticed", "survived">>, <<"silent", "noticed">>}
Reading(end) == IF end = Unread THEN "unread" ELSE end.row \o " " \o end.stopped
Case == [question |-> [beside |-> [each \in Breaks |-> Reading(state.beside[each])],
                       alone |-> [each \in Breaks |-> Reading(state.alone[each])]],
         answers |-> [again |-> [each \in Breaks |-> state.alone[each] # Unread],
                      said |-> [each \in Breaks |-> Said(each)]]]
\* Many worlds leave one record, so each case is printed once: register 1 holds
\* those printed.
ASSUME TLCSet(1, {})
Export == IF ~(published /\ Witnessed) \/ Case \in TLCGet(1) THEN TRUE
          ELSE TLCSet(1, TLCGet(1) \cup {Case}) /\ PrintT("VARIANCE_TEST_PLAN " \o ToJson(Case))
===========================================================================
