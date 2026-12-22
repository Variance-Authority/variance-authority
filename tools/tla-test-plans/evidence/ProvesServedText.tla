------------------------- MODULE ProvesServedText -------------------------
EXTENDS Naturals, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* One ask gives each of two breaks a run of its own command, both at once.
\* `none` takes no place of its own. `strict` stops when its port is held.
\* `next` starts on another port, and its test still asks the first one.
Places == {"none", "strict", "next"}
Breaks == 1..2
Nobody == 0
\* A server that was up before the ask, over the checkout's own text.
Foreign == 3

\* How a test ends over a break's text. `silent` ends its run unrecorded, and
\* `not reached` passes through other code of the broken file.
Ends == {"noticed", "survived", "not reached", "silent"}
\* Where the code runs: in the page its test loads, or in the server itself.
Hosts == {"page", "server"}

Unread == [row |-> "unread", stopped |-> "unread", read |-> FALSE]

\* `touches`: the test also runs other code of the file in its own process. With
\* a foreign server that record is the one of a test that missed the break, so
\* no policy can tell the two apart, and the plan leaves that world out.
Init == \E place \in Places, host \in Hosts, foreign, touches \in BOOLEAN, truth \in [Breaks -> Ends] :
  /\ foreign => place # "none"
  /\ touches => place = "next" /\ host = "server" /\ ~foreign
  /\ state = [place |-> place, host |-> host, foreign |-> foreign, touches |-> touches,
              truth |-> truth, phase |-> "new",
              run |-> [each \in Breaks |-> "idle"], served |-> [each \in Breaks |-> Nobody],
              holder |-> IF foreign THEN Foreign ELSE Nobody,
              beside |-> [each \in Breaks |-> Unread], alone |-> [each \in Breaks |-> Unread],
              over |-> {}, together |-> FALSE, quit |-> FALSE]

Running == {each \in Breaks : state.run[each] \in {"started", "placed"}}

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "beside"]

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

\* What the run's own record holds: what its test ran of the broken file, and
\* how it ended. A server loads its own text even where another one answers.
Recorded(each) ==
  LET by == state.served[each]
      read == state.place = "next" \/ by = each
      unserved == IF state.host = "page" THEN IF by = Nobody THEN "absent" ELSE "other"
                  ELSE IF state.touches THEN "touched" ELSE "loaded"
  IN IF by # Nobody /\ EndOver(by) = "silent" THEN [row |-> "absent", stopped |-> "unknown", read |-> read]
     ELSE [row |-> IF by # each THEN unserved ELSE IF state.truth[each] = "not reached" THEN "touched" ELSE "own",
           stopped |-> IF by = Nobody \/ EndOver(by) = "noticed" THEN "yes" ELSE "no", read |-> read]

End(each) ==
  /\ state.run[each] = "placed"
  /\ LET late == state.phase = "alone"
     IN state' = [state EXCEPT !.run[each] = "ended",
                    !.holder = IF @ = each THEN Nobody ELSE @,
                    !.over = IF state.served[each] = each /\ state.truth[each] # "silent" THEN @ \cup {each} ELSE @,
                    !.beside[each] = IF late THEN @ ELSE Recorded(each),
                    !.alone[each] = IF late THEN Recorded(each) ELSE @]

ByStop(end) == IF end.stopped = "yes" THEN "noticed" ELSE "survived"
\* A pass that ran other code of the file, or by a wrong policy only loaded it.
Missed(end, late) ==
  /\ end.stopped = "no"
  /\ \/ end.row = "touched" /\ (late \/ Policy = "a-miss-is-served")
     \/ end.row = "loaded" /\ Policy = "a-load-is-served"

Says(end, late) ==
  CASE end.stopped \in {"unread", "unknown"} -> "nothing"
    [] Policy = "a-stop-is-noticed" -> IF end.stopped = "no" /\ end.row # "own" THEN "not reached" ELSE ByStop(end)
    [] Policy = "a-read-is-served" -> IF end.read THEN ByStop(end) ELSE "nothing"
    [] Policy = "alone-is-served" /\ late -> ByStop(end)
    [] OTHER -> IF end.row = "own" THEN ByStop(end) ELSE IF Missed(end, late) THEN "not reached" ELSE "nothing"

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
claims == IF ~published THEN {} ELSE {Finding(each, Said(each)) : each \in {one \in Breaks : Said(one) # "nothing"}}
gaps == IF ~published THEN {} ELSE {Question(each) : each \in {one \in Breaks : Said(one) = "nothing"}}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
RefinesEvidence == Apex!Spec
QuestionsOf(findings) == {<<finding.subject, finding.scope, finding.question>> : finding \in findings}
Accounted == published => /\ QuestionsOf(claims) \cup gaps = requested
                         /\ QuestionsOf(claims) \cap gaps = {}
                         /\ QuestionsOf(readings) \cap gaps = {}

\* With no server of anybody else's, a collision costs a run, not an answer.
CollisionsCostNoAnswer ==
  published /\ ~state.foreign =>
    \A each \in Breaks : state.truth[each] # "silent" => Question(each) \notin gaps
\* Runs that share no place still go at once.
ApartRunsGoAtOnce == published /\ state.place = "none" => state.together

\* The breaks are alike, so three pairs of ends show every way they meet.
Witnessed == state.truth \in {<<"noticed", "survived">>, <<"silent", "noticed">>, <<"not reached", "noticed">>}
Reading(end) == <<end.row, end.stopped>>
Export == IF ~(published /\ Witnessed) THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [place |-> state.place, host |-> state.host, foreign |-> state.foreign, touches |-> state.touches, truth |-> state.truth,
   beside |-> [each \in Breaks |-> Reading(state.beside[each])],
   alone |-> [each \in Breaks |-> Reading(state.alone[each])],
   expected |-> [each \in Breaks |-> Said(each)]]))
===========================================================================
