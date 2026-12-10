---
'@variance-authority/tribunal': minor
'@variance-authority/mcp': minor
'@variance-authority/cli': minor
---

In Tribunal you can write a note on any picture the deployment keeps: a build's before or after, or the picture the catalog shows. A note that asks for nothing is saved as *noted*, a fourth state of a concern, and can be opened later. `/notes` lists the project's notes and finds them by word and state. Each says which picture it was written on and whether that is still kept. One on a build's picture still says the commit and branch after the build is swept. `variance ask concerns` and `variance_concerns` read the new state. Run the new database migration when you deploy.
