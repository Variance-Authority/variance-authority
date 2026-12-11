---
'@variance-authority/tribunal': minor
'@variance-authority/report': minor
'@variance-authority/route-collector': minor
'@variance-authority/cli': minor
'@variance-authority/playwright': minor
---

Tribunal has a catalog at `/catalog`: every subject of the project, changed or not, with its latest picture, filed under its Storybook title, its route's path or its test's directories. It is searched by id, title, name, address, file and component, and `GET /review/catalog` answers the same list. `variance run` now puts each subject's `origin` in the report. Run the new database migration when you deploy; a subject pushed before it is listed under "No known origin", and is not found by its components, until it is pushed again.

A subject read at several `widths` that no file declares no longer gets its own id as `declaredIn`. A `baselines.path` with `{dir}` or `{file}` now refuses it, as it already did without `widths`. Its widths still go to one shard.
