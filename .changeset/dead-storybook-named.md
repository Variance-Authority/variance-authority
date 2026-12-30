---
"@variance-authority/playwright": patch
"@variance-authority/route-collector": patch
"@variance-authority/storybook-collector": patch
---

A run whose `baseUrl` names a Storybook that is not started ends with `nothing is listening at <origin>` instead of a message that calls it a defect in the tool. The exit code is still `2`. `@variance-authority/playwright` exports `connectionRefused`, the check both collectors use to recognise this.
