--------------------------- MODULE VisualEvidence --------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* A pair of supplied rasters under one renderer identity and subject.
\* The document changed, the pixels match, and neither side read accessibility.
Subject == "account"
Before == [document |-> "div", red |-> 0]
After == [document |-> "labelled-section", red |-> 0]

Finding(signal, verdict) ==
  [subject |-> Subject, scope |-> "baseline and candidate", question |-> signal, outcome |-> verdict]

Document == IF Before.document = After.document THEN "unchanged" ELSE "changed"
Pixels == IF Before.red = After.red THEN "unchanged" ELSE "changed"
Observed == {Finding("document", Document), Finding("pixels", Pixels)}

Init == state = [stage |-> "new", readings |-> {}, claims |-> {}]

Read == /\ state.stage = "new"
        /\ state' = [state EXCEPT !.stage = "read", !.readings = Observed]

Compare == /\ state.stage = "read"
           /\ state' = [state EXCEPT !.stage = "compared", !.claims = state.readings \cup
                          (IF Policy = "borrow-pixels"
                           THEN {Finding("accessibility", Pixels)} ELSE {})]

Next == Read \/ Compare

\* This comparator asks about the two supplied signals. A caller that also
\* asks about accessibility has a larger scope and must account for its gap.
Published == state.stage = "compared"
Pending == state.stage = "read"
Requested == IF state.stage # "new" THEN {<<Subject, "baseline and candidate", signal>> : signal \in {"document", "pixels"}}
             ELSE {}
Apex == INSTANCE EvidenceClaims WITH readings <- state.readings, claims <- state.claims,
          requested <- Requested, gaps <- {}, pending <- Pending, published <- Published
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Export == IF state.stage # "compared" THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
  subject |-> Subject,
  before |-> Before,
  after |-> After,
  verdict |-> Pixels,
  signals |-> [signal \in {finding.question : finding \in state.claims} |->
    CHOOSE outcome \in {"changed", "unchanged"} : Finding(signal, outcome) \in state.claims]
]))
===========================================================================
