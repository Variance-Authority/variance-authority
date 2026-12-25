--------------------------- MODULE VisualEvidence --------------------------
\* Promises: ../visual-review.md
\* Part: visual review, the comparison of two captures of one story, which `variance run` makes
\*   before StabilitySweep asks for a second capture and RetainedApproval keeps a decision.
\* Question: the markup changed and the picture did not. What may be said of each, and of what
\*   nobody looked at?
\* If wrong: a reviewer reads that accessibility is unchanged when it was never checked.
\* Leaves out: whether the story paints the same twice (StabilitySweep), captures of different
\*   renderers, and what an approval then stands for (RetainedApproval).
\* Held by: `observeRasters` in `packages/observe/src/observe.ts`, through
\*   `visual-evidence.tla.test.ts` beside it. `variance run` compares by the
\*   same rules through other functions of that file. The test makes both pictures.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong one, `borrow-pixels`, says that accessibility is
\* unchanged because the pixels are.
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
published == state.stage = "compared"
pending == state.stage = "read"
requested == IF state.stage # "new" THEN {<<Subject, "baseline and candidate", signal>> : signal \in {"document", "pixels"}}
             ELSE {}
readings == state.readings
\* Keeps: ../promises/each-signal-speaks-for-itself.md
claims == state.claims
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == {}

Export == IF state.stage # "compared" THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
  question |-> [subject |-> Subject, before |-> Before, after |-> After],
  answers |-> [
    verdict |-> Pixels,
    signals |-> [signal \in {finding.question : finding \in state.claims} |->
      CHOOSE outcome \in {"changed", "unchanged"} : Finding(signal, outcome) \in state.claims]]
]))
===========================================================================
