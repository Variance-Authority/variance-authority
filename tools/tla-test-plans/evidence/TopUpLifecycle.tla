---- MODULE TopUpLifecycle ----
EXTENDS Sequences, TLC, Json

CONSTANT Policy

\* A observes the first PR edit. B1 and B2 observe the second PR edit.
\* Main advances independently. Rebase can remove A's original edit.
Cases == {"A", "B1", "B2", "main"}
B == {"B1", "B2"}
PR == Cases \ {"main"}

VARIABLES phase, obs, ownedAt, certified, artifact, ran, undo, viaRepin, selected
vars == <<phase, obs, ownedAt, certified, artifact, ran, undo, viaRepin, selected>>

\* Source values at Git commits. The implementation uses differences against
\* each observation's own commit as its selection rule.
Source ==
    [M1 |-> [a |-> 0, b |-> 0, m |-> 0],
     M2 |-> [a |-> 0, b |-> 0, m |-> 1],
     M3 |-> [a |-> 0, b |-> 0, m |-> 2],
     P1 |-> [a |-> 1, b |-> 0, m |-> 0],
     P2 |-> [a |-> 1, b |-> 1, m |-> 1],
     P3 |-> [a |-> 1, b |-> 1, m |-> 2],
     R3 |-> [a |-> 0, b |-> 1, m |-> 2]]
