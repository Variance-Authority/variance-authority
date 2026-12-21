------------------------------ MODULE TopUp ------------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy

Tests == {"pull-request", "main-advance", "new-push", "older", "untouched"}
VARIABLES phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected

(* S is the checked merge over M1. M2 changes another dependency. The next
   push adds one edit, and a rebase can undo the original PR edit. The
   prior push also holds an ancestor row, and leaves one file to main.
   Missing commits or probe mismatch refuse the carried suite as a whole.
   Overlapping, incompatible module cuts can make the folded record owe
   mainline tests even when their own stand has no changes. *)
Content(revision, test) ==
    CASE test = "pull-request" -> revision \in {"S", "D", "next"}
      [] test = "main-advance" -> revision \in {"M2", "D", "next", "rebased"}
      [] test = "new-push" -> revision \in {"next", "rebased"}
      [] OTHER -> revision \in {"M2", "D", "next", "rebased"}
NextHead == IF rebased THEN "rebased" ELSE "next"

Init == /\ phase = "last-push"
        /\ main = "M1"
        /\ previous \in SUBSET (Tests \ {"untouched"})
        /\ usable \in {"available", "missing-commit", "wrong-probes"}
        /\ origin \in {"S", "D"}
        /\ mode \in {"checkout", "last-push", "shallow-last-push"}
        /\ rebased \in BOOLEAN
        /\ overlap \in BOOLEAN
        /\ baseOf = [test \in Tests |-> "M1"]
        /\ selected = {}

Publish == /\ phase = "last-push"
           /\ phase' = "main-published"
           /\ main' = "M2"
           /\ UNCHANGED <<previous, usable, origin, mode, rebased, overlap, baseOf, selected>>

Eligible(test) == usable = "available" /\ test \in previous
Stand(test) == IF test = "older" THEN "M1" ELSE origin
OwnAllowed(test) ==
    main = "M1" \/ Stand(test) = "D" \/ (Stand(test) = "S" /\ mode = "last-push")
ObservedBase(test) == IF Eligible(test) /\ OwnAllowed(test) THEN Stand(test) ELSE main

Carry == /\ phase \in {"last-push", "main-published"}
         /\ phase' = "carried"
         /\ baseOf' = [test \in Tests |->
            CASE Policy = "drop-on-repin" /\ main = "M2" /\ Stand(test) # "D" -> main
              [] Policy = "trust-missing" /\ test \in previous /\ OwnAllowed(test) -> Stand(test)
              [] Policy = "keep-old-ancestor" /\ Eligible(test) /\ mode = "last-push" -> Stand(test)
              [] Policy = "drop-on-one-old-row" /\ main = "M2" /\ "older" \in previous -> main
              [] OTHER -> ObservedBase(test)]
         /\ UNCHANGED <<main, previous, usable, origin, mode, rebased, overlap, selected>>

FoldOwed(bases) ==
    IF overlap /\ bases["main-advance"] = "S" /\ bases["untouched"] = "M2"
    THEN {"older", "untouched"} ELSE {}

Select == /\ phase = "carried"
          /\ phase' = "selected"
          /\ selected' = {test \in Tests :
              Content(baseOf[test], test) # Content(NextHead, test)} \cup FoldOwed(baseOf)
          /\ UNCHANGED <<main, previous, usable, origin, mode, rebased, overlap, baseOf>>

Next == Publish \/ Carry \/ Select

\* The commits in each commit's history. S merged the pull request over M1, D over M2.
History == [M1 |-> {"M1"}, M2 |-> {"M1", "M2"}, S |-> {"M1", "S"}, D |-> {"M1", "M2", "D"}]

\* The commit the prior push's row for a test stands on.
Row(test) == IF test = "older" THEN "M1" ELSE origin

\* The commit where this pull request last saw a test. The prior push's row counts when it can
\* be read and main has not moved past it. A commit that lacks main can be placed only from the
\* last push, with the history between them.
LastSeen(test) ==
    IF /\ usable = "available" /\ test \in previous
       /\ Row(test) = main \/ Row(test) \notin History[main]
       /\ main \in History[Row(test)] \/ mode = "last-push"
    THEN Row(test) ELSE main
\* With overlap, main-advance and main's own readers entered one module. While the record holds
\* it as S had it, beside main's M2, nobody can say which version older and untouched read.
Unversioned == IF overlap /\ main = "M2" /\ LastSeen("main-advance") = "S"
               THEN {"older", "untouched"} ELSE {}
\* The commits at which a test read what it reads at the head.
AsAtHead(test) ==
    CASE test = "pull-request" -> IF rebased THEN {"M1", "M2"} ELSE {"S", "D"}
      [] test = "new-push" -> {}
      [] OTHER -> {"M2", "D"}
\* The test was last seen at such a commit, and the record knows which version it read there.
Settled == {test \in Tests : LastSeen(test) \in AsAtHead(test)} \ Unversioned

\* Two questions a test: which commit its row stands on, which later pushes trust, and whether
\* the head leaves it as it was, which lets this push skip it. A test left to run is a gap.
Rows == Tests \X {"record"} \X {"last seen at"}
Same(tests) == tests \X {"this push"} \X {"as it was"}
Finding(q, outcome) == [subject |-> q[1], scope |-> q[2], question |-> q[3], outcome |-> outcome]
Findings(seen, unmoved) ==
    {Finding(q, seen[q[1]]) : q \in Rows} \cup {Finding(q, "yes") : q \in Same(unmoved)}

pending == phase = "carried"
published == phase = "selected"
requested == IF pending \/ published THEN Rows \cup Same(Tests) ELSE {}
readings == IF requested = {} THEN {} ELSE Findings([test \in Tests |-> LastSeen(test)], Settled)
claims == IF published THEN Findings(baseOf, Tests \ selected) ELSE {}
gaps == IF published THEN Same(selected) ELSE {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Replay ==
    /\ phase = "selected" /\ main = "M2"
    /\ origin = "S" /\ usable = "available" /\ ~rebased
    /\ previous = Tests \ {"untouched"}
    /\ mode = "last-push" \/ (mode = "shallow-last-push" /\ ~overlap)

ReplayKind ==
    CASE mode = "shallow-last-push" -> "shallow history"
      [] overlap -> "two versions of one module"
      [] OTHER -> "separate modules"

Export ==
    IF Replay
    THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
        [cuts |-> ReplayKind, selected |-> selected,
         kept |-> {test \in Tests : baseOf[test] = "S"}]))
    ELSE TRUE
=============================================================================
