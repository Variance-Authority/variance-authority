---
'@variance-authority/cli': patch
---

The HTML report of a run with a changed subject asks whether each change is intended, and says what to do with either answer: accept it, or fix the code and run again. Accepting is left out when `accept` would refuse every changed subject.
