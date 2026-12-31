---
'@variance-authority/cli': patch
---

The HTML report of a run with a changed subject asks whether each change is intended, and says what to do with either answer: accept it, or fix the code and run again. Accepting is left out when no changed subject can be accepted, or when the run keeps no baselines. The pull request comment also leaves out how to accept when the run keeps no baselines.
