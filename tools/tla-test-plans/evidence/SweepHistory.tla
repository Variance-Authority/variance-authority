--------------------------- MODULE SweepHistory ---------------------------
\* Promises: ../visual-review.md
\* Part: the history of visual checks, `GET /v1/flakiness` of the history server. StabilitySweep
\*   makes one entry, and SweepHistoryRead reads them while others are written.
\* Question: over all the runs logged, how many really captured this story twice, how many of
\*   them disagreed, and has it held since?
\* If wrong: a flaky story looks fixed because runs that never examined it count as good ones,
\*   or a fixed one stays on the list of flaky stories.
\* Leaves out: how one run decides that a story disagreed (StabilitySweep), and a run that is
\*   written while the page is read (SweepHistoryRead).
\* Held by: `packages/server/src/http.ts` over `backend-sqlite.ts`, through
\*   `sweep-history.tla.test.ts` beside them. One order of the runs is replayed. The
\*   others, and the histories that hold fewer runs, are the model's alone.
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

\* `measured` is the right one. The wrong ones, but for those explained where they act:
\*   `count-requests`: a run that asked for a sweep counts, whether it examined the story or not.
\*   `trust-legacy`: an old entry, which does not list what it examined, counts.
\*   `assume-clean`: a run that sent no word on disagreements counts as one that held.
\*   `clean-reappend`: a run that disagreed counts as held, once another of its jobs held.
\*   `cap-rows`: a page cut to one run shows one job of it, and may hide the one that disagreed.
\*   `since-first-disagreement`: "held since" is counted from the first disagreement.
\*   `any-clean-sweep`: a sweep that held before the disagreement counts as held since.
CONSTANT Policy
VARIABLES logged, phase

\* Two profiles or scoped jobs can append under the same logical run.
\* Entries are indexed by observation time, independently of append order.
\* Workflow 3 examined another subject before workflow 2 disagreed.
\* Workflow 8 held between the two disagreements, so it has not held since the last one. It is
\* explored and left out of the replay.
\* `scope` is what the run says of itself: "examined" this story, or an "other" one; "legacy",
\* with no list of what it examined; "failed", with an empty list; "ordinary", no sweep at all;
\* "unreported", which examined the story and says nothing of the outcome.
Runs == << [id |-> 1, scope |-> "examined", unstable |-> TRUE],
           [id |-> 3, scope |-> "other", unstable |-> FALSE],
           [id |-> 8, scope |-> "examined", unstable |-> FALSE],
           [id |-> 2, scope |-> "examined", unstable |-> TRUE],
           [id |-> 3, scope |-> "examined", unstable |-> FALSE],
           [id |-> 4, scope |-> "legacy", unstable |-> FALSE],
           [id |-> 5, scope |-> "failed", unstable |-> FALSE],
           [id |-> 6, scope |-> "ordinary", unstable |-> FALSE],
           [id |-> 7, scope |-> "unreported", unstable |-> FALSE],
           [id |-> 1, scope |-> "examined", unstable |-> FALSE] >>

Ids(entries) == {Runs[i].id : i \in entries}
Unstable(entries) == \E i \in entries : Runs[i].unstable

Init == logged = {} /\ phase = "recording"
RecordRun == /\ phase = "recording"
             /\ \E i \in (1..Len(Runs)) \ logged : logged' = logged \cup {i}
             /\ UNCHANGED phase
\* Somebody asks how often the test changed its mind, over the runs logged so far.
Ask == phase = "recording" /\ phase' = "asked" /\ UNCHANGED logged
Answer == phase = "asked" /\ phase' = "answered" /\ UNCHANGED logged
Next == RecordRun \/ Ask \/ Answer

Counts(i) == CASE Policy = "count-requests" -> Runs[i].scope # "ordinary"
               [] Policy = "trust-legacy" -> Runs[i].scope \in {"examined", "legacy"}
               [] Policy = "assume-clean" -> Runs[i].scope \in {"examined", "unreported"}
               \* The first entry of a run stands for all of its jobs.
               [] Policy = "first-scope-wins" ->
                    /\ Runs[i].scope = "examined"
                    /\ \A j \in logged : Runs[j].id = Runs[i].id => i <= j
               [] OTHER -> Runs[i].scope = "examined"

