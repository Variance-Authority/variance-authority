---
"@variance-authority/route-collector": patch
"@variance-authority/sense": patch
---

A run whose application is not started ends with `nothing is listening at <origin>` instead of a message that calls it a defect in the tool. A run that records tests ends the same way when all of its routes are on that one server; before, it listed every route as not observed. The exit code is `2`. A server that stops while the run is reading routes still costs only the routes the run had not read.

A run that records tests no longer says that the application is built without probes when no page finished loading and nothing reported.
