---
'@variance-authority/cli': patch
---

`variance accept --message-file` and `variance comment --body-file` make the folder of the file when it does not exist. `accept` used to save the baselines and then fail without the message.
