----------------------------- MODULE QueueCarry -----------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

QueueCases == {"a", "b", "c", "d"}
\* A stands for the last whole-file alpha run. B1 and B2 stand for two cases.
CarryCases == {"A", "B1", "B2", "main"}

\* The queue request comes from runner collection. Artifacts vary independently.
QueueInputs ==
  [matched |-> [plan |-> "known", shard |-> "known"],
   absent  |-> [plan |-> "none",  shard |-> "none"],
   missing |-> [plan |-> "known", shard |-> "none"],
   foreign |-> [plan |-> "none",  shard |-> "known"]]
CarryScenarios == {"after ordinary repin", "after rebase"}

Prior == [A |-> "P1", B1 |-> "M2", B2 |-> "M2", main |-> "M2"]
Completed == {"B1"}

Init == \E scenario \in DOMAIN QueueInputs \cup CarryScenarios :
  state = [scenario |-> scenario, phase |-> "new", admitted |-> {}, ran |-> {},
           refused |-> FALSE, folded |-> Prior, base |-> Prior, selected |-> {}]

Queue == state.scenario \in DOMAIN QueueInputs
Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

\* A queue places one requested slice of the collected inventory. The other
\* replay starts with an admitted file whose runner executes just one case.
Place ==
  /\ state.phase = "asked"
  /\ LET input == IF Queue THEN QueueInputs[state.scenario] ELSE [plan |-> "restored", shard |-> "restored"]
         refuse == input.plan # input.shard /\ Policy # "count-on-mismatch"
         admitted == IF Queue THEN QueueCases ELSE {"B1", "B2"}
         placed == CASE ~Queue -> Completed
                      [] input.shard = "known" -> {"b", "c", "d"}
                      [] OTHER -> {"b", "d"}
     IN state' = [state EXCEPT !.phase = "placed", !.admitted = admitted,
                  !.refused = refuse, !.ran = IF refuse THEN {} ELSE placed]

Fold ==
  /\ ~Queue /\ state.phase = "placed" /\ ~state.refused
  /\ LET fresh == IF Policy = "promote-partial-file" THEN state.admitted ELSE state.ran
     IN state' = [state EXCEPT !.phase = "folded",
                  !.folded = [c \in CarryCases |-> IF c \in fresh THEN "P2" ELSE state.folded[c]]]

UpdateBase ==
  /\ ~Queue /\ state.phase = "folded"
  /\ state' = [state EXCEPT !.phase = "ready", !.base = [state.folded EXCEPT !.main = "M3",
                           !.A = IF Policy = "reset-carried-alpha" THEN "M3" ELSE @]]

\* Both replays remove the original alpha edit, locally before ordinary repin
\* or when rebasing the branch. The whole-file observation remains at P1.
Value(c, at) == CASE c = "A" -> IF at = "P1" THEN 1 ELSE 0
                  [] c \in {"B1", "B2"} -> IF at = "P2" THEN 1 ELSE 0
                  [] OTHER -> IF at = "M3" THEN 2 ELSE 1
NextValue(c) == CASE c = "A" -> 0
                  [] c \in {"B1", "B2"} -> 1
                  [] OTHER -> 2
Select ==
  /\ IF Queue THEN state.phase = "placed" ELSE state.phase = "ready"
  /\ state' = [state EXCEPT !.phase = "answered",
               !.selected = IF Queue THEN {} ELSE {c \in CarryCases : Value(c, state.base[c]) # NextValue(c)}]
Next == Ask \/ Place \/ Fold \/ UpdateBase \/ Select

\* Independent observations for the replay. A shard's placement refusal is a
\* known outcome. It supplies no measurements of the requested case outcomes.
QueueEvidence ==
  [matched |-> [ran |-> {"b", "c", "d"}, refused |-> FALSE],
   absent  |-> [ran |-> {"b", "d"}, refused |-> FALSE],
   missing |-> [ran |-> {}, refused |-> TRUE],
   foreign |-> [ran |-> {}, refused |-> TRUE]]
CarryEvidence == [A |-> "P1", B1 |-> "P2", B2 |-> "M2", main |-> "M3"]
Needed == {"A", "B2"}

Question(subject, kind) == <<subject, <<state.scenario>>, kind>>
Finding(q, outcome) == [subject |-> q[1], scope |-> q[2], question |-> q[3], outcome |-> outcome]
Placement == Question("shard 2", "placement")
QueueQuestions == {Question(c, "run") : c \in QueueCases}
RunFindings(ran, refused) ==
  {Finding(Placement, IF refused THEN "refused" ELSE "placed")} \cup
  (IF refused THEN {} ELSE
   {Finding(Question(c, "run"), IF c \in ran THEN "ran" ELSE "not assigned") : c \in QueueCases})
BaseFindings(base, selected) ==
  {Finding(Question(c, "standing"), base[c]) : c \in CarryCases} \cup
  {Finding(Question(c, "next selection"), IF c \in selected THEN "keep" ELSE "skip") : c \in CarryCases}

requested == IF state.phase = "new" THEN {}
             ELSE IF Queue THEN QueueQuestions \cup {Placement}
             ELSE {Question(c, k) : c \in CarryCases, k \in {"standing", "next selection"}}
pending == state.phase \notin {"new", "answered"}
published == state.phase = "answered"
readings ==
  IF ~published THEN {}
  ELSE IF Queue THEN LET evidence == QueueEvidence[state.scenario]
                     IN RunFindings(evidence.ran, evidence.refused)
  ELSE BaseFindings(CarryEvidence, Needed)
claims ==
  IF ~published THEN {}
  ELSE IF Queue THEN RunFindings(state.ran, state.refused)
  ELSE BaseFindings(state.base, state.selected)
gaps == IF published /\ Queue /\ state.refused THEN QueueQuestions ELSE {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
RefinesEvidence == Apex!Spec

PartialFold ==
  ~Queue /\ state.phase \in {"folded", "ready", "answered"} =>
    state.folded = [A |-> "P1", B1 |-> "P2", B2 |-> "M2", main |-> "M2"]
FileOf(c) == IF c \in {"B1", "B2"} THEN "B" ELSE c

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  IF Queue THEN [scenario |-> state.scenario, admitted |-> state.admitted,
                  placement |-> [ran |-> state.ran, refused |-> state.refused]]
  ELSE [scenario |-> state.scenario,
        admitted |-> state.admitted, ran |-> state.ran,
        standing |-> state.base, selected |-> {FileOf(c) : c \in state.selected}]))
=============================================================================
