---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

After an edit to an installed package or to a workspace's dependencies, `variance index` keeps the dependencies whose answer came from files and directories that did not change, and resolves the others again. Before, it resolved every dependency of every workspace. On an Apple M4 Max, in Material UI enlarged to 18,429 dependencies, an edit to 44 files took 9 to 14 s where it took 26 to 28 s, 7 to 11 s of it in this step where it was 24 to 26 s; in Material UI itself the step went from 0.7–0.9 s to 0.5–0.7 s of a command of about 2 s. An index built from an empty cache takes longer: about 26 to 31 s on the enlarged checkout, from about 23 s. A package installed or removed changes its `node_modules` directory, so every dependency looked up through that directory is resolved again. A dependency linked to a directory of the checkout, one that was not found, and one that the tsconfig's `paths` or `baseUrl` may answer are still resolved every time. An edit to the project's tsconfig still resolves every dependency again, and so does the first run after upgrading.
