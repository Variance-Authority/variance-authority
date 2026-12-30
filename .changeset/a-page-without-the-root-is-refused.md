---
"@variance-authority/route-collector": patch
---

When a route's page holds none of the selectors in `roots`, `variance run` lists that route as not observed, with the selectors and the address, and observes the other routes. Before, the run ended at that page with exit `2`.
