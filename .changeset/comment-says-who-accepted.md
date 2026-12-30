---
"@variance-authority/cli": minor
---

After you accept a pull request's changes by ticking the box, its comment says who accepted: ``Accepted by `ana`. A later run found nothing to review.`` The Variance action writes it, and a poster of your own gets the same text from `variance comment --cleared --by <name>`. With a CLI older than the action, the comment is cleared without the name.
