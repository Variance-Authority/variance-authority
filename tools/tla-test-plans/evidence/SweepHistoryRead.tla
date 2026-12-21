------------------------ MODULE SweepHistoryRead ------------------------
EXTENDS Naturals, Sequences, TLC, Json

CONSTANT Policy
VARIABLES committed, asked, read, published

\* A commit makes a run, its occurrence and its examination visible together. The question
\* arrives with the first read, and `asked` is the version the record is at when it does.
Init == /\ committed = FALSE
        /\ asked = FALSE
        /\ read = <<>>
        /\ published = FALSE

Commit == /\ ~committed
          /\ committed' = TRUE
          /\ UNCHANGED <<asked, read, published>>

Read == /\ UNCHANGED <<committed, published>>
        /\ asked' = IF read = <<>> THEN committed ELSE asked
        /\ CASE Policy = "split" ->
                  /\ Len(read) < 3
                  /\ read' = Append(read, committed)
             \* A copy the commit has not reached answers for the record.
             [] Policy = "stale" ->
                  /\ read = <<>>
                  /\ read' = <<FALSE, FALSE, FALSE>>
             [] OTHER ->
                  /\ read = <<>>
                  /\ read' = <<committed, committed, committed>>

Answer == /\ Len(read) = 3 /\ ~published
          /\ published' = TRUE
          /\ UNCHANGED <<committed, asked, read>>

Next == Commit \/ Read \/ Answer

\* The page puts three counts side by side, so each is a finding about one version of the record.
Counts == <<"runs", "occurrences", "sweeps">>
Finding(i, version, seen) ==
  [subject |-> Counts[i], scope |-> version, question |-> "how many",
   outcome |-> IF seen THEN 1 ELSE 0]
\* The page is about the version it was asked at. No version is unreadable, so no gaps.
pending == read # <<>> /\ ~published
requested == IF read = <<>> THEN {} ELSE {<<Counts[i], asked, "how many">> : i \in 1..3}
\* A version holds all of the commit or none of it, and a later one leaves the earlier as it was.
readings == IF read = <<>> THEN {}
            ELSE {Finding(i, version, version) : i \in 1..3, version \in {FALSE, committed}}
claims == IF published THEN {Finding(i, asked, read[i]) : i \in DOMAIN read} ELSE {}
gaps == {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Export == IF committed /\ published THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [ appendBeforeRead |-> asked,
    runs |-> IF read[1] THEN 1 ELSE 0,
    occurrences |-> IF read[2] THEN 1 ELSE 0,
    sweeps |-> IF read[3] THEN 1 ELSE 0 ])) ELSE TRUE
=========================================================================
