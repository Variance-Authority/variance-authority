---
"@variance-authority/cli": minor
---

`signOff` in the root `variance.config.json` names the bots that may accept a change by ticking the box in the pull request's comment, such as `["acme-reviewer[bot]"]`, so an agent or a CI job can sign off with no person in between. The tick reads it from the default branch, and the accepted change carries the bot's name. Without it, no bot's tick accepts, as before. A tick workflow you copied earlier skips every bot: take `if` and `permissions` from [the page that prints it](https://variance-authority.dev/docs/placement#the-whole-job) again.
