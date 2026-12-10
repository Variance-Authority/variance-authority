---
"@variance-authority/sense": minor
"@variance-authority/react": minor
"@variance-authority/cli": minor
---

`variance grow --function` lists the moves between a React component's states: each move one mounted component made from a render to its next, with the cases that made it, and each move between two of its states that no case made, up to `--limit`. With `@variance-authority/react/story` in the setup files, a story's `handed` line for a function component opens with its instance and render, such as `handed #3.2 loading=false`. Where no call says its instance, or a case may have made a move in what its story does not show, the answer says it is unread. `--format json` keeps them in `states.moves`.
