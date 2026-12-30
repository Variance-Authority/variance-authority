---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

After an edit to an installed package or to a workspace's dependencies, `variance index` keeps the dependencies whose answer came from files and directories that did not change, and resolves the others again. Before, it resolved every dependency of every workspace. FIGURES A package installed or removed changes its `node_modules` directory, so every dependency looked up through that directory is resolved again. A dependency linked to a directory of the checkout, one that was not found, and one that the tsconfig's `paths` or `baseUrl` may answer are still resolved every time. An edit to the project's tsconfig still resolves every dependency again, and so does the first run after upgrading.