Applicable == {i \in logged : Counts(i)}
Examined == Ids(Applicable)
OccurrenceTimes == {i \in logged : Runs[i].unstable}
Occurrences == Ids(OccurrenceTimes)
LatestDisagreements == Ids({i \in OccurrenceTimes : \A j \in OccurrenceTimes : i >= j})
Since(i) == CASE Policy = "any-clean-sweep" -> TRUE
              [] Policy = "since-first-disagreement" ->
                   OccurrenceTimes = {} \/ \E j \in OccurrenceTimes : i > j
              [] OTHER -> \A j \in OccurrenceTimes : i > j
LaterExaminations == Ids({i \in Applicable : Since(i)}) \
  (IF Policy = "clean-reappend" THEN LatestDisagreements ELSE Occurrences)
Newest == {i \in Applicable : \A j \in Applicable : i >= j}
\* A page cut to one run still shows every entry of that run.
Capped == CASE Policy = "cap-rows" -> Newest
            \* The page keeps the run that disagreed last, as the one worth looking at.
            [] Policy = "cap-disagreement" /\ Occurrences # {} ->
                 {i \in Applicable : Runs[i].id \in LatestDisagreements}
            [] OTHER -> {i \in Applicable : Runs[i].id \in Ids(Newest)}

\* Of every run somebody asks three things: did a second reading of this test disagree in it, has
\* it held since the last disagreement, and is it the run swept last.
Asked == {"disagreed", "held since", "swept last"}
Finding(id, question, holds) ==
  [subject |-> "checkout", scope |-> id, question |-> question, outcome |-> holds]
Questions(ids) == {<<"checkout", id, question>> : id \in ids, question \in Asked}

\* The entries whose job did read this test twice, listed here and never derived from Counts.
\* One job that disagreed makes its run a disagreement, whatever the other jobs of the run saw.
SecondReadings == {1, 3, 4, 5, 10} \cap logged
Of(id) == {i \in SecondReadings : Runs[i].id = id}
\* The entries whose two readings differed, listed for the same reason.
Disagreeing == {1, 4}
Held(id) == Of(id) \cap Disagreeing = {}
After(i, others) == \A j \in others : i >= j
readings == UNION {
  { Finding(id, "disagreed", ~Held(id)),
    Finding(id, "held since",
      Held(id) /\ \E i \in Of(id) : After(i, SecondReadings \cap Disagreeing)),
    Finding(id, "swept last", \E i \in Of(id) : After(i, SecondReadings)) } :
  id \in Ids(SecondReadings)}
pending == phase = "asked"
published == phase = "answered"
requested == IF phase = "recording" THEN {} ELSE Questions(Ids(logged))
\* The history counts a run among the disagreements or the sweeps that held, and among the sweeps
\* since or not. The page cut to one run shows the last, and says again whether it disagreed.
\* Keeps: ../promises/a-rate-counts-the-runs-that-looked.md
claims == IF ~published THEN {} ELSE
  {Finding(id, "disagreed", id \in Occurrences) : id \in Examined \cup Occurrences}
  \cup {Finding(id, "disagreed", Unstable(Capped)) : id \in Ids(Capped)}
  \cup {Finding(id, "held since", id \in LaterExaminations) : id \in Examined}
  \cup {Finding(id, "swept last", id \in Ids(Capped)) : id \in Examined}
\* A run that did not examine the test is counted among the runs and not among the sweeps.
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF published THEN Questions(Ids(logged) \ Examined) ELSE {}

Replayed(run) == run.id # 8
Export == IF published /\ logged = {i \in 1..Len(Runs) : Replayed(Runs[i])}
  THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [ question |-> [runs |-> SelectSeq(Runs, Replayed)],
    answers |-> [sweeps |-> Cardinality(Examined), occurrences |-> Cardinality(Occurrences),
                 sweepsSince |-> Cardinality(LaterExaminations), capDisagrees |-> Unstable(Capped)] ])) ELSE TRUE
=============================================================================
