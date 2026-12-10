---
'@variance-authority/tribunal': minor
'@variance-authority/cli': patch
---

In Tribunal you can compare any two pictures the deployment keeps: two versions of a subject, from its baselines and from any kept build, or two variants of it. `/compare` draws them in the viewer a change is reviewed with, says the commit, branch and renderer of each, and says which side is no longer kept. Its address opens the same pair, also after a build is pushed again. Open it from the catalog or from a subject's page. `GET /review/catalog/versions` lists a subject's kept pictures and its variants, and a build's subject has the ids of its two pictures as `pictures`.
