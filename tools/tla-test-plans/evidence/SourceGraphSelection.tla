------------------------ MODULE SourceGraphSelection ------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* The discovery and outcome come from the scenario, independent of the
\* selector's policy. "gap" means the input cannot support a skip decision.
Input(name, record, graph, bump, importer, evidence, fails) ==
  [name |-> name, record |-> record, graph |-> graph, bump |-> bump,
   importer |-> importer, evidence |-> evidence, fails |-> fails]

Inputs == {
  Input("no recording", "absent", "current", FALSE, FALSE, "gap", FALSE),
  Input("incomplete recording", "partial", "current", FALSE, FALSE, "gap", TRUE),
  Input("old graph with a package bump", "whole", "old", TRUE, FALSE, "gap", TRUE),
  Input("current graph with an importer", "whole", "current", TRUE, TRUE, "keep", TRUE),
  Input("current graph without an importer", "whole", "current", TRUE, FALSE, "skip", FALSE),
  Input("old graph with no package bump", "whole", "old", FALSE, FALSE, "skip", FALSE)
}

Init == \E input \in Inputs :
  state = [input |-> input, phase |-> "new", decision |-> "none", admits |-> FALSE]

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

Observe == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "observed"]

Admission(input) ==
  CASE input.record # "whole" -> IF Policy = "trust-missing-record" THEN "skip" ELSE "gap"
    [] input.bump /\ input.graph # "current" /\ Policy # "trust-old-graph" -> "gap"
    [] input.bump /\ input.importer -> "keep"
    [] OTHER -> "skip"

Answer == /\ state.phase = "observed"
          /\ LET decision == Admission(state.input)
             IN state' = [state EXCEPT !.phase = "answered", !.decision = decision,
                           !.admits = decision # "skip" /\ ~(decision = "gap" /\ Policy = "drop-gap")]

Next == Ask \/ Observe \/ Answer

\* One runner-discovered test, asked relative to its candidate and recording.
Scope == <<state.input.name, "candidate", state.input.record>>
Question == <<"discovered test", Scope, "admission">>
Finding(decision) == [subject |-> Question[1], scope |-> Scope, question |-> Question[3], outcome |-> decision]
requested == IF state.phase = "new" THEN {} ELSE {Question}
pending == state.phase \in {"asked", "observed"}
published == state.phase = "answered"
readings == IF state.phase \in {"observed", "answered"} /\ state.input.evidence # "gap"
            THEN {Finding(state.input.evidence)} ELSE {}
claims == IF published /\ state.decision # "gap" THEN {Finding(state.decision)} ELSE {}
gaps == IF published /\ state.decision = "gap" THEN {Question} ELSE {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
RefinesEvidence == Apex!Spec
AdmitsWhileUnresolved == published /\ gaps # {} => state.admits
NoMissedFailure == published /\ state.input.fails => state.admits

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [name |-> state.input.name, decision |-> state.decision, admits |-> state.admits, fails |-> state.input.fails]))
=============================================================================
