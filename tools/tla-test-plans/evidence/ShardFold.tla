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

\* The shards' parts arrive, and the caller asks for them as one record in the destination.
Ask == /\ state.status = "waiting"
       /\ \E profile \in Profiles: state' = [profile |-> profile, status |-> "asked"]

Fold ==
  /\ state.status = "asked"
  /\ LET inputs == Inputs(state.profile)
         unchecked == {i \in Shards : inputs[i].read = "unknown"}
     IN IF Compatible(inputs, unchecked)
        THEN state' = [profile |-> state.profile, status |-> "landed",
                       files |-> {"held", inputs[1].file, inputs[2].file},
                       unchecked |-> unchecked,
                       read |-> IF unchecked # {} /\ Policy # "assume-known"
                                THEN "unknown" ELSE inputs[2].read]
        ELSE state' = [profile |-> state.profile, status |-> "refused",
                       files |-> IF Policy = "clear-on-refusal" THEN {} ELSE {"held"},
                       unchecked |-> {}, read |-> "held"]
Next == Ask \/ Fold

\* Three questions about the record at the destination: whether it holds an observation of a file
\* (held is there from an earlier run), whether the shard that brought a file named the record it
\* started from, and which record the whole run started from. Shard 1 brings a and shard 2 b.
Observed(files) == files \X {"destination"} \X {"observed"}
StartNamed(files) == files \X {"destination"} \X {"start named"}
Started == <<"run", "destination", "started from">>
AboutParts == Observed({"a", "b"}) \cup StartNamed({"a", "b"}) \cup {Started}
Finding(q, outcome) == [subject |-> q[1], scope |-> q[2], question |-> q[3], outcome |-> outcome]
Findings(files, named, starts) ==
  {Finding(q, "yes") : q \in Observed(files) \cup StartNamed(named)}
    \cup {Finding(Started, start) : start \in starts}

pending == state.status = "asked"
published == state.status \in {"landed", "refused"}
requested == IF pending \/ published THEN AboutParts \cup Observed({"held"}) ELSE {}
\* What the scenario shows, whatever Compatible decides. Parts of different runs, or one file
\* recorded twice, show nothing about one run. A shard that could not name its start leaves
\* the start of the whole run unknown too, since it may have read another record.
readings == IF requested = {} THEN {} ELSE
  CASE state.profile = "same" -> Findings({"held", "a", "b"}, {"a", "b"}, {"one"})
    [] state.profile = "unknown-read" -> Findings({"held", "a", "b"}, {"b"}, {})
    [] OTHER -> Findings({"held"}, {}, {})
\* A landed record lists the shards that named no start. A refusal lands nothing of the parts.
Unchecked == {<<"a", "b">>[shard] : shard \in state.unchecked}
claims ==
  CASE state.status = "landed" ->
         Findings(state.files, {"a", "b"} \ Unchecked, {state.read} \ {"unknown"})
    [] state.status = "refused" -> Findings(state.files, {}, {})
    [] OTHER -> {}
gaps ==
  CASE state.status = "landed" ->
         StartNamed(Unchecked) \cup (IF state.read = "unknown" THEN {Started} ELSE {})
    [] state.status = "refused" -> AboutParts
    [] OTHER -> {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    scenario |-> state.profile, inputs |-> Inputs(state.profile), status |-> state.status,
    files |-> state.files, unchecked |-> state.unchecked, read |-> state.read
  ]))
====
