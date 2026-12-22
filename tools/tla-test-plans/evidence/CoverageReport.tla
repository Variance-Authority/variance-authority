-------------------------- MODULE CoverageReport --------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* The whole run saw the old branch. A partial run over the edited text
\* reaches the zero path. No case entered the untouched negative function.
Branch == 3
Zero == 5
Negative == 9
HistoricalCase == "a > gamma subtracts"
CurrentCase == "a > gamma zero"
Question(line, scope) == <<line, scope, "coverage">>
Finding(line, scope, outcome) ==
  [subject |-> line, scope |-> scope, question |-> "coverage", outcome |-> outcome]

Init == state = [stage |-> "new", readings |-> {}, answer |-> <<>>]

RecordBase == /\ state.stage = "new"
              /\ state' = [state EXCEPT !.stage = "base",
                            !.readings = {Finding(Branch, "previous text", HistoricalCase),
                                           Finding(Negative, "current text", "unwalked")}]

RecordPart == /\ state.stage = "base"
              /\ state' = [state EXCEPT !.stage = "partial",
                            !.readings = @ \cup {Finding(Zero, "current text", CurrentCase)}]

Publish == /\ state.stage = "partial"
           /\ LET branch == [line |-> Branch,
                              current |-> IF Policy = "unknown-is-empty" THEN "unwalked"
                                          ELSE IF Policy = "hide-gap" THEN "silent" ELSE "unknown",
                              cases |-> <<>>, historical |-> <<HistoricalCase>>]
                  zero == [line |-> Zero, current |-> "alone", cases |-> <<CurrentCase>>, historical |-> <<>>]
                  negative == [line |-> Negative, current |-> "unwalked", cases |-> <<>>, historical |-> <<>>]
              IN state' = [state EXCEPT !.stage = "published",
                            !.answer = <<branch, zero, negative>>]

Next == RecordBase \/ RecordPart \/ Publish

Rows == {state.answer[i] : i \in DOMAIN state.answer}
claims ==
  {Finding(row.line, "current text", "unwalked") : row \in {r \in Rows : r.current = "unwalked"}}
  \cup (UNION {{Finding(row.line, "current text", row.cases[i]) : i \in DOMAIN row.cases} : row \in Rows})
  \cup (UNION {{Finding(row.line, "previous text", row.historical[i]) : i \in DOMAIN row.historical} : row \in Rows})

gaps == {Question(row.line, "current text") : row \in {r \in Rows : r.current = "unknown"}}
published == state.stage = "published"
pending == state.stage = "partial"
requested ==
  IF state.stage \in {"partial", "published"}
  THEN {Question(line, "current text") : line \in {Branch, Zero, Negative}}
       \cup {Question(Branch, "previous text")}
  ELSE {}

readings == state.readings

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [scenario |-> "a branch over a cut base"], answers |-> [regions |-> state.answer]]))
===========================================================================
