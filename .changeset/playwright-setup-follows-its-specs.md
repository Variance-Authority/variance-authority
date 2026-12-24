---
"@variance-authority/playwright-test": patch
---

A selected Playwright run also runs the setup and teardown projects its specs
depend on. A setup file the change did not reach was dropped like any other, so
the spec that needed its sign-in ran without one. A recorded setup project no
kept spec needs still does not run, which takes Playwright 1.62 or newer; before
that it runs every time. Setup files left to run unselected are named on stderr.
