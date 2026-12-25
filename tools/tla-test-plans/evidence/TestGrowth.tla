---------------------------- MODULE TestGrowth ----------------------------
\* Promises: ../checking-tests.md
\* Part: writing the test that is missing. `variance covering` says which cases enter a
\*   function and `variance grow` where one is missing; it comes after an edit is recorded and
\*   before the pull request. ProvesServedText then breaks the code at scale.
\* Question: a case enters the changed code. Would it fail if that code were wrong, and which
\*   new cases would?
\* If wrong: a developer trusts a test that runs the code and checks nothing of it, or believes
\*   that an old run speaks for the code just edited.
\* Leaves out: how a break is served to a running test (ProvesServedText), and which lines no
\*   test entered (CoverageReport).
\* Held by: `variance covering` and `variance grow`, through
\*   `packages/cli/src/commands/test-growth.tla.integration.test.ts`, with a real Vitest run.
\*   The new cases come from the test itself: `variance grow` does not propose them.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `reach-is-check`: a case that enters the code is said to notice when it breaks.
\*   `borrow-reach`: a run over the old text is taken as a run over the edited one.
\*   `empty-answer`: after the edit nothing is said, not even that no case has run.
\*   `omit-probes`: no new case is proposed, though one would notice the break.
CONSTANT Policy
VARIABLE state

\* One decision, one plausible wrong policy, two independent inputs.
Inputs == [cut: 0..1, cheap: BOOLEAN]
Existing == [cut |-> 0, cheap |-> TRUE]
\* The decision under test, and next to it the same decision broken: "and" became "or".
Required(i) == i.cut = 0 /\ i.cheap
Broken(i) == i.cut = 0 \/ i.cheap
End(i, observed) == IF observed = Required(i) THEN "passed" ELSE "failed"
\* The inputs on which the two differ. Only a case with one of these can notice the break.
Distinguishers == {i \in Inputs : End(i, Broken(i)) = "failed"}
NameOf(i) == IF i.cut = 0 THEN "refuses zero cut without cheap" ELSE "refuses cheap with a nonzero cut"

Reached(name, code) == [subject |-> name, question |-> "admission", scope |-> code, outcome |-> "reached"]
Challenged(name, outcome) == [subject |-> name, question |-> "admission", scope |-> "wrong operator", outcome |-> outcome]
ExistingName == "admits zero and cheap"
ChangedQuestion == <<ExistingName, "changed", "admission">>

Init == state = [stage |-> 0, pending |-> FALSE, requested |-> {}, claims |-> {}, gaps |-> {}, baseline |-> "unknown", baselineOnBreak |-> "unknown",
                 baselineReach |-> {}, beforeChangedRun |-> {}, changedReach |-> {},
                 restoredReach |-> {}, probes |-> {}, restored |-> {}]

RequestAt(stage) ==
  (IF stage >= 1 THEN {<<ExistingName, "original", "admission">>} ELSE {})
  \cup (IF stage >= 2 THEN {ChangedQuestion} ELSE {})
  \cup (IF stage >= 3 THEN {<<ExistingName, "wrong operator", "admission">>} ELSE {})
  \cup (IF stage = 5 THEN
          UNION {{<<NameOf(i), "original", "admission">>, <<NameOf(i), "wrong operator", "admission">>}
                 : i \in Distinguishers}
        ELSE {})

Ask == /\ ~state.pending
       /\ state.stage \in {0, 1, 2, 4}
       /\ state' = [state EXCEPT !.pending = TRUE, !.requested = RequestAt(state.stage + 1)]

Record == /\ state.stage = 0
          /\ state.pending
          /\ state' = [state EXCEPT !.stage = 1, !.pending = FALSE, !.baseline = End(Existing, Required(Existing)),
                        !.baselineReach = {ExistingName},
                        !.claims = {Reached(ExistingName, "original")}
                          \cup (IF Policy = "reach-is-check" THEN {Challenged(ExistingName, "caught")} ELSE {})]

Change == /\ state.stage = 1
          /\ state.pending
          /\ state' = [state EXCEPT !.stage = 2, !.pending = FALSE, !.beforeChangedRun = state.changedReach,
                        !.claims = IF Policy = "empty-answer" THEN {}
                                   ELSE @ \cup (IF Policy = "borrow-reach" THEN {Reached(ExistingName, "changed")} ELSE {}),
                        !.gaps = IF Policy = "empty-answer" THEN {} ELSE {ChangedQuestion}]

\* The tests run over the broken code, and the existing case still passes.
Challenge == /\ state.stage = 2
             /\ state.pending
             /\ state' = [state EXCEPT !.stage = 3, !.pending = FALSE, !.changedReach = {ExistingName}, !.gaps = {},
                           !.claims = @ \cup {Reached(ExistingName, "changed"), Challenged(ExistingName, "survived")},
                           !.baselineOnBreak = End(Existing, Broken(Existing))]

AddCases == /\ state.stage = 3
            /\ state' = [state EXCEPT !.stage = 4,
                          !.probes = IF Policy = "omit-probes" THEN {} ELSE {[name |-> NameOf(i), input |-> i, expected |-> Required(i),
                                      end |-> End(i, Broken(i))] : i \in Distinguishers}]

Restore == /\ state.stage = 4
           /\ state.pending
           /\ LET names == {one.name : one \in state.probes}
              IN state' = [state EXCEPT !.stage = 5, !.pending = FALSE,
                            !.restored = {[name |-> one.name, end |-> End(one.input, Required(one.input))]
                                           : one \in state.probes},
                            !.restoredReach = state.baselineReach \cup names,
                            !.claims = @ \cup {Reached(name, "original") : name \in names}
                                         \cup {Challenged(name, "caught") : name \in names}]

Next == Ask \/ Record \/ Change \/ Challenge \/ AddCases \/ Restore

\* Catching this break requires a failing changed run and a passing run
\* on the original code. Reach is an independent reading.
readings == {Reached(name, "original") : name \in state.baselineReach \cup state.restoredReach}
            \cup {Reached(name, "changed") : name \in state.changedReach}
            \cup (IF state.stage >= 3 /\ state.baseline = "passed" /\ state.baselineOnBreak = "passed"
                  THEN {Challenged(ExistingName, "survived")} ELSE {})
            \cup {Challenged(one.name, "caught") :
                    one \in {test \in state.probes : test.end = "failed"
                             /\ [name |-> test.name, end |-> "passed"] \in state.restored}}

\* Keeps: ../promises/entering-is-not-checking.md
claims == IF state.pending THEN {} ELSE state.claims
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF state.pending THEN {} ELSE state.gaps
published == state.stage > 0 /\ ~state.pending

requested == state.requested
pending == state.pending

Export == IF state.stage # 5 THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
  question |-> [scenario |-> "a changed decision the recorded case reached"],
  answers |-> [
    baseline |-> [end |-> state.baseline, reached |-> state.baselineReach],
    beforeChangedRun |-> state.beforeChangedRun,
    beforeGrowth |-> [end |-> state.baselineOnBreak, reached |-> state.changedReach],
    added |-> state.probes,
    restored |-> [tests |-> state.restored, reached |-> state.restoredReach]]
]))
===========================================================================
