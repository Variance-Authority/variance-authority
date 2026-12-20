-------------------------- MODULE EvidenceClaims --------------------------
VARIABLES readings, claims, requested, gaps, pending, published

\* A finding includes the subject, scope and outcome it supports. The reader
\* establishes which observations apply. A known negative is a finding.
Questions(findings) ==
  {<<one.subject, one.scope, one.question>> : one \in findings}

Grounded == claims \subseteq readings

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

Ask == /\ ~pending
       /\ pending'
       /\ ~published'
       /\ claims' = {}
       /\ gaps' = {}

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
