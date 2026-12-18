---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

The cases a change moved, which `review`, `covering --since --against` and `covering --cases last` report, are now compared in the addon, and only the modules that can have moved are read into JavaScript. Comparing a record with itself, as an unchanged base is: 4,000 modules sharing their case sets take 51–98 ms instead of 19.4–20.3 s, and keep 2 MB of heap instead of 43 MB; 20,000 modules with 16 million crossings take 0.65–0.77 s instead of 8.3–9.2 s, keep 38 MB instead of 1,708 MB, and peak at 450 MB instead of 2.2–2.3 GB; and 40,000 modules with 64 million crossings, which ran out of heap after 21.5 s, take 2.2–2.5 s and keep 77 MB.

`covering --since <ref> --cases last` no longer reports the regions of a changed file that the change's lines did not reach as lost or hidden, nor every module the change did not touch as unread: it compared the before layer with the part of the record those lines reach, not with the record.
