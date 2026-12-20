-------------------------- MODULE EvidenceClaims --------------------------
VARIABLES readings, claims

\* A finding includes the subject, scope and outcome it supports. This level
\* leaves it to each reader to establish which findings it can supply.
Grounded == claims \subseteq readings

Init == /\ readings = {}
        /\ claims = {}

Answer == claims' \subseteq readings'

Spec == Init /\ [][Answer]_<<readings, claims>>
===========================================================================
