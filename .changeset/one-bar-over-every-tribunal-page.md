---
"@variance-authority/tribunal": minor
---

Every page of the Tribunal has the same bar: Builds, Catalog, Map, Notes and Changelog, with the open one marked, and the way to sign in. It stays put as you move between pages, on one line on a phone too. Until now only the front page linked to the catalog, the map, the notes and the changelog, so a reader who opened any other page had to go back there first. `ChangelogPage` no longer takes `onBack` or draws a header of its own; `ReviewApp` draws the bar.

A run links back to its build, and the row over a build wraps on a phone, where it cut off its commit, its branch and that link.
