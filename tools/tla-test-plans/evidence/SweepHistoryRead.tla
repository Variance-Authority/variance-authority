------------------------ MODULE SweepHistoryRead ------------------------
EXTENDS Naturals, Sequences, TLC, Json

CONSTANT Policy
VARIABLES committed, read

\* A commit makes a run, its occurrence and its examination visible together.
Init == /\ committed = FALSE
        /\ read = <<>>

Commit == /\ ~committed
          /\ committed' = TRUE
          /\ UNCHANGED read

Read == /\ UNCHANGED committed
        /\ IF Policy = "split"
              THEN /\ Len(read) < 3
                   /\ read' = Append(read, committed)
              ELSE /\ read = <<>>
                   /\ read' = <<committed, committed, committed>>

Next == Commit \/ Read

\* A published answer must match one complete version of the record.
SameSnapshot == Len(read) = 3 =>
  read \in {<<FALSE, FALSE, FALSE>>, <<TRUE, TRUE, TRUE>>}

Export == IF committed /\ Len(read) = 3 THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [ appendBeforeRead |-> read[1],
    runs |-> IF read[1] THEN 1 ELSE 0,
    occurrences |-> IF read[2] THEN 1 ELSE 0,
    sweeps |-> IF read[3] THEN 1 ELSE 0 ])) ELSE TRUE
=========================================================================