Dependency == [c \in Cases |-> CASE c = "A" -> "a" [] c \in B -> "b" [] OTHER -> "m"]
ReadAt(o, head) == {c \in Cases : Source[o[c]][Dependency[c]] # Source[head][Dependency[c]]}
MainObservation(o, claimed, milestone) ==
    [c \in Cases |-> IF c \in claimed THEN o[c] ELSE milestone]

Ledger(o, owned) == [c \in Cases |-> IF c \in owned THEN o[c] ELSE ""]
Trusted(s) == {c \in PR : s.ledger[c] = s.observations[c]}
\* A file owned for one case is owned for that case. The wrong policy keeps its unrun sibling too.
WithSiblings(owned) == IF Policy = "partial-keeps-siblings" /\ (owned \cap B) # {}
                       THEN owned \cup B ELSE owned

Restore(milestone) ==
    LET trusted == Trusted(artifact) IN
    /\ obs' = MainObservation(artifact.observations, WithSiblings(trusted), milestone)
    /\ ownedAt' = Ledger(artifact.observations, trusted)
    /\ certified' = IF Policy = "caller-only" THEN {} ELSE trusted

Init ==
    /\ phase = "recorded-1"
    /\ obs = [c \in Cases |-> IF c = "A" THEN "P1" ELSE "M1"]
    /\ ownedAt = Ledger(obs, {"A"})
    /\ artifact = [observations |-> [c \in Cases |-> "M1"], ledger |-> Ledger(obs, {})]
    /\ certified = {}
    /\ ran \in (SUBSET B) \ {{}}
    /\ undo \in BOOLEAN
    /\ viaRepin \in BOOLEAN
    /\ selected = {}

Kept == [observations |-> obs, ledger |-> ownedAt]
Keep1 ==
    /\ phase = "recorded-1" /\ phase' = "kept-1"
    /\ artifact' = Kept
    /\ UNCHANGED <<obs, ownedAt, certified, ran, undo, viaRepin, selected>>
Main2 ==
    /\ phase = "kept-1" /\ phase' = "published-2"
    /\ UNCHANGED <<obs, ownedAt, certified, artifact, ran, undo, viaRepin, selected>>
Take2 ==
    /\ phase = "published-2" /\ phase' = "taken-2"
    /\ Restore("M2")
    /\ UNCHANGED <<artifact, ran, undo, viaRepin, selected>>
Select2 ==
    /\ phase = "taken-2" /\ phase' = "selected-2"
    /\ selected' = ReadAt(obs, "P2")
    /\ UNCHANGED <<obs, ownedAt, certified, artifact, ran, undo, viaRepin>>
Shard2 ==
    /\ phase = "selected-2" /\ phase' = "sharded-2"
    /\ ran \subseteq selected
    /\ UNCHANGED <<obs, ownedAt, certified, artifact, ran, undo, viaRepin, selected>>
Fold2 ==
    /\ phase = "sharded-2" /\ phase' = "folded-2"
    /\ LET landed == IF Policy = "promote-partial-file" THEN B ELSE ran IN
          obs' = [c \in Cases |-> IF c \in landed THEN "P2" ELSE obs[c]]
    /\ ownedAt' = IF Policy = "stale-fold-ledger" THEN ownedAt
                  ELSE [c \in Cases |-> IF c \in ran THEN "P2" ELSE ownedAt[c]]
    /\ certified' = certified \ ran
    /\ UNCHANGED <<artifact, ran, undo, viaRepin, selected>>
Keep2 ==
    /\ phase = "folded-2" /\ phase' = "kept-2"
    /\ artifact' = Kept
    /\ UNCHANGED <<obs, ownedAt, certified, ran, undo, viaRepin, selected>>
\* The third checkout already contains M3. Its recording can appear before
\* or after the import. Replaying a late publication uses ordinary repin.
Take3BeforePublication ==
    /\ phase = "kept-2" /\ viaRepin /\ phase' = "taken-3-early"
    /\ Restore("M2")
    /\ UNCHANGED <<artifact, ran, undo, viaRepin, selected>>
\* A represents the whole-file stand for alpha. Re-running one alpha case
\* locally leaves the certified sibling at that stand.
PartialAlpha ==
    /\ phase = "taken-3-early" /\ phase' = "repeated-a"
    /\ certified' = IF Policy = "partial-loses-owner" THEN certified \ {"A"} ELSE certified
    /\ UNCHANGED <<obs, ownedAt, artifact, ran, undo, viaRepin, selected>>
Main3 ==
    /\ phase = (IF viaRepin THEN "repeated-a" ELSE "kept-2")
    /\ phase' = "published-3"
    /\ UNCHANGED <<obs, ownedAt, certified, artifact, ran, undo, viaRepin, selected>>
OrdinaryRepin ==
    /\ phase = "published-3" /\ viaRepin /\ phase' = "ready-3"
    /\ LET trusted == certified \cap Trusted(Kept) IN
       /\ obs' = MainObservation(obs, WithSiblings(trusted), "M3")
       /\ ownedAt' = Ledger(obs, trusted)
       /\ certified' = trusted
    /\ UNCHANGED <<artifact, ran, undo, viaRepin, selected>>
Take3AfterPublication ==
    /\ phase = "published-3" /\ ~viaRepin /\ phase' = "ready-3"
    /\ Restore("M3")
    /\ UNCHANGED <<artifact, ran, undo, viaRepin, selected>>
Select3 ==
    /\ phase = "ready-3" /\ phase' = "selected-3"
    /\ LET head == IF undo THEN "R3" ELSE "P3" IN
         selected' = IF Policy = "compare-pr-to-main" /\ undo
                     THEN ReadAt([c \in Cases |-> "M3"], head)
                     ELSE ReadAt(obs, head)
    /\ UNCHANGED <<obs, ownedAt, certified, artifact, ran, undo, viaRepin>>
Done == phase = "selected-3" /\ UNCHANGED vars
Next == Keep1 \/ Main2 \/ Take2 \/ Select2 \/ Shard2 \/ Fold2 \/ Keep2 \/
        Take3BeforePublication \/ PartialAlpha \/ Main3 \/ OrdinaryRepin \/ Take3AfterPublication \/
        Select3 \/ Done

\* What is true by the time each answer is published, written down as plain facts, without
\* ReadAt, MainObservation, Ledger, Source or Dependency. The pull request ran A at P1 and `ran` at P2.
\* Main ran the rest, the unrun sibling of a case in B too, at M2 and then at M3.
Third == phase \in {"kept-2", "taken-3-early", "repeated-a", "published-3", "ready-3", "selected-3"}
Folding == phase \in {"sharded-2", "folded-2"}
RanByNow == {"A"} \cup (IF Third \/ Folding THEN ran ELSE {})
SeenAt == [c \in Cases |-> CASE c = "A" -> "P1" [] c \in RanByNow -> "P2"
                              [] Third -> "M3" [] OTHER -> "M2"]
OwnRun == [c \in Cases |-> CASE c = "A" -> "P1" [] c \in RanByNow -> "P2" [] OTHER -> ""]
Moved == IF Third THEN (B \ ran) \cup (IF undo THEN {"A"} ELSE {}) ELSE B

\* The record is asked three times: by push 2, by the fold of its shards, and by push 3. Each
\* asks where a case was last seen and where this pull request ran it itself. A push also asks
\* whether the head leaves a case as it was, so that it need not run: a case selected to run is
\* a gap there. The fold selects nothing, so it is not asked that.
Judged == IF Folding THEN {} ELSE Cases
Push == IF Third THEN "third push" ELSE "second push"
Finding(c, question, outcome) ==
    [subject |-> c, scope |-> Push, question |-> question, outcome |-> outcome]
Findings(seen, own, still) == {Finding(c, "seen at", seen[c]) : c \in Cases}
    \cup {Finding(c, "own run at", own[c]) : c \in Cases}
    \cup {Finding(c, "as it was", "yes") : c \in still}

published == phase \in {"selected-2", "folded-2", "selected-3"}
pending == phase # "recorded-1" /\ ~published
requested == IF pending \/ published
             THEN (Cases \X {Push} \X {"seen at", "own run at"})
                      \cup (Judged \X {Push} \X {"as it was"})
             ELSE {}
readings == IF requested = {} THEN {}
            ELSE Findings(SeenAt, OwnRun, Judged \ Moved)
claims == IF published THEN Findings(obs, ownedAt, Judged \ selected) ELSE {}
gaps == IF published THEN (selected \cap Judged) \X {Push} \X {"as it was"} ELSE {}

\* Keeping the fold for the next push answers nothing, and must leave this checkout's record alone.
\* Main's third record is not there yet.
KeptUntouched == phase = "kept-2" => \A c \in B : obs[c] = IF c \in ran THEN "P2" ELSE "M2"

ReplayProfile == phase = "selected-3" /\ ran = {"B1"} /\ undo
Export ==
    IF ReplayProfile
    THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
        [scenario |-> IF viaRepin THEN "after ordinary repin" ELSE "after rebase",
         ranOnSecondPush |-> ran,
         observedAtThirdPush |-> obs,
         selectedFiles |-> (IF "A" \in selected THEN {"A"} ELSE {}) \cup
                           (IF (B \cap selected) # {} THEN {"B"} ELSE {})]))
    ELSE TRUE
====
