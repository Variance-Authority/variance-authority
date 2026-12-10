---
'@variance-authority/tribunal': minor
---

Tribunal's catalog says why a subject has no picture: its build expired, the project keeps its baselines somewhere else, or the run sent no new picture. It says *unknown* when the deployment cannot tell. A picture that is a baseline names a kept build that drew the same picture, also when `variance accept` stored it. Run the new database migration when you deploy.
