------------------------------ MODULE TopUp ------------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy

Tests == {"pull-request", "main-advance", "new-push", "older", "untouched"}
VARIABLES phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected
vars == <<phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected>>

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

Done == /\ phase = "selected"
        /\ UNCHANGED vars
Next == Publish \/ Carry \/ Select \/ Done
Spec == Init /\ [][Next]_vars

PreserveObservation == phase \in {"carried", "selected"} =>
    \A test \in Tests : baseOf[test] = ObservedBase(test)

NoMissedTest == phase = "selected" =>
    \A test \in Tests :
        Content(ObservedBase(test), test) # Content(NextHead, test) => test \in selected
NoRepeatedTest == phase = "selected" =>
    \A test \in selected \ FoldOwed([one \in Tests |-> ObservedBase(one)]) :
        Content(ObservedBase(test), test) # Content(NextHead, test)

ReplayInput ==
    /\ phase = "selected" /\ main = "M2"
    /\ origin = "S" /\ usable = "available" /\ ~rebased
    /\ previous = Tests \ {"untouched"}

MixedTopUp == ReplayInput /\ mode = "last-push"

MixedSelection == MixedTopUp =>
    selected = (IF overlap THEN {"main-advance", "new-push", "older", "untouched"}
                ELSE {"main-advance", "new-push"})
Replay ==
    ReplayInput /\ (mode = "last-push" \/ (mode = "shallow-last-push" /\ ~overlap))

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
