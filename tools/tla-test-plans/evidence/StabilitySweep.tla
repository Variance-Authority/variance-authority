-------------------------- MODULE StabilitySweep --------------------------
\* Promises: ../visual-review.md
\* Part: visual review. `variance run` compares a story with its baseline, and with `--flakes`
\*   it captures the story again to see whether it paints the same twice. SweepHistory then
\*   keeps the result.
\* Question: did the picture match, and was it really captured twice before anybody says that
\*   it is stable?
\* If wrong: a story that never painted passes, or a flaky one is recorded as stable and later
\*   fails somebody's unrelated pull request.
\* Leaves out: several stories in one run, what many runs add up to (SweepHistory), and how two
\*   pictures are compared (VisualEvidence).
\* Held by: `variance run`, through `packages/cli/src/stability-sweep.tla.test.ts`, with a
\*   collector and a history store made by the test. No browser paints anything.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `pass-missing-capture`: a story that was not captured is said to be unchanged.
\*   `hide-disagreement`: two captures that differ are reported as agreeing.
\*   `hide-disabled-gap`: a sweep with second captures turned off does not say it could not run.
\*   `publish-request-as-sweep`: history is told of a sweep because one was asked for.
CONSTANT Policy
VARIABLE state

Subject == "fixture:a"
\* `sweep` is that a sweep was asked for, `limit` how many second captures are allowed, and
\* `capture` and `repeat` what the first and the second capture would show.
Input(name, sweep, limit, capture, repeat) ==
  [name |-> name, sweep |-> sweep, limit |-> limit, capture |-> capture, repeat |-> repeat]

\* The ordinary comparison can miss its first capture. An enabled sweep in
\* this model has one planned subject whose first capture succeeded.
Inputs == {
  Input("ordinary matching comparison", FALSE, 1, "matches", "differs"),
  Input("missing first capture", FALSE, 1, "missing", "differs"),
  Input("sweep with second readings disabled", TRUE, 0, "matches", "differs"),
  Input("sweep with matching readings", TRUE, 1, "matches", "matches"),
  Input("sweep with disagreeing readings", TRUE, 1, "matches", "differs")
}

Init == \E input \in Inputs :
  state = [input |-> input, phase |-> "new", first |-> "unread", second |-> "unread",
           refused |-> FALSE, reply |-> <<>>]

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

Disabled == state.input.sweep /\ state.input.limit = 0

\* A sweep with second captures turned off cannot answer, so it stops before it captures.
Refuse == /\ state.phase = "asked"
          /\ Disabled
          /\ Policy # "publish-request-as-sweep"
          /\ state' = [state EXCEPT !.phase = "ready", !.refused = TRUE]

Acquire == /\ state.phase = "asked"
           /\ (~Disabled \/ Policy = "publish-request-as-sweep")
           /\ state' = [state EXCEPT !.phase = "first", !.first = state.input.capture]

WillRepeat == state.first = "matches" /\ state.input.sweep /\ state.input.limit > 0

Repeat == /\ state.phase = "first"
          /\ WillRepeat
          /\ state' = [state EXCEPT !.phase = "ready", !.second = state.input.repeat]

WithoutRepeat == /\ state.phase = "first"
                 /\ ~WillRepeat
                 /\ state' = [state EXCEPT !.phase = "ready"]

Pair == IF state.first = "matches" \/ (state.first = "missing" /\ Policy = "pass-missing-capture")
        THEN "unchanged" ELSE "gap"

Stability ==
  CASE ~state.input.sweep -> "unasked"
    [] state.second = "matches" -> "agreed"
    [] state.second = "differs" -> IF Policy = "hide-disagreement" THEN "agreed" ELSE "disagreed"
    [] state.refused /\ Policy = "hide-disabled-gap" -> "silent"
    [] OTHER -> "gap"

\* Whether the history counts this run as a sweep.
HistorySweep ==
  IF Policy = "publish-request-as-sweep" THEN state.input.sweep ELSE state.second # "unread"

Answer == /\ state.phase = "ready"
          /\ LET exit == IF state.refused THEN 2
                         ELSE IF Pair = "gap" \/ Stability = "disagreed" THEN 1 ELSE 0
             IN state' = [state EXCEPT !.phase = "answered",
                           !.reply = [verdict |-> Pair, stability |-> Stability,
                                      swept |-> HistorySweep, exit |-> exit]]

Next == Ask \/ Refuse \/ Acquire \/ Repeat \/ WithoutRepeat \/ Answer

\* The first pair compares the supplied baseline to the first successful
\* capture. A second reading answers a different question about that capture.
Scope == <<state.input.name, "baseline and candidate", "one subject and recipe">>
Question(name) == <<Subject, Scope, name>>
Finding(name, outcome) == [subject |-> Subject, scope |-> Scope, question |-> name, outcome |-> outcome]

requested == IF state.phase = "new" THEN {}
             ELSE {Question("first pair")} \cup
               (IF state.input.sweep THEN {Question("repeatability")} ELSE {})
pending == state.phase \in {"asked", "first", "ready"}
published == state.phase = "answered"

\* Evidence comes from the capture events, independently of the reply.
readings == (IF state.first = "matches" THEN {Finding("first pair", "unchanged")} ELSE {})
            \cup (CASE state.second = "matches" -> {Finding("repeatability", "agreed")}
                     [] state.second = "differs" -> {Finding("repeatability", "disagreed")}
                     [] OTHER -> {})

\* Keeps: ../promises/nobody-looked-is-said.md
claims == IF ~published THEN {}
          ELSE (IF state.reply.verdict = "gap" THEN {} ELSE {Finding("first pair", state.reply.verdict)})
               \cup (IF state.reply.stability \in {"agreed", "disagreed"}
                      THEN {Finding("repeatability", state.reply.stability)} ELSE {})

\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF ~published THEN {}
        ELSE (IF state.reply.verdict = "gap" THEN {Question("first pair")} ELSE {})
             \cup (IF state.reply.stability = "gap" THEN {Question("repeatability")} ELSE {})

\* Keeps: ../promises/nobody-looked-is-said.md
CompletedSingleSubjectSweepWasRead == published /\ state.reply.swept = TRUE => state.second # "unread"

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [subject |-> Subject, name |-> state.input.name, sweep |-> state.input.sweep,
                 limit |-> state.input.limit, capture |-> state.input.capture, repeat |-> state.input.repeat],
   answers |-> [captures |-> (IF state.first = "unread" THEN 0 ELSE 1) + (IF state.second = "unread" THEN 0 ELSE 1),
                expected |-> state.reply]]))
===========================================================================
