---
'@variance-authority/cli': minor
'@variance-authority/report': minor
---

The pull request comment raises a changed subject as a concern, with its picture,
when no import path leads to it from the files the pull request edits. It reads
the walk `variance run --against <ref>` records, and the action has an `against`
input that asks for it. When the run could not walk the diff, the comment says
the changes were not checked, and why.

A subject whose baseline names no component is no longer reported as not
reached, and `variance run --since` observes it instead of skipping it.
