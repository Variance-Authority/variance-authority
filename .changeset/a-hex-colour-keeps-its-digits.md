---
'@variance-authority/core': minor
---

Two different hex colours no longer compare as the same in `background`, `box-shadow`, `text-shadow`, `filter` or a gradient. Their digits were read as a number, so black `#000000` and transparent `#00000000` were both recorded as `#0`, and a component captured in jsdom reported no change between them. A design token used in one of these properties is now recorded as written too. The normalization ruleset is now `r3`: a snapshot stored by an earlier version names the ruleset as a changed input the first time it is compared with a new one, and shows any colour that regained its digits as changed. jsdom 31.3.0 leaves a `box-shadow` with a literal colour out of the snapshot, so a change there is still not seen.
