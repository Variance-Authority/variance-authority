------------------------- MODULE RetainedApproval -------------------------
\* Promises: ../visual-review.md
\* Part: visual review in Tribunal, the server that keeps screenshots and decisions. It comes
\*   after a reviewer approved a build's image and before the next build is compared with it.
\* Question: once the build that an approval came from is cleaned up, does the approved image
\*   still serve as the baseline, for the subject and the renderer it was approved for only?
\* If wrong: an approved screen comes back as new or changed, or a screen nobody looked at
\*   counts as approved.
\* Leaves out: how two images are compared (VisualEvidence), whether a subject paints the same
\*   way twice (StabilitySweep), and rejecting or withdrawing a decision.
\* Held by: `createReviewStore` in `packages/tribunal/src/review.ts`, through
\*   `review.retention.tla.test.ts` beside it, with and without the cleanup. That the approved
\*   subject keeps its own decision is written into the test and is not in the exported answer.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `use-build-renderer`: the image is filed under the scale the build named, not the one it
\*     was painted at.
\*   `borrow-approval`: approving one subject approves another too.
\*   `drop-promoted-image`: the cleanup deletes the image that an approval made a baseline.
\*   `omit-neighbor`: nothing is said about the subject that has no baseline.
CONSTANT Policy
VARIABLE state

Subject == "story:todos--populated"
Neighbor == "story:toolbar"
Build == "ci-1001"
\* The build says one pixel scale, and this subject was painted at another.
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

\* The server restarts, and has only what it stored.
Reopen == /\ state.stage = "approved"
          /\ state' = [state EXCEPT !.stage = "opened"]

\* The cleanup of old builds.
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
\* Each of these scoped queries has a definite answer, including a lookup
\* that finds no baseline or decision for the other subject.
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == {}

\* Keeps: ../promises/approval-holds-for-what-was-approved.md
claims ==
  IF ~published THEN {}
  ELSE {Finding(Subject, "painted renderer", Painted),
        Finding(Subject, "build renderer", BuildRenderer),
        Finding(Subject, "decision", IF state.decision = Subject THEN "approved" ELSE "absent"),
        Finding(Neighbor, "decision", NeighborDecision)}
       \cup (IF Policy = "omit-neighbor" THEN {} ELSE {Finding(Neighbor, "baseline", "absent")})

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [name |-> Scope.read, build |-> Build, approvedSubject |-> Subject, otherSubject |-> Neighbor,
                 paintedScale |-> PaintedScale, buildScale |-> BuildScale, expire |-> state.expire],
   answers |-> [expected |-> [buildPresent |-> state.build, painted |-> Painted, buildRenderer |-> BuildRenderer,
                              otherDecision |-> NeighborDecision]]]))
===========================================================================
