---- MODULE ShardFold ----
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Shards == {1, 2}
Profiles == {"same", "other-read", "other-base", "other-commit", "unknown-read", "duplicate-file"}

Inputs(profile) ==
  <<[commit |-> "same", read |-> IF profile = "unknown-read" THEN "unknown" ELSE "one",
     base |-> "none", file |-> "a"],
    [commit |-> IF profile = "other-commit" THEN "other" ELSE "same",
     read |-> IF profile = "other-read" THEN "two" ELSE "one",
     base |-> IF profile = "other-base" THEN "two" ELSE "none",
     file |-> IF profile = "duplicate-file" THEN "a" ELSE "b"]>>

Compatible(inputs, unchecked) ==
  LET first == inputs[1]
      second == inputs[2]
  IN  /\ first.commit = second.commit
      /\ (Policy = "accept-duplicate" \/ first.file # second.file)
      /\ (Policy = "ignore-laid-over" \/ first.base = second.base)
      /\ IF unchecked # {}
         THEN Policy # "reject-unknown"
         ELSE Policy = "ignore-read" \/ first.read = second.read

Init == state = [status |-> "waiting"]

Fold ==
  /\ state.status = "waiting"
  /\ \E profile \in Profiles:
       LET inputs == Inputs(profile)
           unchecked == {i \in Shards : inputs[i].read = "unknown"}
       IN IF Compatible(inputs, unchecked)
          THEN state' = [profile |-> profile, status |-> "landed",
                         files |-> {"held", inputs[1].file, inputs[2].file},
                         unchecked |-> unchecked,
                         read |-> IF unchecked # {} /\ Policy # "assume-known"
                                  THEN "unknown" ELSE inputs[2].read]
          ELSE state' = [profile |-> profile, status |-> "refused",
                         files |-> IF Policy = "clear-on-refusal" THEN {} ELSE {"held"},
                         unchecked |-> {}, read |-> "held"]

\* The scenarios specify the destination independently of Compatible.
RefusedWhenDifferent ==
  state.status # "waiting" /\ state.profile \in
    {"other-read", "other-base", "other-commit", "duplicate-file"} => state.status = "refused"
LeavesHeldOnRefusal == state.status = "refused" => state.files = {"held"}
LandsCompatible ==
  state.status # "waiting" /\ state.profile \in {"same", "unknown-read"} =>
    state.status = "landed" /\ state.files = {"held", "a", "b"}
UnknownIsUnchecked ==
  state.status = "landed" =>
    IF state.profile = "unknown-read"
    THEN state.unchecked = {1} /\ state.read = "unknown"
    ELSE state.unchecked = {} /\ state.read = "one"

Export ==
  IF state.status = "waiting" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    scenario |-> state.profile, inputs |-> Inputs(state.profile),
    status |-> state.status, files |-> state.files, unchecked |-> state.unchecked, read |-> state.read
  ]))
====
