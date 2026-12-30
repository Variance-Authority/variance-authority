---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

After an edit, `variance index` reads again only the installed dependencies the edit touched. Before, one edited declaration file, or one dependency added to a workspace, had it resolve every dependency of every workspace again, and read again every entry it could not read an API from. On Material UI, adding a dependency to one package now takes that step about 0.4 s, where it took about 0.7 s. The first run after upgrading reads them all once.
