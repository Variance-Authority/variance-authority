---- MODULE ShardFold ----
\* Promises: ../split-runs.md
\* Part: landing the results of a split test run. Each shard recorded its own files, and
\*   `variance journeys <shards> --into <record>` makes one record of them, in the merge queue
\*   or in any CI that splits its tests. It comes after QueueCarry and before the next select.
\* Question: do these parts belong to one run, and may the record already there be replaced?
\* If wrong: parts of two runs become a run that never happened, and later selections trust it;
\*   or one bad part wipes the record, and everything runs again.
\* Leaves out: what each shard ran (QueueCarry), a file that ran in part (TopUpLifecycle), and
\*   the steps joined (QueueChain).
\* Held by: `landJourneys` in `packages/cli/src/commands/land.ts`, through
\*   `shard-fold.tla.test.ts` beside it, on two written parts. No shard runs.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `ignore-read`: shards that started from different records are folded together.
\*   `ignore-laid-over`: so are shards whose records lie over different mainline commits.
\*   `reject-unknown`: one shard that cannot name its start makes the whole fold refuse.
\*   `accept-duplicate`: two shards that ran the same file are folded.
\*   `assume-known`: the fold names one start for the whole run though a shard named none.
\*   `clear-on-refusal`: a refused fold empties the record that was there.
CONSTANT Policy
VARIABLE state

Profiles == {"same", "other-read", "other-base", "other-commit", "unknown-read", "duplicate-file"}

\* What each part says of itself: the commit it ran at, the record it started from ("read"), the
\* mainline commit that record lies over ("base"), and the file it ran.
Inputs(profile) ==
  <<[commit |-> "same", read |-> IF profile = "unknown-read" THEN "unknown" ELSE "one",
     base |-> "none", file |-> "a"],
    [commit |-> IF profile = "other-commit" THEN "other" ELSE "same",
     read |-> IF profile = "other-read" THEN "two" ELSE "one",
     base |-> IF profile = "other-base" THEN "two" ELSE "none",
     file |-> IF profile = "duplicate-file" THEN "a" ELSE "b"]>>

Compatible(inputs, unchecked) == \A i, j \in DOMAIN inputs : i < j =>
  LET first == inputs[i]
      second == inputs[j]
  IN  /\ first.commit = second.commit
      /\ (Policy = "accept-duplicate" \/ first.file # second.file)
      /\ (Policy = "ignore-laid-over" \/ first.base = second.base)
      /\ IF unchecked # {}
         THEN Policy # "reject-unknown"
         ELSE Policy = "ignore-read" \/ first.read = second.read

Init == state = [status |-> "waiting"]

\* The shards' parts arrive, and the caller asks for them as one record in the destination.
AskWith(profile, inputs) ==
  /\ state.status = "waiting"
  /\ state' = [profile |-> profile, inputs |-> inputs, status |-> "asked"]
Ask == \E profile \in Profiles: AskWith(profile, Inputs(profile))

Brought(inputs) == {inputs[i].file : i \in DOMAIN inputs}

Fold ==
  /\ state.status = "asked"
  /\ LET inputs == state.inputs
         unchecked == {i \in DOMAIN inputs : inputs[i].read = "unknown"}
     IN IF Compatible(inputs, unchecked)
        THEN state' = [profile |-> state.profile, inputs |-> inputs, status |-> "landed",
                       files |-> {"held"} \cup Brought(inputs),
                       unchecked |-> unchecked,
                       read |-> IF unchecked # {} /\ Policy # "assume-known"
                                THEN "unknown" ELSE inputs[Len(inputs)].read]
        ELSE state' = [profile |-> state.profile, inputs |-> inputs, status |-> "refused",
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
Unchecked == {state.inputs[i].file : i \in state.unchecked}
\* Keeps: ../promises/parts-of-one-run.md
claims ==
  CASE state.status = "landed" ->
         Findings(state.files, Brought(state.inputs) \ Unchecked, {state.read} \ {"unknown"})
    [] state.status = "refused" -> Findings(state.files, {}, {})
    [] OTHER -> {}
\* Keeps: ../promises/parts-of-one-run.md
gaps ==
  CASE state.status = "landed" ->
         StartNamed(Unchecked) \cup (IF state.read = "unknown" THEN {Started} ELSE {})
    [] state.status = "refused" -> AboutParts
    [] OTHER -> {}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [scenario |-> state.profile, inputs |-> Inputs(state.profile)],
    answers |-> [status |-> state.status, files |-> state.files, unchecked |-> state.unchecked, read |-> state.read]
  ]))
\* Comment only: shows in CI which plans a change to this model runs.
====
