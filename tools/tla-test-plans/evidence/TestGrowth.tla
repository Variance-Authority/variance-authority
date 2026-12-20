---------------------------- MODULE TestGrowth ----------------------------
EXTENDS Naturals, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* One decision, one plausible wrong policy, two independent inputs.
Inputs == [cut: 0..1, cheap: BOOLEAN]
Existing == [cut |-> 0, cheap |-> TRUE]
Required(i) == i.cut = 0 /\ i.cheap
Broken(i) == i.cut = 0 \/ i.cheap
End(i, observed) == IF observed = Required(i) THEN "passed" ELSE "failed"
Distinguishers == {i \in Inputs : End(i, Broken(i)) = "failed"}
NameOf(i) == IF i.cut = 0 THEN "refuses zero cut without cheap" ELSE "refuses cheap with a nonzero cut"

Reached(name, code) == [subject |-> name, question |-> "admission", scope |-> code, outcome |-> "reached"]
Challenged(name, outcome) == [subject |-> name, question |-> "admission", scope |-> "wrong operator", outcome |-> outcome]
ExistingName == "admits zero and cheap"

Init == state = [stage |-> 0, claims |-> {}, baseline |-> "unknown", baselineOnBreak |-> "unknown",
                 baselineReach |-> {}, beforeChangedRun |-> {}, changedReach |-> {},
                 restoredReach |-> {}, probes |-> {}, restored |-> {}]

Record == /\ state.stage = 0
          /\ state' = [state EXCEPT !.stage = 1, !.baseline = End(Existing, Required(Existing)),
                        !.baselineReach = {ExistingName},
                        !.claims = {Reached(ExistingName, "original")}
                          \cup (IF Policy = "reach-is-check" THEN {Challenged(ExistingName, "caught")} ELSE {})]

Change == /\ state.stage = 1
          /\ state' = [state EXCEPT !.stage = 2, !.beforeChangedRun = state.changedReach,
                        !.claims = @ \cup (IF Policy = "borrow-reach" THEN {Reached(ExistingName, "changed")} ELSE {})]

Challenge == /\ state.stage = 2
             /\ state' = [state EXCEPT !.stage = 3, !.changedReach = {ExistingName},
                           !.claims = @ \cup {Reached(ExistingName, "changed"), Challenged(ExistingName, "survived")},
                           !.baselineOnBreak = End(Existing, Broken(Existing))]

AddCases == /\ state.stage = 3
            /\ state' = [state EXCEPT !.stage = 4,
                          !.probes = {[name |-> NameOf(i), input |-> i, expected |-> Required(i),
                                      end |-> End(i, Broken(i))] : i \in Distinguishers}]

Restore == /\ state.stage = 4
           /\ LET names == {one.name : one \in state.probes}
              IN state' = [state EXCEPT !.stage = 5,
                            !.restored = {[name |-> one.name, end |-> End(one.input, Required(one.input))]
                                           : one \in state.probes},
                            !.restoredReach = state.baselineReach \cup names,
                            !.claims = @ \cup {Reached(name, "original") : name \in names}
                                         \cup {Challenged(name, "caught") : name \in names}]

Next == Record \/ Change \/ Challenge \/ AddCases \/ Restore

\* Catching this break requires a failing changed run and a passing run
\* on the original code. Reach is an independent reading.
Readings == {Reached(name, "original") : name \in state.baselineReach \cup state.restoredReach}
            \cup {Reached(name, "changed") : name \in state.changedReach}
            \cup (IF state.stage >= 3 /\ state.baseline = "passed" /\ state.baselineOnBreak = "passed"
                  THEN {Challenged(ExistingName, "survived")} ELSE {})
            \cup {Challenged(one.name, "caught") :
                    one \in {test \in state.probes : test.end = "failed"
                             /\ [name |-> test.name, end |-> "passed"] \in state.restored}}

Apex == INSTANCE EvidenceClaims WITH readings <- Readings, claims <- state.claims
Grounded == Apex!Grounded
RefinesEvidence == Apex!Spec

Export == IF state.stage # 5 THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
  baseline |-> [end |-> state.baseline, reached |-> state.baselineReach],
  beforeChangedRun |-> state.beforeChangedRun,
  beforeGrowth |-> [end |-> state.baselineOnBreak, reached |-> state.changedReach],
  added |-> state.probes,
  restored |-> [tests |-> state.restored, reached |-> state.restoredReach]
]))
===========================================================================
