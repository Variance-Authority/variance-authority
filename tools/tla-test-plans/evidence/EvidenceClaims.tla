-------------------------- MODULE EvidenceClaims --------------------------
\* Part: the promise every other model in this folder keeps. Each of them is one step
\*   of variance or of delivery that answers from evidence; this is what a fair answer is.
\* Question: does an answer say only what somebody saw, and own up to what nobody saw?
\* If wrong: a test is skipped, or a change approved, on something no run ever showed.
\* Leaves out: what the evidence is and who acts on it. Each model says that for its own
\*   step, by defining the six variables below in its own terms.
\* Held by: no code of its own. The test beside each plan checks its passing models against it,
\*   and each plan's replay holds the code. The plans, by delivery step, are listed in
\*   `.agents/references/variance-pyramid.md`.
\* readings: what the evidence shows. claims: what the answer says. requested: what was
\* asked. gaps: what the answer names as not known. pending: asked, not yet answered.
\* published: somebody can act on the answer.
VARIABLES readings, claims, requested, gaps, pending, published

\* A finding includes the subject, scope and outcome it supports. The reader
\* establishes which observations apply. A known negative is a finding.
Questions(findings) ==
  {<<one.subject, one.scope, one.question>> : one \in findings}

\* Nothing is claimed that no reading shows.
Grounded == claims \subseteq readings

\* Every question asked is either answered or named as a gap, never both, and a question
\* the evidence does answer is not passed off as a gap.
Accounted ==
  published =>
    /\ Questions(claims) \cup gaps = requested
    /\ Questions(claims) \cap gaps = {}
    /\ Questions(readings) \cap gaps = {}

Init == /\ readings = {}
        /\ claims = {}
        /\ requested = {}
        /\ gaps = {}
        /\ ~pending
        /\ ~published

\* A new question withdraws the last answer.
Ask == /\ ~pending
       /\ pending'
       /\ ~published'
       /\ claims' = {}
       /\ gaps' = {}

\* Evidence arrives, before or after an answer; a standing answer has to stay true.
Observe == /\ UNCHANGED <<claims, requested, gaps, pending, published>>
           /\ Grounded'
           /\ Accounted'

Answer == /\ pending
          /\ ~pending'
          /\ published'
          /\ UNCHANGED requested
          /\ Grounded'
          /\ Accounted'

Next == Ask \/ Observe \/ Answer
Spec == Init /\ [][Next]_<<readings, claims, requested, gaps, pending, published>>
===========================================================================
