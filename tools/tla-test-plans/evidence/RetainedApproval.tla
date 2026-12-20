------------------------- MODULE RetainedApproval -------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Subject == "story:todos--populated"
Neighbor == "story:toolbar"
Build == "ci-1001"
PaintedScale == 2
BuildScale == 1

Init == \E expire \in BOOLEAN :
  state = [stage |-> "new", expire |-> expire, build |-> FALSE,
           scale |-> 0, image |-> FALSE, decision |-> "", alias |-> FALSE]

Compare == /\ state.stage = "new"
           /\ state' = [state EXCEPT !.stage = "compared", !.build = TRUE]

Approve == /\ state.stage = "compared"
           /\ state' = [state EXCEPT !.stage = "approved", !.image = TRUE,
                         !.scale = IF Policy = "use-build-renderer" THEN BuildScale ELSE PaintedScale,
                         !.decision = Subject, !.alias = (Policy = "borrow-approval")]

Reopen == /\ state.stage = "approved"
          /\ state' = [state EXCEPT !.stage = "opened"]

Sweep == /\ state.stage = "opened"
         /\ state.expire
         /\ state' = [state EXCEPT !.stage = "swept", !.build = FALSE,
                       !.image = (Policy # "drop-promoted-image")]

Ask == /\ state.stage = (IF state.expire THEN "swept" ELSE "opened")
       /\ state' = [state EXCEPT !.stage = "asked"]

Answer == /\ state.stage = "asked"
          /\ state' = [state EXCEPT !.stage = "answered"]

Next == Compare \/ Approve \/ Reopen \/ Sweep \/ Ask \/ Answer

Scope == [build |-> Build, read |-> IF state.expire THEN "after expiry" ELSE "after reopen"]
Question(subject, name) == <<subject, Scope, name>>
Finding(subject, name, outcome) ==
  [subject |-> subject, scope |-> Scope, question |-> name, outcome |-> outcome]

\* The requests and answers owed come from the compared candidate and the
\* reviewer decision. They do not use the store's key or fallback lookup.
requested ==
  IF state.stage \notin {"asked", "answered"} THEN {}
  ELSE {Question(Subject, "painted renderer"), Question(Subject, "build renderer"),
        Question(Subject, "decision"), Question(Neighbor, "baseline"),
        Question(Neighbor, "decision")}

readings ==
  IF state.stage \notin {"asked", "answered"} THEN {}
  ELSE {Finding(Subject, "painted renderer", "comparable"),
        Finding(Subject, "build renderer", "incomparable"),
        Finding(Subject, "decision", "approved"), Finding(Neighbor, "baseline", "absent"),
        Finding(Neighbor, "decision", "absent")}

BaselineAt(scale) ==
  IF ~state.image THEN "absent"
  ELSE IF state.scale = scale THEN "comparable" ELSE "incomparable"

NeighborDecision == IF state.alias THEN "approved" ELSE "absent"
Painted == BaselineAt(PaintedScale)
BuildRenderer == BaselineAt(BuildScale)
pending == state.stage = "asked"
published == state.stage = "answered"
gaps == {}

claims ==
  IF ~published THEN {}
  ELSE {Finding(Subject, "painted renderer", Painted),
        Finding(Subject, "build renderer", BuildRenderer),
        Finding(Subject, "decision", IF state.decision = Subject THEN "approved" ELSE "absent"),
        Finding(Neighbor, "decision", NeighborDecision)}
       \cup (IF Policy = "omit-neighbor" THEN {} ELSE {Finding(Neighbor, "baseline", "absent")})

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
RefinesEvidence == Apex!Spec

\* Each of these scoped queries has a definite answer, including a lookup
\* that finds no baseline or decision for the other subject.
AskedScopesAnswered ==
  published => requested = {Question(claim.subject, claim.question) : claim \in claims}


Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [name |-> Scope.read, build |-> Build, approvedSubject |-> Subject, otherSubject |-> Neighbor,
   paintedScale |-> PaintedScale, buildScale |-> BuildScale, expire |-> state.expire,
   expected |-> [buildPresent |-> state.build, painted |-> Painted, buildRenderer |-> BuildRenderer,
                 otherDecision |-> NeighborDecision]]))
===========================================================================
