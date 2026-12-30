---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

After an edit to an installed package or to a workspace's dependencies, `variance index` resolves again only the dependencies whose answer came from a file or a directory that changed. Before, it resolved every dependency of every workspace. On Material UI, on an Apple M4 Max, adding an already installed dependency to one package's manifest now costs the dependencies step about 0.4 s instead of 0.7 s, and the whole command about 1.6 s instead of 1.8 s. An edit to the project's tsconfig still resolves every dependency again, and so does the first run after upgrading.
