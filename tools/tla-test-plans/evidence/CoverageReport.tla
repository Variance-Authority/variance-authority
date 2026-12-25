-------------------------- MODULE CoverageReport --------------------------
\* Promises: ../record.md
\* Part: reading the record. `variance covering --file` tells a developer or an agent which
\*   tests entered each line of a file, before they change it or write a test for it.
\* Question: after an edit and a run of only some tests, what may the report say of a line?
\* If wrong: a line reads as untested when nobody has measured it since the edit, so a test
\*   is written twice; or the report is silent about it, and the hole is not seen.
\* Leaves out: which tests stopped entering a region (RunInPart), and whether a test that
\*   enters a line would notice it break (ProvesServedText). It is one fixed story, with
\*   three lines and one edit, not every order of edits and runs.
\* Held by: `variance covering` in `packages/cli/src/commands/covering.ts`, through
\*   `coverage-report.tla.integration.test.ts` beside it.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. `unknown-is-empty` reports a line nobody measured since the
\* edit as one no test enters. `hide-gap` says nothing about that line.
CONSTANT Policy
VARIABLE state

\* The three lines asked about.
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

\* A full run on the base records which test entered which line, before the edit.
RecordBase == /\ state.stage = "new"
              /\ state' = [state EXCEPT !.stage = "base",
                            !.readings = {Finding(Branch, "previous text", HistoricalCase),
                                           Finding(Negative, "current text", "unwalked")}]

\* After the edit only one test runs, and it enters only the zero line.
RecordPart == /\ state.stage = "base"
              /\ state' = [state EXCEPT !.stage = "partial",
                            !.readings = @ \cup {Finding(Zero, "current text", CurrentCase)}]

\* The developer asks. What a test showed of the previous text is history, not an answer.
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
\* Keeps: ../promises/nobody-looked-is-said.md
claims ==
  {Finding(row.line, "current text", "unwalked") : row \in {r \in Rows : r.current = "unwalked"}}
  \cup (UNION {{Finding(row.line, "current text", row.cases[i]) : i \in DOMAIN row.cases} : row \in Rows})
  \cup (UNION {{Finding(row.line, "previous text", row.historical[i]) : i \in DOMAIN row.historical} : row \in Rows})

\* Keeps: ../promises/nobody-looked-is-said.md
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
